import { Response } from 'express';
import { AdminRequest } from '../../middleware/adminAuth.middleware';
import AgentLedger from '../../models/AgentLedger';
import Application from '../../models/Application';
import Booking from '../../models/Booking';
import Payment from '../../models/Payment';
import PromoCode from '../../models/PromoCode';
import User from '../../models/User';
import {
  METHOD_LABELS, PRE_PAYMENT_STAGES, Payable, announceQueueChange, findPayable, isBooking, moneyFrom, moneyOf, normalizeReference, notifyUser, pathOf, payableOf, refTo, rupees, settle, wordFor,
} from '../../services/payment.service';
import { giveBackPromo, promoWorth, setPromoWorth, takePromo } from '../../services/promo.service';
import { customerAppUrl, sendInquiryReplyEmail, sendPaymentReviewEmail } from '../../services/email.service';
import { logActivity } from '../../utils/activityLog';
import { istDay } from '../../utils/ist';
import { sendError, sendSuccess } from '../../utils/response';

const STAFF_METHODS = ['cash', 'upi', 'bank_transfer', 'card', 'cheque'];
const CHANGED = 'The payments have changed. Please load the page again.';

/** Takes the version staff had on screen, so a double click or two people cannot save twice. */
const claim = async (app: Payable, version: unknown) => {
  const filter = { _id: app._id, moneyVersion: Number(version) || { $in: [0, null] } };
  const next = { $inc: { moneyVersion: 1 } };
  return isBooking(app) ? Booking.findOneAndUpdate(filter, next) : Application.findOneAndUpdate(filter, next);
};

/** What only the team sees about a discount. */
const teamFields = async (app: Payable): Promise<{ discountNote?: string; staffPromo?: string }> => (isBooking(app)
  ? await Booking.findById(app._id).select('+discountNote +staffPromo') : await Application.findById(app._id).select('+discountNote +staffPromo')) ?? {};

export async function tellCustomer(app: Payable, title: string, message: string, email: (user: { email: string; name: string }) => Promise<void>) {
  await notifyUser(app.user, { title, message, type: 'status_update', ...refTo(app) });
  const user = await User.findById(app.user).select('name email');
  if (user) email(user).catch((err) => console.error(`${title} email failed`, err));
}

export const updateEmail = (app: Payable, subject: string, body: string) => (user: { email: string; name: string }) =>
  sendInquiryReplyEmail({
    ...user, email: user.email, name: user.name, subject: `${subject}: ${app.referenceId}`, title: subject, body,
    link: customerAppUrl(pathOf(app)), linkLabel: `Open my ${wordFor(app)}`,
  });

/** Money staff took by hand, or gave back. A return is a completed payment with a minus amount. */
export const recordMoney = async (req: AdminRequest, res: Response): Promise<void> => {
  const back = req.body?.kind === 'back';
  const amount = Math.round(Number(req.body?.amount) * 100) / 100;
  if (!(amount > 0)) { sendError(res, 'Enter an amount'); return; }
  const app = await findPayable(req.params.kind, { _id: req.params.id });
  if (!app) { sendError(res, 'Not found', 404); return; }

  const now = await moneyOf(app);
  if (!back && amount > now.due) { sendError(res, now.due > 0 ? `Only ${rupees(now.due)} is left to pay.` : 'Nothing is left to pay.'); return; }
  if (back && amount > now.paid - now.returned) { sendError(res, `We hold ${rupees(now.paid - now.returned)} for this ${wordFor(app)}.`); return; }
  if (!back && await Payment.exists({ ...refTo(app), status: 'awaiting_verification' })) {
    sendError(res, 'A payment from the customer is waiting for verification. Approve or reject it first.', 409); return;
  }
  // An agent who paid on credit gets the money back on that account.
  const onCredit = back && !!(await Payment.exists({ ...refTo(app), status: 'completed', method: 'credit' }));
  const method = onCredit ? 'credit' : String(req.body?.method);
  if (!onCredit && !STAFF_METHODS.includes(method)) { sendError(res, 'Choose how it was paid'); return; }

  const reference = normalizeReference(req.body?.reference).slice(0, 40);
  const online = method === 'upi' || method === 'bank_transfer';
  if (online && reference && await Payment.exists({ utr: reference })) {
    sendError(res, 'This reference is already saved on another payment.', 409); return;
  }
  if (!(await claim(app, req.body?.version))) { sendError(res, CHANGED, 409); return; }

  const at = new Date();
  await Payment.create({
    ...refTo(app), user: app.user, amount: back ? -amount : amount, method, status: 'completed',
    transactionId: reference, ...(online && reference ? { utr: reference } : {}),
    markedByAdmin: true, adminNote: String(req.body?.note ?? '').trim().slice(0, 200),
    paidAt: at, verifiedBy: req.admin!._id, verifiedByName: req.admin!.name,
  });
  if (onCredit) {
    await AgentLedger.create({
      agent: app.user, date: at, kind: 'adjustment', credit: amount, application: app._id, reference: app.referenceId,
      description: `${app.referenceId} · Money returned`, by: req.admin!.name,
    });
  }
  const left = await settle(app);

  if (back) {
    const text = `We returned ${rupees(amount)} for ${wordFor(app)} ${app.referenceId}${onCredit ? ' to your agent account' : ` by ${METHOD_LABELS[method].toLowerCase()}`}.`;
    await tellCustomer(app, 'Money Returned', text, updateEmail(app, 'Money returned', text));
  } else {
    await tellCustomer(app, 'Payment Received', `We received ${rupees(amount)} for ${wordFor(app)} ${app.referenceId}. ${left.due > 0 ? `${rupees(left.due)} is left to pay.` : 'Everything is paid.'}`,
      (user) => sendPaymentReviewEmail(user.email, user.name, app.referenceId, { path: pathOf(app), word: wordFor(app) }, { verified: true, amount, left: left.due }));
  }
  logActivity(req, 'create', 'Payment', `${back ? 'Returned' : 'Took'} ${rupees(amount)}, ${METHOD_LABELS[method]}, ${app.referenceId}`);
  sendSuccess(res, left, back ? `${rupees(amount)} returned` : `${rupees(amount)} received`, 201);
};

