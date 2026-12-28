import mongoose, { Document, Schema } from 'mongoose';
import { BOOKING_KEYS, BookingKey } from '../config/serviceInquiries';
import type { InquiryDetail } from './ServiceInquiry';

/** asked: we look for it. offer: the customer decides. booking: they said yes. delivered: tickets are sent. */
export const BOOKING_STAGES = ['asked', 'offer', 'booking', 'delivered'] as const;
export type BookingStage = (typeof BOOKING_STAGES)[number];

export interface StoredFile { url: string; publicId: string; name: string }

export interface BookingOffer {
  offerId: string;
  /** One price for everyone. */
  price: number;
  /** The parts of the price that carry GST, for the books. Zero until staff fill them in. */
  taxable: number;
  gst: number;
  text: string;
  file: StoredFile | null;
  by: string;
  at: Date;
}

/** The ready tour as it was when the customer asked for it. */
export interface BookedTour {
  tour: mongoose.Types.ObjectId;
  name: string;
  nights: number;
  route: { city: string; nights: number }[];
  option: string;
  hotels: { city: string; hotel: string; room: string }[];
  meals: string;
  vehicle: string;
  includes: string[];
  excludes: string[];
  /** The price for one person they saw. Zero when the tour had none for their group or dates. */
  each: number;
}

/** A flight, hotel, insurance or tour. The money fields have the names they have on an application. */
export interface IBooking extends Document {
  referenceId: string;
  user: mongoose.Types.ObjectId;
  service: BookingKey;
  /** The visa this belongs to, if any. */
  application: mongoose.Types.ObjectId | null;
  status: BookingStage;
  closed: { at: Date; reason: string; by: string } | null;
  title: string;
  summary: string;
  details: InquiryDetail[];
  startDate: string;
  endDate: string;
  people: number;
  contact: { name: string; phone: string; email: string; location: string };
  tour: BookedTour | null;
  offer: BookingOffer | null;
  /** What the customer wants changed in the last price. */
  change: string;
  acceptedAt: Date | null;
  files: (StoredFile & { _id: mongoose.Types.ObjectId; at: Date })[];
  deliveredAt: Date | null;
  assignedTo: mongoose.Types.ObjectId | null;
  paymentAmount: number;
  taxable: number;
  gstAmount: number;
  discount: number;
  discountNote: string;
  discountAt: Date | null;
  /** Promo code staff used for the discount. */
  staffPromo?: string;
  moneyVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

const file = { url: { type: String, required: true }, publicId: { type: String, required: true }, name: { type: String, default: '' } };

const BookingSchema = new Schema<IBooking>(
  {
    referenceId: { type: String, required: true, unique: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    service: { type: String, enum: BOOKING_KEYS, required: true },
    application: { type: Schema.Types.ObjectId, ref: 'Application', default: null, index: true },
    status: { type: String, enum: BOOKING_STAGES, default: 'asked' },
    closed: { type: new Schema({ at: Date, reason: String, by: String }, { _id: false }), default: null },
    title: { type: String, default: '' },
    summary: { type: String, default: '' },
    details: [{ _id: false, key: String, label: String, value: String }],
    startDate: { type: String, default: '' },
    endDate: { type: String, default: '' },
    people: { type: Number, default: 1 },
    contact: { name: { type: String, default: '' }, phone: { type: String, default: '' }, email: { type: String, default: '' }, location: { type: String, default: '' } },
    tour: { type: Schema.Types.Mixed, default: null },
    offer: {
      type: new Schema({
        offerId: String, price: Number, taxable: { type: Number, default: 0 }, gst: { type: Number, default: 0 }, text: String,
        file: { type: new Schema(file, { _id: false }), default: null }, by: String, at: Date,
      }, { _id: false }),
      default: null,
    },
    change: { type: String, default: '' },
    acceptedAt: { type: Date, default: null },
    files: { type: [new Schema({ ...file, at: { type: Date, default: Date.now } })], default: [] },
    deliveredAt: { type: Date, default: null },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
    paymentAmount: { type: Number, default: 0 },
    taxable: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    discountNote: { type: String, default: '', select: false },
    discountAt: { type: Date, default: null },
    staffPromo: { type: String, select: false },
    moneyVersion: { type: Number, default: 0 },
  },
  { timestamps: true }
);
BookingSchema.index({ status: 1, updatedAt: -1 });

export default mongoose.model<IBooking>('Booking', BookingSchema);
