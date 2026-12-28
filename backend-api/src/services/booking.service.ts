import Application from '../models/Application';
import Booking, { IBooking } from '../models/Booking';
import Payment from '../models/Payment';
import { BOOKING_LABELS, BookingKey } from '../config/serviceInquiries';
import { isWordFile } from '../middleware/upload.middleware';
import { newBookingReference } from '../utils/references';
import { deleteFromCloudinary, uploadToCloudinary } from './cloudinary.service';
import { say } from './chat.service';
import { Money, moneyFrom, notifyAdmins, notifyUser } from './payment.service';
import type { TravelRequest } from './request.service';

interface NewBooking {
  user: { _id: unknown; name: string };
  service: BookingKey;
  request: TravelRequest;
  contact: IBooking['contact'];
  application?: string;
  /** Set when the team opens it for the customer. */
  staff?: string;
}

const REPLY: Record<BookingKey, string> = {
  flight: 'We got it. We look for the best flights and send you the price here. Please send us the full names as in the passport or ID.',
  hotel: 'We got it. We look for the best hotels and send you the price here.',
  insurance: 'We got it. We compare the policies and send you the price here. Please send us the first page of every passport.',
  tour: 'We got it. We check the rooms and seats for your dates and send you the final price here.',
};

/** Opens a booking, writes it into the chat and tells the team. A second tap gives back the first one. */
export async function openBooking({ user, service, request, contact, application, staff }: NewBooking): Promise<IBooking> {
  const twin = await Booking.findOne({ user: user._id, service, summary: request.summary, closed: null, createdAt: { $gt: new Date(Date.now() - 60000) } });
  if (twin) return twin;

  const visa = application ? await Application.findOne({ _id: application, user: user._id }).select('referenceId assignedTo').catch(() => null) : null;
  const booking = await Booking.create({
    ...request, referenceId: await newBookingReference(service), user: user._id, service, contact,
    application: visa?._id ?? null, assignedTo: visa?.assignedTo ?? null,
  });
  if (!staff) await say(user._id, 'customer', `I would like: ${BOOKING_LABELS[service].toLowerCase()}, ${request.summary}`, { name: user.name, booking: booking._id, applicationRef: booking.referenceId, quiet: true });
  await notifyUser(user._id, { title: 'Request Received', message: REPLY[service], type: 'status_update', booking: booking._id });
  if (!staff) {
    await notifyAdmins({ title: `New ${BOOKING_LABELS[service].toLowerCase()} request`, message: `${contact.name || user.name}: ${request.summary}`, type: 'new_booking', booking: booking._id });
  }
  return booking;
}

/** Stores one private file of a booking. Word files keep their ending. */
export async function storeFile(booking: IBooking, file: Express.Multer.File) {
  const name = Buffer.from(file.originalname, 'latin1').toString('utf8').replace(/[\\/\r\n]/g, ' ').slice(-120) || 'file';
  const folder = `users/${booking.user}/bookings/${booking.referenceId}`;
  const word = isWordFile(file.mimetype);
  const ext = file.mimetype === 'application/msword' ? 'doc' : 'docx';
  const stored = await uploadToCloudinary(file.buffer, folder, word ? 'raw' : 'auto', {
    private: true, ...(word ? { publicId: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.${ext}` } : {}),
  });
  return { url: stored.url, publicId: stored.publicId, name };
}

export const dropFile = (file?: { url: string; publicId: string } | null) => {
  if (file) deleteFromCloudinary(file.publicId, file.url).catch((err) => console.error('Booking file delete failed', err));
};

/** The money of many bookings at once, by their id. */
export async function moneyOfAll(bookings: IBooking[]): Promise<Map<string, Money>> {
  const sums = await Payment.aggregate([
    { $match: { booking: { $in: bookings.map((b) => b._id) }, status: 'completed' } },
    { $group: { _id: '$booking', paid: { $sum: { $max: ['$amount', 0] } }, net: { $sum: '$amount' }, promo: { $sum: '$discountApplied' } } },
  ]);
  const of = new Map(sums.map((s) => [String(s._id), s]));
  return new Map(bookings.map((b) => [String(b._id), moneyFrom(b, of.get(String(b._id)))]));
}
