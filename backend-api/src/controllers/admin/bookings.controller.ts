import { randomUUID } from 'crypto';
import { Response } from 'express';
import { AdminRequest } from '../../middleware/adminAuth.middleware';
import Admin from '../../models/Admin';
import Booking, { IBooking } from '../../models/Booking';
import Payment from '../../models/Payment';
import ServiceInquiry from '../../models/ServiceInquiry';
import User from '../../models/User';
import { BOOKING_LABELS, isBookingKey } from '../../config/serviceInquiries';
import { deliveryUrl } from '../../services/cloudinary.service';
import { dropFile, moneyOfAll, openBooking, storeFile } from '../../services/booking.service';
import { sendInquiryReplyEmail, customerAppUrl } from '../../services/email.service';
import { moneyOf, rupees } from '../../services/payment.service';
import { generateReceiptPDF } from '../../services/pdf.service';
import { DATE_RE, EMAIL_RE, showDate } from '../../services/request.service';
import { giveBackPromo } from '../../services/promo.service';
import { isExpert, ownOnly } from '../../services/staffScope.service';
import { tellAssignee } from './applications.controller';
import { logActivity } from '../../utils/activityLog';
import { buildReceiptData } from '../../utils/receiptData';
import { sendError, sendSuccess } from '../../utils/response';
import { moveToTrash } from '../../utils/trash';
import { tellCustomer, updateEmail } from './money.controller';

const CHANGED = 'This booking has changed. Please load the page again.';
const clean = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const isId = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v);

const load = (id: string) => Booking.findById(id).select('+discountNote +staffPromo').populate('user', 'name email phone').populate('application', 'referenceId').populate('assignedTo', 'name');

/** Storage paths stay on the server. */
const show = (b: IBooking) => {
  const o = b.toObject() as unknown as IBooking;
  return {
    ...o, offer: o.offer && { ...o.offer, file: undefined, fileName: o.offer.file?.name || '' },
    files: o.files.map((f) => ({ _id: f._id, name: f.name, at: f.at })),
  };
};

/** The first words of a price for a ready tour, so nothing is typed twice. */
function startOf({ tour, people }: IBooking) {
  if (!tour) return null;
  return {
    price: tour.each * people,
    text: [
      [tour.name, tour.option].filter(Boolean).join(', '),
      `${tour.nights} nights, ${tour.nights + 1} days: ${tour.route.map((r) => `${r.city} ${r.nights}N`).join(', ')}`,
      ...tour.hotels.map((h) => `${h.city}: ${[h.hotel, h.room].filter(Boolean).join(', ')}`),
      tour.meals && `Meals: ${tour.meals}`,
      tour.vehicle && `Car: ${tour.vehicle}`,
      tour.includes.length && `Included: ${tour.includes.join(', ')}`,
      tour.excludes.length && `Not included: ${tour.excludes.join(', ')}`,
    ].filter(Boolean).join('\n').slice(0, 2000),
  };
}

export const getBookings = async (req: AdminRequest, res: Response): Promise<void> => {
  const bookings = await Booking.find(ownOnly(req.admin)).select('-details -tour -offer.text').populate('user', 'name phone').populate('application', 'referenceId').populate('assignedTo', 'name')
    .sort({ updatedAt: -1 }).limit(2000);
  const money = await moneyOfAll(bookings);
  sendSuccess(res, bookings.map((b) => ({ ...show(b), due: money.get(String(b._id))!.due })));
};

export const getBooking = async (req: AdminRequest, res: Response): Promise<void> => {
  const booking = await load(req.params.id);
  if (!booking) { sendError(res, 'Booking not found', 404); return; }
  const [money, payments] = await Promise.all([moneyOf(booking), Payment.find({ booking: booking._id }).sort({ createdAt: -1 })]);
  sendSuccess(res, { booking: show(booking), money, payments, start: startOf(booking) });
};

/** Everyone who can work on bookings. */
export const getBookingAssignees = async (_req: AdminRequest, res: Response): Promise<void> => {
  const admins = await Admin.find({ isActive: true, username: { $exists: true, $ne: '' } }).populate('role', 'permissions').select('name isSuperAdmin role');
  sendSuccess(res, admins
    .filter((a) => a.isSuperAdmin || (a.role as unknown as { permissions?: Record<string, string> })?.permissions?.bookings)
    .map((a) => ({ _id: a._id, name: a.name })));
};

const customerFor = async (email: string, name: string, phone: string) =>
  (await User.findOne({ email })) || User.create({ name, email, phone: phone || '-' });

