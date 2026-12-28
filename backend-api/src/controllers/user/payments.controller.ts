import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware';
import Payment from '../../models/Payment';
import PromoCode from '../../models/PromoCode';
import { generateReceiptPDF } from '../../services/pdf.service';
import { deleteFromCloudinary, uploadToCloudinary } from '../../services/cloudinary.service';
import {
  METHOD_LABELS, availableMethods, buildUpiLink, isValidReference, findPayable, isBooking, moneyOf, refTo, wordFor,
  loadPaymentConfig, normalizeReference, notifyAdmins, notifyUser, renderPaymentTerms, rupees, type PaymentMethodChoice,
} from '../../services/payment.service';
import { alertAdminsOfPayment } from '../../services/paymentAlerts.service';
import { buildReceiptData } from '../../utils/receiptData';
import { sendSuccess, sendError } from '../../utils/response';

export const getUserPayments = async (req: AuthRequest, res: Response): Promise<void> => {
  const payments = await Payment.find({ user: req.user!._id, status: 'completed' })
    .populate({
      path: 'application',
      populate: [{ path: 'visaType', select: 'name' }, { path: 'country', select: 'name flag' }],
    })
    .populate('booking', 'referenceId service title')
    .sort({ createdAt: -1 });
  sendSuccess(res, payments);
};

