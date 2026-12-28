import mongoose, { Document, Schema } from 'mongoose';
import { deliveryUrl } from '../services/cloudinary.service';

// 'online' is kept only so records from the retired card gateway still load.
export type PaymentMethod = 'upi' | 'bank_transfer' | 'cash' | 'manual_override' | 'online' | 'credit' | 'card' | 'cheque';
// pending: payment details shown, customer has not confirmed paying yet.
// awaiting_verification: customer submitted a UTR; an admin must match it to the bank statement.
// cancelled: a completed entry that was wrong. It stays in the books but no longer counts.
// failed: an admin rejected the submission (failureReason says why); the customer can pay again.
export type PaymentStatus = 'pending' | 'awaiting_verification' | 'completed' | 'failed' | 'refunded' | 'cancelled';

export interface IPayment extends Document {
  /** What it pays for: an application, or a booking (flight, hotel, insurance, tour). Always one of the two. */
  application?: mongoose.Types.ObjectId;
  booking?: mongoose.Types.ObjectId;
  user: mongoose.Types.ObjectId;
  /** Money returned to the customer is a completed payment with a minus amount, so sums stay right. */
  amount: number;
  currency: string;
  method: PaymentMethod;
  status: PaymentStatus;
  transactionId: string;
  gateway: string;
  // Transaction reference the customer entered (UPI RRN, or NEFT/RTGS/IMPS UTR). Unique
  // across payments, so one bank credit can't be claimed twice. Moved to rejectedUtr on rejection.
  utr?: string;
  rejectedUtr: string;
  // The confirmations the customer ticked, verbatim, as shown at the time.
  acceptedTerms: string[];
  // Optional screenshot of the payment, a private Cloudinary asset under
  // users/{userId}/payments/{applicationRef}. Supporting evidence only: admins verify
  // against the bank statement.
  proofUrl: string;
  proofPublicId: string;
  submittedAt: Date | null;
  // The deadline promised to the customer at submission (submittedAt + verification hours).
  verifyBy: Date | null;
  // Reminder offsets (minutes before verifyBy) already sent to admins, so none repeats.
  remindersSent: number[];
  verifiedAt: Date | null;
  verifiedBy: mongoose.Types.ObjectId | null;
  verifiedByName: string;
  promoCode?: mongoose.Types.ObjectId;
  discountApplied?: number;
  markedByAdmin: boolean;
  adminNote: string;
  receiptUrl: string;
  paidAt: Date | null;
  failureReason: string;
  failedAt: Date | null;
  cancelledByName: string;
  /** What actually reached the bank, entered while verifying. Differs from amount on a mismatch. */
  receivedAmount: number | null;
  bankCreditDate: string;
  mismatchNote: string;
  /** Written into the accounts, and taken back out after a cancellation. */
  booked?: boolean;
  unbooked?: boolean;
  createdAt: Date;
}

const PaymentSchema = new Schema<IPayment>(
  {
    application: { type: Schema.Types.ObjectId, ref: 'Application', required(this: { booking?: unknown }) { return !this.booking; } },
    booking: { type: Schema.Types.ObjectId, ref: 'Booking' },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    method: { type: String, enum: ['upi', 'bank_transfer', 'cash', 'manual_override', 'online', 'credit', 'card', 'cheque'], default: 'upi' },
    status: { type: String, enum: ['pending', 'awaiting_verification', 'completed', 'failed', 'refunded', 'cancelled'], default: 'pending' },
    transactionId: { type: String, default: '' },
    gateway: { type: String, default: '' },
    utr: { type: String },
    rejectedUtr: { type: String, default: '' },
    acceptedTerms: { type: [String], default: [] },
    proofUrl: { type: String, default: '' },
    proofPublicId: { type: String, default: '' },
    submittedAt: { type: Date, default: null },
    verifyBy: { type: Date, default: null },
    remindersSent: { type: [Number], default: [] },
    verifiedAt: { type: Date, default: null },
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
    verifiedByName: { type: String, default: '' },
    promoCode: { type: Schema.Types.ObjectId, ref: 'PromoCode' },
    discountApplied: { type: Number, default: 0 },
    markedByAdmin: { type: Boolean, default: false },
    adminNote: { type: String, default: '' },
    receiptUrl: { type: String, default: '' },
    paidAt: { type: Date, default: null },
    failureReason: { type: String, default: '' },
    failedAt: { type: Date, default: null },
    cancelledByName: { type: String, default: '' },
    receivedAmount: { type: Number, default: null },
    bankCreditDate: { type: String, default: '' },
    mismatchNote: { type: String, default: '' },
    booked: Boolean,
    unbooked: Boolean,
  },
  {
    timestamps: true,
    // The stored screenshot URL never leaves the server; responses get a 1-hour link.
    toJSON: {
      transform: (_doc: unknown, ret: Record<string, any>) => {
        if (ret.proofUrl) ret.proofUrl = deliveryUrl(ret.proofUrl, ret.proofPublicId);
        delete ret.proofPublicId;
        return ret;
      },
    },
  }
);

PaymentSchema.index({ utr: 1 }, { unique: true, partialFilterExpression: { utr: { $exists: true } } });
PaymentSchema.index({ application: 1, createdAt: -1 });
PaymentSchema.index({ booking: 1, createdAt: -1 });
PaymentSchema.index({ status: 1, submittedAt: 1 });
PaymentSchema.index({ user: 1, status: 1 });

export default mongoose.model<IPayment>('Payment', PaymentSchema);
