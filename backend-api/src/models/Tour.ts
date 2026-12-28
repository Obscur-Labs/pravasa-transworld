import mongoose, { Document, Schema } from 'mongoose';

export const TOUR_TYPES = ['domestic', 'international'] as const;
export const MEALS = ['', 'No meals', 'Breakfast', 'Breakfast and dinner', 'All meals'];

export interface TourOption {
  name: string;
  /** For one person, in the smallest group. */
  price: number;
  /** For one person, in every group of `sizes`. Empty when there is one price. */
  rates: number[];
  bed: number;
  child: number;
  small: number;
  hotels: { city: string; hotel: string; room: string }[];
}
export interface DateSpan { from: string; to: string }

/** What the supplier asks and our profit. Never leaves the staff portal, and only for people who may edit tours. */
export interface TourCost {
  supplier: string;
  code: string;
  profit: number;
  notes: string;
  options: { per: number[]; bed: number; child: number; small: number; meals: number }[];
}

/** A ready tour with its plan and prices. The team still confirms the price for the dates before booking. */
export interface ITour extends Document {
  slug: string;
  name: string;
  type: (typeof TOUR_TYPES)[number];
  country: mongoose.Types.ObjectId | null;
  /** The state or area of a tour in India. */
  region: string;
  route: { city: string; nights: number }[];
  nights: number;
  options: TourOption[];
  sizes: { people: number; car: string }[];
  valid: (DateSpan & { closed: DateSpan[] }) | null;
  price: number;
  people: number;
  meals: string;
  vehicle: string;
  includes: string[];
  excludes: string[];
  highlights: string[];
  notes: string[];
  plan: { title: string; text: string; places: { name: string; text: string }[] }[];
  photo: string;
  photoId: string;
  live: boolean;
  cost: TourCost | null;
  createdAt: Date;
}

const span = { from: String, to: String };
const TourSchema = new Schema<ITour>(
  {
    slug: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    type: { type: String, enum: TOUR_TYPES, required: true },
    country: { type: Schema.Types.ObjectId, ref: 'Country', default: null },
    region: { type: String, default: '' },
    route: [{ _id: false, city: String, nights: Number }],
    nights: { type: Number, required: true },
    options: [{
      _id: false, name: String, price: Number, rates: [Number], bed: { type: Number, default: 0 }, child: { type: Number, default: 0 }, small: { type: Number, default: 0 },
      hotels: [{ _id: false, city: String, hotel: String, room: String }],
    }],
    sizes: [{ _id: false, people: Number, car: String }],
    valid: { type: new Schema({ ...span, closed: [{ _id: false, ...span }] }, { _id: false }), default: null },
    price: { type: Number, required: true },
    people: { type: Number, default: 0 },
    meals: { type: String, default: '' },
    vehicle: { type: String, default: '' },
    includes: [String],
    excludes: [String],
    highlights: [String],
    notes: [String],
    plan: [{ _id: false, title: String, text: String, places: [{ _id: false, name: String, text: String }] }],
    photo: { type: String, default: '' },
    photoId: { type: String, default: '' },
    live: { type: Boolean, default: false, index: true },
    cost: {
      type: new Schema({
        supplier: String, code: String, profit: Number, notes: String,
        options: [{ _id: false, per: [Number], bed: Number, child: Number, small: Number, meals: Number }],
      }, { _id: false }),
      default: null,
      select: false,
    },
  },
  { timestamps: true }
);

export default mongoose.model<ITour>('Tour', TourSchema);

/** Payment and cancellation, written once and shown on every tour. One document. */
export interface ITourRules extends Document { live: boolean; payment: string; change: string; cancel: string; other: string }
export const RULE_KEYS = ['payment', 'change', 'cancel', 'other'] as const;
const text = { type: String, default: '' };
export const TourRules = mongoose.model<ITourRules>('TourRules', new Schema<ITourRules>({
  live: { type: Boolean, default: false }, payment: text, change: text, cancel: text, other: text,
}));