/** The team opens a booking, for example after a phone call. */
export const createBooking = async (req: AdminRequest, res: Response): Promise<void> => {
  const { service } = req.body || {};
  if (!isBookingKey(service)) { sendError(res, 'Choose what to book'); return; }
  const contact = { name: clean(req.body.name, 100), email: clean(req.body.email, 200).toLowerCase(), phone: clean(req.body.phone, 30), location: '' };
  const title = clean(req.body.title, 100);
  const text = clean(req.body.text, 2000);
  const [startDate, endDate] = [clean(req.body.startDate, 10), clean(req.body.endDate, 10)];
  const people = Number(req.body.people);
  if (!contact.name) { sendError(res, 'Write the name of the customer'); return; }
  if (!EMAIL_RE.test(contact.email)) { sendError(res, 'An email address is needed for the customer account'); return; }
  if (!title) { sendError(res, 'Write the place or the route'); return; }
  if ([startDate, endDate].some((d) => d && !DATE_RE.test(d)) || (startDate && endDate && endDate < startDate)) { sendError(res, 'Check the dates'); return; }
  if (!Number.isInteger(people) || people < 1 || people > 60) { sendError(res, 'Enter 1 to 60 people'); return; }

  const user = await customerFor(contact.email, contact.name, contact.phone);
  const dates = [startDate, endDate].filter(Boolean).map(showDate).join(' to ');
  const booking = await openBooking({
    user, service, contact, staff: req.admin!.name,
    request: {
      title, startDate, endDate, people, tour: null,
      summary: [title, dates, `${people} ${people === 1 ? 'person' : 'people'}`].filter(Boolean).join(' · '),
      details: text ? [{ key: 'notes', label: 'What they want', value: text }] : [],
    },
  });
  // An expert sees only their own, so what they open is theirs.
  if (isExpert(req.admin)) await Booking.updateOne({ _id: booking._id }, { $set: { assignedTo: req.admin!._id } });
  logActivity(req, 'create', 'Travel booking', `${booking.referenceId}, ${contact.name}`);
  sendSuccess(res, { _id: booking._id }, 'Booking opened', 201);
};

/** A request from someone without an account becomes a booking on their new one. */
export const bookingFromInquiry = async (req: AdminRequest, res: Response): Promise<void> => {
  const doc = await ServiceInquiry.findById(req.params.id);
  if (!doc) { sendError(res, 'Not found', 404); return; }
  if (!isBookingKey(doc.service)) { sendError(res, 'Only flights, hotels, insurance and tours become a booking'); return; }
  if (doc.convertedTo) { sendError(res, 'This one is converted already', 409); return; }
  const email = doc.email || clean(req.body?.email, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) { sendError(res, 'An email address is needed to create the customer account'); return; }

  const user = await customerFor(email, doc.name, doc.phone);
  const of = (key: string) => doc.details.find((d) => d.key === key)?.value || '';
  // Answers are kept as text; the day is read back from "5 Jan 2027".
  const day = (...keys: string[]) => {
    const t = Date.parse(`${keys.map(of).find(Boolean) || ''} UTC`);
    return Number.isNaN(t) ? '' : new Date(t).toISOString().slice(0, 10);
  };
  const booking = await openBooking({
    user, service: doc.service, contact: { name: doc.name, email, phone: doc.phone, location: doc.location }, staff: req.admin!.name,
    request: {
      details: doc.details.map(({ key, label, value }) => ({ key, label, value })), summary: doc.summary, title: of('tour') || of('to') || of('destination') || BOOKING_LABELS[doc.service],
      startDate: day('departDate', 'checkIn', 'startDate'), endDate: day('returnDate', 'checkOut', 'endDate'),
      people: Number(of('travellers')) || Math.max(1, Number(of('adults')) + Number(of('children')) + Number(of('infants'))), tour: null,
    },
  });
  doc.email = email;
  doc.convertedTo = { user: user._id, booking: booking._id, visaName: `${BOOKING_LABELS[doc.service]}, ${booking.referenceId}`, at: new Date() };
  doc.status = 'converted';
  doc.read = true;
  await doc.save();
  sendInquiryReplyEmail({
    email, name: doc.name, subject: `We are on it: ${booking.referenceId}`, title: 'Your request is open',
    body: 'Sign in with this email address to follow your booking. You see the price there first, and nothing is booked before you say yes.',
    link: customerAppUrl(`/bookings/${booking._id}`), linkLabel: 'Open my booking',
  }).catch((err) => console.error('Booking email failed', err));
  logActivity(req, 'create', 'Travel booking', `${booking.referenceId} from the request of ${doc.name}`);
  sendSuccess(res, doc, 'Booking opened for the customer');
};

