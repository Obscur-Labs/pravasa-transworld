import Payment, { IPayment } from '../models/Payment';
import PaymentConfig, { DEFAULT_PAYMENT_TERMS, IPaymentConfig, LEGACY_UPI_TERMS } from '../models/PaymentConfig';
import Application, { IApplication } from '../models/Application';
import Booking, { IBooking } from '../models/Booking';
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

export const METHOD_LABELS: Record<string, string> = { upi: 'UPI', bank_transfer: 'Bank transfer', cash: 'Cash', manual_override: 'Manual', online: 'Card (legacy)', credit: 'Agent credit', card: 'Card', cheque: 'Cheque' };

/** The confirmations exactly as the customer sees them. For a booking they speak of the booking. */
export const renderPaymentTerms = (config: IPaymentConfig, booking = false): string[] =>
  config.terms
    .map((t) => t.split('{hours}').join(String(config.verificationHours)).trim())
    .map((t) => (booking ? t.replace(/visa processing/g, 'my booking').replace(/\bapplication\b/g, 'booking') : t))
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

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const round = (n: number) => Math.round(n * 100) / 100;

/** What a payment is for. Both have the same money fields. */
export type Payable = IApplication | IBooking;
export type PayableKind = 'applications' | 'bookings';
type PricedApplication = Pick<IApplication, '_id' | 'status' | 'paymentAmount' | 'discount' | 'startedUnpaid'>;
type Priced = PricedApplication | Pick<IBooking, '_id' | 'service' | 'closed' | 'paymentAmount' | 'discount'>;

export const isBooking = <T extends object>(p: T): p is T & IBooking => !!(p as { service?: string }).service;
/** The field of a payment, notification or ledger line that points at it. */
export const refTo = (p: { _id: unknown }) => (isBooking(p) ? { booking: p._id } : { application: p._id });
export const wordFor = (p: object) => (isBooking(p) ? 'booking' : 'application');
export const pathOf = (p: { _id: unknown }) => `/${isBooking(p) ? 'bookings' : 'applications'}/${p._id}`;
export const findPayable = (kind: string, filter: Record<string, unknown>): Promise<Payable | null> =>
  (kind === 'bookings' ? Booking.findOne(filter).exec() : Application.findOne(filter).exec());
export const payableOf = (payment: Pick<IPayment, 'application' | 'booking'>) =>
  findPayable(payment.booking ? 'bookings' : 'applications', { _id: payment.booking || payment.application });

export interface Money {
  /** Full price with GST, before any discount. */
  price: number;
  discount: number;
  promo: number;
  total: number;
  paid: number;
  returned: number;
  due: number;
  /** Paid above the price, to give back. */
  extra: number;
}

/** The money of one application or booking, from the sums of its completed payments. */
export function moneyFrom(app: Priced, sums?: { paid: number; net: number; promo: number }): Money {
  const { paid = 0, net = 0, promo = 0 } = sums || {};
  const price = app.paymentAmount || 0;
  const discount = app.discount || 0;
  const total = Math.max(0, round(price - discount - promo));
  const returned = round(paid - net);
  // Past the embassy step only the flag counts: older applications there were paid before
  // payments were recorded. Returned money is never asked for again.
  const open = isBooking(app) ? !app.closed
    : PRE_PAYMENT_STAGES.includes((app as PricedApplication).status) || (app as PricedApplication).startedUnpaid;
  return {
    price, discount, promo, total, paid: round(paid), returned,
    due: open ? Math.max(0, round(total - paid)) : 0,
    extra: Math.max(0, round(paid - returned - total)),
  };
}

export async function moneyOf(app: Priced): Promise<Money> {
  const [sums] = await Payment.aggregate([
    { $match: { ...refTo(app), status: 'completed' } },
    { $group: { _id: null, paid: { $sum: { $max: ['$amount', 0] } }, net: { $sum: '$amount' }, promo: { $sum: '$discountApplied' } } },
  ]);
  return moneyFrom(app, sums);
}

export const isUnpaid = async (app: Priced): Promise<boolean> => (await moneyOf(app)).due > 0;