/** The discount on the whole price, as an amount or by a promo code. It can never go below what is already paid. */
export const setDiscount = async (req: AdminRequest, res: Response): Promise<void> => {
  const code = String(req.body?.code ?? '').trim().toUpperCase().slice(0, 40);
  let discount = Number(req.body?.discount);
  if (!code && (!Number.isInteger(discount) || discount < 0)) { sendError(res, 'Enter the discount in whole rupees'); return; }
  const app = await findPayable(req.params.kind, { _id: req.params.id });
  if (!app) { sendError(res, 'Not found', 404); return; }
  const now = await moneyOf(app);
  const { staffPromo: before = '' } = await teamFields(app);
  if (code) {
    if (code === before) { sendError(res, 'This code is used here already', 409); return; }
    if (now.promo) { sendError(res, 'The customer already paid with a promo code', 409); return; }
    if (!now.price) { sendError(res, 'There is no price yet'); return; }
    const user = await User.findById(app.user).select('name email');
    const promo = user && await takePromo(code, app, user);
    if (!promo) { sendError(res, 'This code does not work. It is off, over, or used up.'); return; }
    discount = promoWorth(promo, now.price);
  }
  const undo = async () => { if (code) await giveBackPromo(code, app._id); };
  const most = Math.floor(now.discount + now.due);
  if (discount > most) {
    await undo();
    sendError(res, now.due > 0 ? `The discount can be up to ${rupees(most)}.` : 'Everything is paid. Return money instead.'); return;
  }
  if (!(await claim(app, req.body?.version))) { await undo(); sendError(res, CHANGED, 409); return; }
  const change = { $set: { discount, discountNote: String(req.body?.note ?? '').trim().slice(0, 200), discountAt: discount ? new Date() : null, staffPromo: code } };
  await (isBooking(app) ? Booking.updateOne({ _id: app._id }, change) : Application.updateOne({ _id: app._id }, change));
  if (code) await setPromoWorth(code, app._id, discount);
  if (before) await giveBackPromo(before, app._id);
  const left = await settle(app);
  if (discount > now.discount) {
    const text = `You have a discount of ${rupees(discount)} on ${wordFor(app)} ${app.referenceId}. ${left.due > 0 ? `${rupees(left.due)} is left to pay.` : 'Everything is paid.'}`;
    await tellCustomer(app, 'Discount Added', text, updateEmail(app, 'Discount added', text));
  }
  logActivity(req, 'update', 'Payment', `Discount ${rupees(now.discount)} to ${rupees(discount)}${code ? `, code ${code}` : ''}, ${app.referenceId}`);
  sendSuccess(res, left, 'Discount saved');
};

