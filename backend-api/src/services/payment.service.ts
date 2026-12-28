import Payment, { IPayment } from '../models/Payment';
import PaymentConfig, { DEFAULT_PAYMENT_TERMS, IPaymentConfig, LEGACY_UPI_TERMS } from '../models/PaymentConfig';
import Application, { IApplication } from '../models/Application';
import PromoCode from '../models/PromoCode';
import User from '../models/User';
import AdminNotification from '../models/AdminNotification';
import Notification from '../models/Notification';
import { sendPaymentReviewEmail } from './email.service';
import { getIO } from '../utils/socket';

// Stages before the file goes to the embassy. The customer may pay in any of them.
export const PRE_PAYMENT_STAGES = ['submitted', 'documents_under_review', 'documents_approved', 'form_approval', 'payment_pending'];

// Where a new application waits for its payment; a verified payment moves it on.
export const AWAITING_PAYMENT_STAGES = ['submitted', 'payment_pending'];

export const UPI_ID_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;
export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export type PaymentMethodChoice = 'upi' | 'bank_transfer';

// A UPI reference (RRN / UTR) is 12 digits. Bank transfer references vary by rail:
// IMPS 12 digits, NEFT 16 characters, RTGS 22, all letters and digits.
const REFERENCE_RE: Record<PaymentMethodChoice, RegExp> = {
  upi: /^\d{12}$/,
  bank_transfer: /^[A-Z0-9]{12,22}$/,
};
export const normalizeReference = (value: unknown) => String(value ?? '').replace(/\s+/g, '').toUpperCase();
export const isValidReference = (method: PaymentMethodChoice, ref: string) => REFERENCE_RE[method].test(ref);

export async function loadPaymentConfig() {
  const config = await PaymentConfig.findOneAndUpdate({}, {}, { upsert: true, new: true, setDefaultsOnInsert: true });
  // Upgrade the original UPI-only confirmations now that bank transfer shares them.
  if (JSON.stringify(config.terms) === JSON.stringify(LEGACY_UPI_TERMS)) {
    config.terms = [...DEFAULT_PAYMENT_TERMS];
    await config.save();
  }
  return config;
}

export const isUpiConfigured = (config: IPaymentConfig) => UPI_ID_RE.test(config.upiId) && !!config.payeeName;
export const isBankConfigured = (config: IPaymentConfig) =>
  !!config.accountName && /^\d{6,20}$/.test(config.accountNumber) && IFSC_RE.test(config.ifsc);

export const availableMethods = (config: IPaymentConfig): PaymentMethodChoice[] => [
  ...(isUpiConfigured(config) ? ['upi' as const] : []),
  ...(isBankConfigured(config) ? ['bank_transfer' as const] : []),
];

export const METHOD_LABELS: Record<string, string> = { upi: 'UPI', bank_transfer: 'Bank transfer', cash: 'Cash', manual_override: 'Manual', online: 'Card (legacy)' };

/** The confirmations exactly as the customer sees them. */
export const renderPaymentTerms = (config: IPaymentConfig): string[] =>
  config.terms
    .map((t) => t.split('{hours}').join(String(config.verificationHours)).trim())
    .filter(Boolean);

/**
 * upi:// deep link, also encoded into the QR. Built by hand rather than with
 * URLSearchParams, which writes spaces as "+" and some UPI apps show them literally.
 * `tr` is only valid for merchant UPI IDs, so it goes in only with a merchant code.
 */