/** Sends the price for everyone. Also a new one after a yes, as long as we hold no money for it. */
export const sendOffer = async (req: AdminRequest, res: Response): Promise<void> => {
  const price = Number(req.body?.price);
  const [taxable, gst] = [Number(req.body?.taxable || 0), Number(req.body?.gst || 0)];
  const text = clean(req.body?.text, 2000);
  if (!Number.isInteger(price) || price < 1) { sendError(res, 'Write the price for everyone in whole rupees'); return; }
  if (!text) { sendError(res, 'Write what is in the price'); return; }
  if (!(taxable >= 0 && gst >= 0) || taxable + gst > price) { sendError(res, 'Our fee and the GST cannot be more than the price'); return; }
  const now = await Booking.findById(req.params.id).select('+staffPromo');
  if (!now || now.closed || now.status === 'delivered') { sendError(res, CHANGED, 409); return; }
  if (now.status === 'booking') {
    const money = await moneyOf(now);
    if (money.paid > money.returned || await Payment.exists({ booking: now._id, status: 'awaiting_verification' })) {
      sendError(res, 'The customer has paid for this price already. Return the money first, or open a new booking.', 409); return;
    }
  }

  const keep = req.body?.keepFile === 'true' ? now.offer?.file : null;
  const file = req.file ? await storeFile(now, req.file) : keep || null;
  const booking = await Booking.findOneAndUpdate(
    { _id: now._id, status: now.status, closed: null, 'offer.offerId': now.offer?.offerId ?? null },
    {
      $set: {
        status: 'offer', change: '', acceptedAt: null, paymentAmount: 0, taxable: 0, gstAmount: 0, discount: 0, discountAt: null, staffPromo: '',
        offer: { offerId: randomUUID(), price, taxable, gst, text, file, by: req.admin!.name, at: new Date() },
      },
    },
    { new: true },
  );
  if (!booking) { if (req.file) dropFile(file); sendError(res, CHANGED, 409); return; }
  if (now.staffPromo) await giveBackPromo(now.staffPromo, now._id);
  // A payment the customer had begun was for the old price.
  await Payment.deleteMany({ booking: now._id, status: 'pending' });
  if (now.offer?.file && now.offer.file.publicId !== file?.publicId) dropFile(now.offer.file);

  const message = `Your price for ${booking.title} is ready: ${rupees(price)} for everyone. Open booking ${booking.referenceId} and say yes, or tell us what to change. Nothing is booked before you say yes.`;
  await tellCustomer(booking, 'Your Price Is Ready', message, updateEmail(booking, 'Your price is ready', message));
  logActivity(req, 'update', 'Travel booking', `${booking.referenceId}: price ${rupees(price)} sent`);
  sendSuccess(res, null, 'Price sent to the customer');
};

/** Tickets, vouchers or the policy. The first ones finish the booking. */
export const addFiles = async (req: AdminRequest, res: Response): Promise<void> => {
  const files = (req.files as Express.Multer.File[]) || [];
  if (!files.length) { sendError(res, 'Choose the files to send'); return; }
  const now = await Booking.findById(req.params.id);
  if (!now || now.closed || !['booking', 'delivered'].includes(now.status)) { sendError(res, CHANGED, 409); return; }
  if (now.files.length + files.length > 30) { sendError(res, 'A booking can hold up to 30 files'); return; }
  const { due } = await moneyOf(now);
  if (due > 0 && now.status === 'booking' && String(req.body?.confirm) !== 'true') {
    sendError(res, `${rupees(due)} is not paid yet.`, 409, { warnings: [`${rupees(due)} is not paid yet.`] }); return;
  }

  // Whatever was stored goes away again when one upload fails.
  const done = await Promise.allSettled(files.map((f) => storeFile(now, f)));
  const stored = done.flatMap((d) => (d.status === 'fulfilled' ? [d.value] : []));
  const booking = stored.length === files.length && await Booking.findOneAndUpdate(
    { _id: now._id, closed: null, status: { $in: ['booking', 'delivered'] } },
    { $push: { files: { $each: stored } }, $set: { status: 'delivered', deliveredAt: now.deliveredAt || new Date() } },
    { new: true },
  );
  if (!booking) { stored.forEach(dropFile); sendError(res, stored.length === files.length ? CHANGED : 'The files could not be saved. Please try again.', stored.length === files.length ? 409 : 502); return; }

  const message = `${now.status === 'delivered' ? `New files for ${booking.title}` : `${booking.title} is booked`}. Your files are in booking ${booking.referenceId}: ${stored.map((f) => f.name).join(', ')}.`;
  await tellCustomer(booking, 'Your Booking Is Ready', message, updateEmail(booking, 'Your booking is ready', message));
  logActivity(req, 'update', 'Travel booking', `${booking.referenceId}: ${stored.length} files sent`);
  sendSuccess(res, null, 'Sent to the customer');
};