export const downloadReceipt = async (req: AuthRequest, res: Response): Promise<void> => {
  const payment = await Payment.findOne({ _id: req.params.id, user: req.user!._id, status: 'completed' })
    .populate({
      path: 'application',
      populate: [{ path: 'visaType', select: 'name visaCategory' }, { path: 'country', select: 'name flag' }],
    })
    .populate('booking')
    .populate('user', 'name email accountType gstNumber')
    .populate('promoCode', 'code');

  if (!payment) { sendError(res, 'Payment not found', 404); return; }

  try {
    const receiptData = await buildReceiptData(payment);
    const pdfBuffer = await generateReceiptPDF(receiptData);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="receipt-${receiptData.appRef}.pdf"`);
    res.end(pdfBuffer);
  } catch (err) {
    console.error('[receipt] Failed to generate user receipt PDF:', err);
    sendError(res, 'Failed to generate receipt', 500);
  }
};

/** The smallest part a customer can pay, unless less is left. */
const MIN_PART = 500;

/**
 * Step 1: works out the amount (with any promo), keeps one open payment record for it, and
 * returns everything the customer needs to pay by any enabled method (UPI details and QR
 * link, bank account details) plus the confirmations they must accept when submitting.
 * The method itself is chosen at submit, so switching tabs needs no round trip.
 */
export const startPayment = async (req: AuthRequest, res: Response): Promise<void> => {
  const application = await findPayable(req.params.kind, { _id: req.params.id, user: req.user!._id });
  if (!application) { sendError(res, 'Not found', 404); return; }
  const money = await moneyOf(application);
  if (!(money.due > 0)) { sendError(res, 'Nothing is left to pay'); return; }
  if (await Payment.exists({ ...refTo(application), status: 'awaiting_verification' })) {
    sendError(res, 'Your payment has already been submitted and is being verified.', 409); return;
  }

  const config = await loadPaymentConfig();
  const methods = availableMethods(config);
  if (!methods.length) {
    sendError(res, 'Online payment is not available right now. Please contact our team to complete your payment.', 503); return;
  }

  let left = money.due;
  let promoId: unknown;
  let discountApplied = 0;

  const promoCode = req.body?.promoCode;
  // One promo code per application, on the whole price. Bookings have a price made for them.
  if (promoCode && !isBooking(application) && !money.promo && req.user!.promoApplicable !== false) {
    const now = new Date();
    const promo = await PromoCode.findOne({
      code: String(promoCode).toUpperCase(),
      isDeleted: false,
      isActive: true,
      $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: now } }],
    });
    if (promo && (promo.usageLimit === undefined || promo.usageCount < promo.usageLimit)) {
      discountApplied = promo.discountType === 'percentage'
        ? Math.round((money.total * promo.discountValue) / 100)
        : promo.discountValue;
      discountApplied = Math.min(discountApplied, left);
      left = Math.round((left - discountApplied) * 100) / 100;
      promoId = promo._id;
    }
  }
  if (left < 1) {
    sendError(res, 'This promo code covers the full amount. Please contact our team to complete your application.'); return;
  }

  // The customer may pay a part now and the rest later.
  const minimum = Math.min(MIN_PART, left);
  const amount = req.body?.amount === undefined ? left : Number(req.body.amount);
  if (!(amount >= minimum && amount <= left) || (amount !== left && !Number.isInteger(amount))) {
    sendError(res, `Enter an amount from ${rupees(minimum)} to ${rupees(left)}`); return;
  }

  const payment = await Payment.findOneAndUpdate(
    { ...refTo(application), user: req.user!._id, status: 'pending' },
    {
      $set: {
        amount, currency: 'INR', discountApplied,
        ...(promoId ? { promoCode: promoId } : {}),
      },
      ...(promoId ? {} : { $unset: { promoCode: '' } }),
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  sendSuccess(res, {
    paymentId: payment._id,
    referenceId: application.referenceId,
    word: wordFor(application),
    amount,
    originalAmount: money.due,
    left,
    minimum,
    discountApplied,
    methods,
    upi: methods.includes('upi') ? {
      upiId: config.upiId,
      payeeName: config.payeeName,
      link: buildUpiLink(config, amount, application.referenceId, String(payment._id)),
    } : null,
    bank: methods.includes('bank_transfer') ? {
      bankName: config.bankName,
      accountName: config.accountName,
      accountNumber: config.accountNumber,
      ifsc: config.ifsc,
      branch: config.branch,
    } : null,
    terms: renderPaymentTerms(config, isBooking(application)),
    verificationHours: config.verificationHours,
  });
};

/** acceptedTerms arrives as a JSON array (JSON body) or a JSON string (multipart form). */
function parseTerms(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') {
    try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.map(String) : []; } catch { return []; }
  }
  return [];
}

/**
 * Step 2: the customer has paid and hands over the transaction reference, optionally with
 * a screenshot. Nothing is marked paid here: the payment waits for an admin to match the
 * reference against the bank statement.
 */
export const submitPayment = async (req: AuthRequest, res: Response): Promise<void> => {
  const { paymentId } = req.body || {};
  const method: PaymentMethodChoice = req.body?.method === 'bank_transfer' ? 'bank_transfer' : 'upi';
  const utr = normalizeReference(req.body?.utr ?? req.body?.reference);
  if (!paymentId) { sendError(res, 'paymentId is required'); return; }
  if (!isValidReference(method, utr)) {
    sendError(res, method === 'upi'
      ? 'Enter the 12-digit UPI transaction reference (UTR) from your UPI app'
      : 'Enter the transaction reference (UTR) from your bank: 12 to 22 letters and numbers');
    return;
  }

  const application = await findPayable(req.params.kind, { _id: req.params.id, user: req.user!._id });
  if (!application) { sendError(res, 'Not found', 404); return; }

  if (isBooking(application) && !((await moneyOf(application)).due > 0)) { sendError(res, 'The price has changed. Please load the page again.', 409); return; }

  const config = await loadPaymentConfig();
  if (!availableMethods(config).includes(method)) { sendError(res, 'This payment method is not available'); return; }
  const terms = renderPaymentTerms(config, isBooking(application));
  const accepted = parseTerms(req.body?.acceptedTerms);
  if (terms.some((t) => !accepted.includes(t))) { sendError(res, 'Please tick all the confirmations before submitting'); return; }

  if (await Payment.exists({ utr })) {
    sendError(res, 'This reference has already been submitted. Please check it in your payment app or bank statement.', 409); return;
  }

  // Screenshot last, so a rejected submission never leaves a file behind.
  let proof: { url: string; publicId: string } | null = null;
  if (req.file) {
    proof = await uploadToCloudinary(req.file.buffer, `users/${req.user!._id}/payments/${application.referenceId}`, 'auto', { private: true });
  }

  const submittedAt = new Date();
  const payment = await Payment.findOneAndUpdate(
    { _id: paymentId, ...refTo(application), user: req.user!._id, status: 'pending' },
    {
      $set: {
        status: 'awaiting_verification', method, gateway: method, utr, acceptedTerms: terms, submittedAt,
        verifyBy: new Date(submittedAt.getTime() + config.verificationHours * 60 * 60 * 1000),
        remindersSent: [],
        ...(proof ? { proofUrl: proof.url, proofPublicId: proof.publicId } : {}),
      },
    },
    { new: true }
  );
  if (!payment) {
    if (proof) deleteFromCloudinary(proof.publicId, proof.url).catch(() => {});
    sendError(res, 'This payment was already submitted. Please refresh the page.', 409); return;
  }

  const amount = `₹${payment.amount.toLocaleString('en-IN')}`;
  const via = METHOD_LABELS[method];
  await notifyAdmins({
    title: `${via} Payment to Verify`,
    message: `${req.user!.name} submitted a ${via.toLowerCase()} payment of ${amount} for ${application.referenceId} (UTR ${utr})${proof ? ' with a screenshot' : ''}. Match it against the bank statement.`,
    type: 'payment_submitted',
    ...refTo(application),
  });
  await notifyUser(req.user!._id, {
    title: 'Payment Submitted',
    message: `We received your payment details for ${application.referenceId}. We will verify them within ${config.verificationHours} hours.`,
    type: 'status_update',
    ...refTo(application),
  });

  // Emails go out in the background so the customer isn't kept waiting on them.
  alertAdminsOfPayment(payment, 'new').catch((err) => console.error('[PAYMENT_ALERT] New payment alert failed', err));

  sendSuccess(res, payment, 'Payment submitted for verification');
};
