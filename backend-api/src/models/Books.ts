import mongoose, { Document, Schema, Types } from 'mongoose';
import type { EntryType, GroupId } from '../config/books';

/** A company with its own ledgers and entries. */
export interface IBooksCompany extends Document<Types.ObjectId> {
  name: string;
  gstin: string;
  address: string;
  /** Letters before every entry number. */
  prefix: string;
  /** GST code of its state. */
  state: string;
  rates: { service: number; tour: number; tcs: number };
  /** Nothing on or before this day can change (YYYY-MM-DD, or empty). */
  lockedTill: string;
  /** The one company that gets the customer payments of the portal. */
  main: boolean;
  /** Open to the accounts role, not only to admins. */
  team: boolean;
}

const CompanySchema = new Schema<IBooksCompany>({
  name: { type: String, required: true },
  gstin: { type: String, default: '' },
  address: { type: String, default: '' },
  prefix: { type: String, required: true },
  state: { type: String, default: '24' },
  rates: { service: { type: Number, default: 18 }, tour: { type: Number, default: 5 }, tcs: { type: Number, default: 2 } },
  lockedTill: { type: String, default: '' },
  main: { type: Boolean, default: false },
  team: { type: Boolean, default: false },
}, { timestamps: true });
CompanySchema.index({ main: 1 }, { unique: true, partialFilterExpression: { main: true } });

export interface IBooksLedger extends Document<Types.ObjectId> {
  company: Types.ObjectId;
  /** Set on the ledgers every company starts with. */
  key?: string;
  /** The customer account it belongs to. */
  user?: Types.ObjectId;
  name: string;
  nameKey: string;
  group: GroupId;
  gstin: string;
  state: string;
  /** Balance on the first day, in paise; debit is plus. */
  opening: number;
}

const LedgerSchema = new Schema<IBooksLedger>({
  company: { type: Schema.Types.ObjectId, ref: 'BooksCompany', required: true },
  key: String,
  user: { type: Schema.Types.ObjectId, ref: 'User' },
  name: { type: String, required: true },
  nameKey: { type: String, required: true },
  group: { type: String, required: true },
  gstin: { type: String, default: '' },
  state: { type: String, default: '' },
  opening: { type: Number, default: 0 },
}, { timestamps: true });
LedgerSchema.index({ company: 1, nameKey: 1 }, { unique: true });
LedgerSchema.index({ company: 1, key: 1 }, { unique: true, partialFilterExpression: { key: { $exists: true } } });
LedgerSchema.index({ company: 1, user: 1 }, { unique: true, partialFilterExpression: { user: { $exists: true } } });

export interface EntryItem {
  kind: string; text: string; amount: number; rate: number; claim: boolean;
  /** Number of the application or booking it is for. */
  file: string;
  igst: number; cgst: number; sgst: number; tax: number;
}

/** One entry of the accounts. It is never edited or deleted, only cancelled with a reason. */
export interface IBooksEntry extends Document<Types.ObjectId> {
  company: Types.ObjectId;
  type: EntryType;
  no: string;
  /** YYYY-MM-DD */
  date: string;
  ref: string;
  refDate: string;
  note: string;
  party: { ledger: Types.ObjectId; name: string; gstin: string } | null;
  /** Place of supply, GST code. */
  state: string;
  inter: boolean;
  items: EntryItem[];
  base: number; igst: number; cgst: number; sgst: number; tax: number;
  discount: number; commission: number; tds: number; tcs: number; round: number;
  total: number;
  lines: { ledger: Types.ObjectId; amount: number }[];
  paper: { url: string; publicId: string; name: string } | null;
  cancelled: { at: Date; by: string; reason: string } | null;
  /** Where it came from by itself: "payment:id", "agent:id" or "undo:id". */
  source?: string;
  /** One key for each opened form, so a double click saves one entry. */
  form?: string;
  /** Supplier and number of a bill, so a bill is entered once. */
  once?: string;
  by: string;
  createdAt: Date;
}

const money = { type: Number, default: 0 };
const EntrySchema = new Schema<IBooksEntry>({
  company: { type: Schema.Types.ObjectId, ref: 'BooksCompany', required: true },
  type: { type: String, required: true },
  no: { type: String, required: true },
  date: { type: String, required: true },
  ref: { type: String, default: '' },
  refDate: { type: String, default: '' },
  note: { type: String, default: '' },
  party: { type: new Schema({ ledger: Schema.Types.ObjectId, name: String, gstin: String }, { _id: false }), default: null },
  state: { type: String, default: '' },
  inter: { type: Boolean, default: false },
  items: [new Schema({
    kind: String, text: String, amount: Number, rate: Number, claim: Boolean, file: { type: String, default: '' }, igst: Number, cgst: Number, sgst: Number, tax: Number,
  }, { _id: false })],
  base: money, igst: money, cgst: money, sgst: money, tax: money, discount: money, commission: money, tds: money, tcs: money, round: money,
  total: { type: Number, required: true },
  lines: [new Schema({ ledger: { type: Schema.Types.ObjectId, required: true }, amount: { type: Number, required: true } }, { _id: false })],
  paper: { type: new Schema({ url: String, publicId: String, name: String }, { _id: false }), default: null },
  cancelled: { type: new Schema({ at: Date, by: String, reason: String }, { _id: false }), default: null },
  source: String,
  form: String,
  once: String,
  by: { type: String, default: '' },
}, { timestamps: true });
EntrySchema.pre('validate', function check() {
  const sum = this.lines.reduce((all, x) => all + x.amount, 0);
  if (this.lines.length < 2 || sum !== 0 || this.lines.some((x) => !Number.isSafeInteger(x.amount))) throw new Error('This entry does not add up to zero');
});
EntrySchema.index({ company: 1, date: -1 });
EntrySchema.index({ company: 1, no: 1 }, { unique: true });
EntrySchema.index({ company: 1, 'items.file': 1 });
EntrySchema.index({ company: 1, 'lines.ledger': 1, date: 1 });
const unique = (key: string) => EntrySchema.index({ company: 1, [key]: 1 }, { unique: true, partialFilterExpression: { [key]: { $exists: true } } });
['form', 'once', 'source'].forEach(unique);

const CounterSchema = new Schema<{ _id: string; value: number }>({ _id: String, value: { type: Number, default: 0 } });

export const BooksCompany = mongoose.model<IBooksCompany>('BooksCompany', CompanySchema);
export const BooksLedger = mongoose.model<IBooksLedger>('BooksLedger', LedgerSchema);
export const BooksEntry = mongoose.model<IBooksEntry>('BooksEntry', EntrySchema);
export const BooksCounter = mongoose.model('BooksCounter', CounterSchema);