export const removeFile = async (req: AdminRequest, res: Response): Promise<void> => {
  const before = await Booking.findOneAndUpdate({ _id: req.params.id, 'files._id': req.params.file }, { $pull: { files: { _id: req.params.file } } });
  const file = before?.files.find((f) => String(f._id) === req.params.file);
  if (!file) { sendError(res, 'File not found', 404); return; }
  dropFile(file);
  logActivity(req, 'delete', 'Travel booking', `${before!.referenceId}: removed ${file.name}`);
  sendSuccess(res, null, 'File removed');
};

export const getFile = async (req: AdminRequest, res: Response): Promise<void> => {
  const booking = await Booking.findById(req.params.id);
  const file = req.params.file === 'offer' ? booking?.offer?.file : booking?.files.find((f) => String(f._id) === req.params.file);
  if (!file) { sendError(res, 'File not found', 404); return; }
  sendSuccess(res, { url: deliveryUrl(file.url, file.publicId) });
};

export const assignBooking = async (req: AdminRequest, res: Response): Promise<void> => {
  const who = isId(req.body?.assignee) ? await Admin.findById(req.body.assignee).select('name') : null;
  if (req.body?.assignee && !who) { sendError(res, 'Team member not found', 404); return; }
  const booking = await Booking.findByIdAndUpdate(req.params.id, { $set: { assignedTo: who?._id ?? null } });
  if (!booking) { sendError(res, 'Booking not found', 404); return; }
  if (who) await tellAssignee(who._id, req, { booking: booking._id }, [booking.referenceId]);
  logActivity(req, 'update', 'Travel booking', `${booking.referenceId}: ${who ? `assigned to ${who.name}` : 'unassigned'}`);
  sendSuccess(res, null, who ? `Assigned to ${who.name}` : 'Unassigned');
};

/** Closes a booking that will not happen, or opens it again when no reason is sent. */
export const closeBooking = async (req: AdminRequest, res: Response): Promise<void> => {
  const reopen = req.body?.reopen === true;
  const reason = clean(req.body?.reason, 300);
  if (!reopen && !reason) { sendError(res, 'Write why it is closed. The customer sees it.'); return; }
  const booking = await Booking.findOneAndUpdate(
    { _id: req.params.id, closed: reopen ? { $ne: null } : null },
    { $set: { closed: reopen ? null : { at: new Date(), reason, by: req.admin!.name } } },
    { new: true },
  );
  if (!booking) { sendError(res, CHANGED, 409); return; }
  const message = reopen ? `We opened booking ${booking.referenceId} again.` : `We closed booking ${booking.referenceId}: ${reason}`;
  await tellCustomer(booking, reopen ? 'Booking Opened Again' : 'Booking Closed', message, updateEmail(booking, reopen ? 'Booking opened again' : 'Booking closed', message));
  logActivity(req, 'update', 'Travel booking', `${booking.referenceId}: ${reopen ? 'opened again' : `closed, ${reason}`}`);
  const { paid, returned } = await moneyOf(booking);
  sendSuccess(res, null, reopen ? 'Opened again' : paid > returned ? `Closed. We still hold ${rupees(paid - returned)}.` : 'Closed');
};

export const deleteBooking = async (req: AdminRequest, res: Response): Promise<void> => {
  const booking = await Booking.findById(req.params.id).select('+discountNote');
  if (!booking) { sendError(res, 'Booking not found', 404); return; }
  await moveToTrash('booking', booking);
  logActivity(req, 'delete', 'Travel booking', booking.referenceId);
  sendSuccess(res, null, 'Booking moved to trash');
};

export const downloadBookingReceipt = async (req: AdminRequest, res: Response): Promise<void> => {
  const payment = await Payment.findOne({ booking: req.params.id, status: 'completed', ...(isId(req.query.payment) ? { _id: req.query.payment } : {}) })
    .sort({ paidAt: -1 }).populate('booking').populate('user', 'name email accountType gstNumber');
  if (!payment) { sendError(res, 'No payment found for this booking', 404); return; }
  const data = await buildReceiptData(payment);
  const pdf = await generateReceiptPDF(data);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="receipt-${data.appRef}.pdf"`);
  res.end(pdf);
};