export function buildUpiLink(config: IPaymentConfig, amount: number, note: string, reference: string): string {
  const params: [string, string][] = [
    ['pa', config.upiId],
    ['pn', config.payeeName],
    ['am', amount.toFixed(2)],
    ['cu', 'INR'],
    ['tn', note],
  ];
  if (config.merchantCode) params.push(['mc', config.merchantCode], ['tr', reference]);
  return `upi://pay?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}

export async function hasCompletedPayment(applicationId: unknown): Promise<boolean> {
  return !!(await Payment.exists({ application: applicationId, status: 'completed' }));
}

/**
 * Whether money is still owed. Past the embassy step this trusts only the flag staff set
 * when they went on unpaid: older applications there were paid before payments were recorded.
 */
export async function isUnpaid(app: Pick<IApplication, '_id' | 'status' | 'paymentAmount' | 'startedUnpaid'>): Promise<boolean> {
  if (!(app.paymentAmount > 0) || !(PRE_PAYMENT_STAGES.includes(app.status) || app.startedUnpaid)) return false;
  return !(await hasCompletedPayment(app._id));
}

export async function notifyUser(userId: unknown, notif: { title: string; message: string; type: string; application: unknown }) {
  const created = await Notification.create({ user: userId, ...notif });
  try { getIO().to(`user_${userId}`).emit('notification', created); } catch (err) { console.error('Socket emission failed', err); }
}

export async function notifyAdmins(notif: { title: string; message: string; type: string; application: unknown }) {
  const created = await AdminNotification.create(notif);
  try { getIO().to('admin_room').emit('admin_notification', created); } catch (err) { console.error('Socket emission failed', err); }
}

/** Tells every open admin screen that the verification queue changed. */
export function announceQueueChange(): void {
  try { getIO().to('admin_room').emit('payments_changed'); } catch { /* sockets not running (e.g. serverless) */ }
}

type Reviewer = { _id: unknown; name: string };

/**
 * Marks a submitted payment as verified and starts the application. The status flip
 * is conditional, so two admins clicking at once can't both run the side effects.
 * Returns null when the payment was not awaiting verification.
 */
export async function approvePayment(
  paymentId: string,
  admin: Reviewer,
  note = '',
  received: { amount?: number | null; bankCreditDate?: string } = {},
): Promise<IPayment | null> {
  const current = await Payment.findOne({ _id: paymentId, status: 'awaiting_verification' }).select('utr');
  if (!current) return null;

  const now = new Date();
  const payment = await Payment.findOneAndUpdate(
    { _id: paymentId, status: 'awaiting_verification' },
    {
      $set: {
        status: 'completed',
        transactionId: current.utr || '',
        paidAt: now,
        verifiedAt: now,
        verifiedBy: admin._id,
        verifiedByName: admin.name,
        ...(note ? { adminNote: note } : {}),
        ...(received.amount != null ? { receivedAmount: received.amount } : {}),
        ...(received.bankCreditDate ? { bankCreditDate: received.bankCreditDate } : {}),
      },
    },
    { new: true }
  );
  if (!payment) return null;
  announceQueueChange();

  const application = await Application.findById(payment.application);
  if (!application) return payment;
  // An application that already moved on keeps its place.
  if (AWAITING_PAYMENT_STAGES.includes(application.status)) {
    application.status = 'payment_completed';
    await application.save();
  }

  const user = await User.findById(payment.user).select('name email');

  if (payment.promoCode) {
    await PromoCode.findByIdAndUpdate(payment.promoCode, {
      $inc: { usageCount: 1 },
      $push: {
        usedBy: {
          user: payment.user,
          userName: user?.name || '',
          userEmail: user?.email || '',
          applicationId: application._id,
          applicationRef: application.referenceId,
          usedAt: now,
          discountApplied: payment.discountApplied || 0,
        },
      },
    });
  }

  await notifyUser(payment.user, {
    title: 'Payment Verified',
    message: `Your payment of ₹${payment.amount.toLocaleString('en-IN')} for application ${application.referenceId} has been verified. Thank you.`,
    type: 'status_update',
    application: application._id,
  });

  if (user) {
    sendPaymentReviewEmail(user.email, user.name, application.referenceId, String(application._id), { verified: true, amount: payment.amount })
      .catch((err) => console.error('Payment verified email failed', err));
  }

  return payment;
}

/**
 * Rejects a submitted payment. The UTR is moved aside so the customer can submit
 * the same reference again if the rejection was a mistake on either side.
 */
export async function rejectPayment(paymentId: string, admin: Reviewer, reason: string): Promise<IPayment | null> {
  const current = await Payment.findOne({ _id: paymentId, status: 'awaiting_verification' }).select('utr');
  if (!current) return null;

  const payment = await Payment.findOneAndUpdate(
    { _id: paymentId, status: 'awaiting_verification' },
    {
      $set: {
        status: 'failed',
        failureReason: reason,
        failedAt: new Date(),
        verifiedBy: admin._id,
        verifiedByName: admin.name,
        rejectedUtr: current.utr || '',
      },
      $unset: { utr: '' },
    },
    { new: true }
  );
  if (!payment) return null;
  announceQueueChange();

  const application = await Application.findById(payment.application);
  if (!application) return payment;
  if (application.status === 'submitted') {
    application.status = 'payment_pending';
    await application.save();
  }

  await notifyUser(payment.user, {
    title: 'Payment Could Not Be Verified',
    message: `We could not verify your payment for application ${application.referenceId}: ${reason}. Please check the details and submit the payment again from the application page.`,
    type: 'payment_failed',
    application: application._id,
  });

  const user = await User.findById(payment.user).select('name email');
  if (user) {
    sendPaymentReviewEmail(user.email, user.name, application.referenceId, String(application._id), { verified: false, reason })
      .catch((err) => console.error('Payment rejected email failed', err));
  }

  return payment;
}
