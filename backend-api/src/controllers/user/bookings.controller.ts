import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware';
import Booking, { IBooking } from '../../models/Booking';
import Payment from '../../models/Payment';
import { isBookingKey } from '../../config/serviceInquiries';
import { deliveryUrl } from '../../services/cloudinary.service';
import { say } from '../../services/chat.service';
import { moneyOfAll, openBooking } from '../../services/booking.service';
import { loadPaymentConfig, moneyOf, notifyAdmins, rupees } from '../../services/payment.service';
import { EMAIL_RE, readRequest } from '../../services/request.service';
import { sendError, sendSuccess } from '../../utils/response';

const clean = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

/** Only what the customer may see: no storage paths, no tax notes, no staff names. */
function forCustomer(b: IBooking) {
  const { _id, referenceId, service, application, status, closed, title, summary, details, startDate, endDate, people, tour, offer, change, acceptedAt, files, deliveredAt, createdAt } = b.toObject() as unknown as IBooking;
  return {
    _id, referenceId, service, application, status, title, summary, details, startDate, endDate, people, tour, change, acceptedAt, deliveredAt, createdAt,
    closed: closed && { at: closed.at, reason: closed.reason },
    offer: offer && { offerId: offer.offerId, price: offer.price, text: offer.text, at: offer.at, fileName: offer.file?.name || '' },
    files: files.map((f) => ({ _id: f._id, name: f.name, at: f.at })),
  };
}

export const createBooking = async (req: AuthRequest, res: Response): Promise<void> => {
  const { service, application, consent } = req.body || {};
  if (!isBookingKey(service)) { sendError(res, 'Unknown service', 404); return; }
  if (consent !== true) { sendError(res, 'Please accept the terms to send your request'); return; }
  const user = req.user!;
  const contact = {
    name: clean(req.body.name, 100) || user.name, email: clean(req.body.email, 200).toLowerCase() || user.email,
    phone: clean(req.body.phone, 30) || user.phone, location: clean(req.body.location, 100),
  };
  if (!EMAIL_RE.test(contact.email)) { sendError(res, 'That email address does not look right'); return; }
  const request = await readRequest(service, req.body);
  if ('error' in request) { sendError(res, request.error); return; }
  const booking = await openBooking({ user, service, request, contact, application: application ? String(application) : undefined });
  sendSuccess(res, { _id: booking._id, referenceId: booking.referenceId }, 'Request received', 201);
};

/** ?application= gives only those of one visa. */
export const getBookings = async (req: AuthRequest, res: Response): Promise<void> => {
  const { application } = req.query;
  const bookings = await Booking.find({ user: req.user!._id, ...(typeof application === 'string' && /^[a-f0-9]{24}$/i.test(application) ? { application } : {}) }).sort({ createdAt: -1 });
  const money = await moneyOfAll(bookings);
  sendSuccess(res, bookings.map((b) => ({ ...forCustomer(b), due: money.get(String(b._id))!.due })));
};

export const getBooking = async (req: AuthRequest, res: Response): Promise<void> => {
  const booking = await Booking.findOne({ _id: req.params.id, user: req.user!._id }).populate('application', 'referenceId');
  if (!booking) { sendError(res, 'Booking not found', 404); return; }
  const [money, payment, payments, config] = await Promise.all([
    moneyOf(booking),
    Payment.findOne({ booking: booking._id, amount: { $gt: 0 }, status: { $ne: 'cancelled' } }).sort({ createdAt: -1 })
      .select('amount method status utr rejectedUtr submittedAt failureReason failedAt paidAt createdAt'),
    Payment.find({ booking: booking._id, status: 'completed' }).sort({ paidAt: 1 }).select('amount method paidAt'),
    loadPaymentConfig(),
  ]);
  sendSuccess(res, { booking: forCustomer(booking), money, payment, payments, verificationHours: config.verificationHours });
};

/** The customer takes the price, or says what to change. Nothing is booked before a yes. */
export const answerOffer = async (req: AuthRequest, res: Response): Promise<void> => {
  const ok = req.body?.ok === true;
  const change = clean(req.body?.change, 500);
  if (!ok && !change) { sendError(res, 'Tell us what to change'); return; }
  const now = await Booking.findOne({ _id: req.params.id, user: req.user!._id });
  if (!now) { sendError(res, 'Booking not found', 404); return; }

  // One conditional write, so a yes never lands on a price the team replaced meanwhile.
  const offer = now.offer;
  const booking = offer && offer.offerId === req.body?.offerId && await Booking.findOneAndUpdate(
    { _id: now._id, status: 'offer', closed: null, 'offer.offerId': offer.offerId },
    ok
      ? { $set: { status: 'booking', acceptedAt: new Date(), change: '', paymentAmount: offer.price, taxable: offer.taxable, gstAmount: offer.gst } }
      : { $set: { status: 'asked', change } },
    { new: true },
  );
  if (!offer || !booking) { sendError(res, 'The price has changed. Please load the page again.', 409); return; }

  await say(booking.user, 'customer', ok ? `Yes, please book it for ${rupees(offer.price)}.` : `Please change it: ${change}`,
    { name: req.user!.name, booking: booking._id, applicationRef: booking.referenceId, quiet: true });
  await notifyAdmins({
    title: ok ? 'Price accepted' : 'Customer wants a change', type: 'booking_answer', booking: booking._id,
    message: ok ? `${req.user!.name} said yes to ${rupees(offer.price)} for ${booking.referenceId}. Please book it.` : `${booking.referenceId}: ${change}`,
  });
  sendSuccess(res, forCustomer(booking), ok ? 'You said yes. We book it now.' : 'Our team changes it and sends you a new price.');
};

/** A one hour link to the file of the price, or to a ticket. */
export const getBookingFile = async (req: AuthRequest, res: Response): Promise<void> => {
  const booking = await Booking.findOne({ _id: req.params.id, user: req.user!._id });
  const file = req.params.file === 'offer' ? booking?.offer?.file : booking?.files.find((f) => String(f._id) === req.params.file);
  if (!file) { sendError(res, 'File not found', 404); return; }
  sendSuccess(res, { url: deliveryUrl(file.url, file.publicId) });
};