/** After any change to the money: moves the application on when it is all paid, or reopens the payment. */
export async function settle(owner: Payable): Promise<Money> {
  if (isBooking(owner)) {
    const booking = await Booking.findByIdAndUpdate(owner._id, { $inc: { moneyVersion: 1 } }, { new: true });
    if (!booking) throw new Error('Booking not found');
    return moneyOf(booking);
  }
  const app = await Application.findByIdAndUpdate(owner._id, { $inc: { moneyVersion: 1 } }, { new: true });
  if (!app) throw new Error('Application not found');
  const { total, paid } = await moneyOf(app);
  if (total > paid) {
    if (app.status === 'payment_completed') app.status = 'payment_pending';
    else if (!PRE_PAYMENT_STAGES.includes(app.status)) app.startedUnpaid = true;
  } else if (AWAITING_PAYMENT_STAGES.includes(app.status)) app.status = 'payment_completed';
  if (app.isModified()) await app.save();
  return moneyOf(app);
}

export async function notifyUser(userId: unknown, notif: { title: string; message: string; type: string; application?: unknown; booking?: unknown }) {
  const created = await Notification.create({ user: userId, ...notif });
  try { getIO().to(`user_${userId}`).emit('notification', created); } catch (err) { console.error('Socket emission failed', err); }
}

export async function notifyAdmins(notif: { title: string; message: string; type: string; application?: unknown; booking?: unknown }) {
  const created = await AdminNotification.create(notif);
  try { getIO().to(notif.type === 'chat_message' ? 'admin_chats' : 'admin_room').emit('admin_notification', created); } catch (err) { console.error('Socket emission failed', err); }
}

/** Tells every open admin screen that the verification queue changed. */
export function announceQueueChange(): void {
  try { getIO().to('staff_room').emit('payments_changed'); } catch { /* sockets not running (e.g. serverless) */ }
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
        // What really came is what counts; the rest stays to pay.
        ...(received.amount != null ? { receivedAmount: received.amount, amount: received.amount } : {}),
        ...(received.bankCreditDate ? { bankCreditDate: received.bankCreditDate } : {}),
      },
    },
    { new: true }
  );
  if (!payment) return null;
  announceQueueChange();

  const paidFor = await payableOf(payment);
  if (!paidFor) return payment;
  const { due } = await settle(paidFor);

  const user = await User.findById(payment.user).select('name email');

  if (payment.promoCode && !isBooking(paidFor)) {
    await PromoCode.findByIdAndUpdate(payment.promoCode, {
      $inc: { usageCount: 1 },
      $push: {
        usedBy: {
          user: payment.user,
          userName: user?.name || '',
          userEmail: user?.email || '',
          applicationId: paidFor._id,
          applicationRef: paidFor.referenceId,
          usedAt: now,
          discountApplied: payment.discountApplied || 0,
        },
      },
    });
  }

  await notifyUser(payment.user, {
    title: 'Payment Verified',
    message: `We received your payment of ${rupees(payment.amount)} for ${wordFor(paidFor)} ${paidFor.referenceId}. ${due > 0 ? `${rupees(due)} is left to pay.` : 'Everything is paid. Thank you.'}`,
    type: 'status_update',
    ...refTo(paidFor),
  });

  if (user) {
    sendPaymentReviewEmail(user.email, user.name, paidFor.referenceId, { path: pathOf(paidFor), word: wordFor(paidFor) }, { verified: true, amount: payment.amount, left: due })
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

  const paidFor = await payableOf(payment);
  if (!paidFor) return payment;
  if (!isBooking(paidFor) && paidFor.status === 'submitted') {
    paidFor.status = 'payment_pending';
    await paidFor.save();
  }

  await notifyUser(payment.user, {
    title: 'Payment Could Not Be Verified',
    message: `We could not verify your payment for ${wordFor(paidFor)} ${paidFor.referenceId}: ${reason}. Please check the details and submit the payment again from its page.`,
    type: 'payment_failed',
    ...refTo(paidFor),
  });

  const user = await User.findById(payment.user).select('name email');
  if (user) {
    sendPaymentReviewEmail(user.email, user.name, paidFor.referenceId, { path: pathOf(paidFor), word: wordFor(paidFor) }, { verified: false, reason })
      .catch((err) => console.error('Payment rejected email failed', err));
  }

  return payment;
}