/** A wrong entry is never deleted, only marked, so the books still show it. */
export const cancelPayment = async (req: AdminRequest, res: Response): Promise<void> => {
  const reason = String(req.body?.reason ?? '').trim().slice(0, 200);
  if (!reason) { sendError(res, 'Write why this entry is wrong'); return; }
  const payment = await Payment.findOne({ _id: req.params.id, status: 'completed' });
  if (!payment) { sendError(res, 'This entry is already cancelled', 409); return; }
  if (payment.method === 'credit') { sendError(res, 'This is on an agent account. Correct it there.'); return; }
  const app = await payableOf(payment);
  if (!app) { sendError(res, 'Its application or booking is gone', 404); return; }
  const now = await moneyOf(app);
  if (payment.amount > 0 && now.paid - payment.amount < now.returned) {
    sendError(res, 'Money was already returned from this payment. Cancel that entry first.'); return;
  }

  const done = await Payment.findOneAndUpdate(
    { _id: payment._id, status: 'completed' },
    { $set: { status: 'cancelled', failureReason: reason, failedAt: new Date(), cancelledByName: req.admin!.name, rejectedUtr: payment.utr || '' }, $unset: { utr: '' } },
    { new: true },
  );
  if (!done) { sendError(res, CHANGED, 409); return; }
  if (payment.promoCode) {
    await PromoCode.updateOne({ _id: payment.promoCode, usageCount: { $gt: 0 } }, { $inc: { usageCount: -1 }, $pull: { usedBy: { applicationId: app._id } } });
  }
  const left = await settle(app);
  announceQueueChange();
  logActivity(req, 'update', 'Payment', `Cancelled ${rupees(payment.amount)}, ${app.referenceId}: ${reason}`);
  sendSuccess(res, left, 'Entry cancelled');
};

/** The money of one application or booking, for people who do not open the file itself. */
export const getMoney = async (req: AdminRequest, res: Response): Promise<void> => {
  const app = await findPayable(req.params.kind, { _id: req.params.id });
  if (!app) { sendError(res, 'Not found', 404); return; }
  const [more, user, money, payments] = await Promise.all([
    teamFields(app),
    User.findById(app.user).select('name email phone'), moneyOf(app), Payment.find(refTo(app)).sort({ createdAt: -1 }),
  ]);
  sendSuccess(res, {
    application: { _id: app._id, referenceId: app.referenceId, moneyVersion: app.moneyVersion, discountNote: more.discountNote || '', staffPromo: more.staffPromo || '' },
    user, money, payments,
  });
};

/** Every application and booking with something left to pay. */
export async function openDues() {
  const [open, openBookings] = await Promise.all([
    Application.find({ paymentAmount: { $gt: 0 }, $or: [{ status: { $in: PRE_PAYMENT_STAGES } }, { startedUnpaid: true }] })
      .select('referenceId status paymentAmount discount startedUnpaid createdAt user visaType country')
      .populate([{ path: 'visaType', select: 'name' }, { path: 'country', select: 'name flag' }]).populate('user', 'name phone').sort({ createdAt: 1 }).limit(2000),
    Booking.find({ paymentAmount: { $gt: 0 }, closed: null })
      .select('referenceId status service title paymentAmount discount closed createdAt user').populate('user', 'name phone').sort({ createdAt: 1 }).limit(2000),
  ]);
  const sums = await Payment.aggregate([
    { $match: { status: 'completed', $or: [{ application: { $in: open.map((a) => a._id) } }, { booking: { $in: openBookings.map((b) => b._id) } }] } },
    { $group: { _id: { $ifNull: ['$booking', '$application'] }, paid: { $sum: { $max: ['$amount', 0] } }, net: { $sum: '$amount' }, promo: { $sum: '$discountApplied' } } },
  ]);
  const sumOf = new Map(sums.map((s) => [String(s._id), s]));
  return [
    ...open.map((a) => {
      const money = moneyFrom(a, sumOf.get(String(a._id)));
      return { _id: a._id, referenceId: a.referenceId, status: a.status, createdAt: a.createdAt, user: a.user, visaType: a.visaType, country: a.country, paid: money.paid, due: money.due };
    }),
    ...openBookings.map((b) => {
      const money = moneyFrom(b, sumOf.get(String(b._id)));
      return { _id: b._id, referenceId: b.referenceId, status: b.status, service: b.service, title: b.title, createdAt: b.createdAt, user: b.user, paid: money.paid, due: money.due };
    }),
  ].filter((a) => a.due > 0).sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
}

/** One month of money in and out, and every application and booking with something left to pay. */
export const getPaymentBook = async (req: AdminRequest, res: Response): Promise<void> => {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(req.query.month)) ? String(req.query.month) : istDay().slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const start = new Date(`${month}-01T00:00:00+05:30`);
  const end = new Date(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01T00:00:00+05:30`);

  const [rows, due] = await Promise.all([
    Payment.find({ status: { $in: ['completed', 'cancelled'] }, paidAt: { $gte: start, $lt: end } })
      .select('amount method status paidAt transactionId adminNote verifiedByName cancelledByName failureReason application booking user')
      .populate('application', 'referenceId').populate('booking', 'referenceId').populate('user', 'name').sort({ paidAt: -1 }).limit(5000).lean(),
    openDues(),
  ]);

  // Agent credit is an invoice on their account, not money that came in.
  const real = rows.filter((r) => r.status === 'completed' && r.method !== 'credit');
  sendSuccess(res, {
    month, rows, due,
    received: real.reduce((s, r) => s + Math.max(0, r.amount), 0),
    returned: real.reduce((s, r) => s - Math.min(0, r.amount), 0),
    left: due.reduce((s, a) => s + a.due, 0),
  });
};
