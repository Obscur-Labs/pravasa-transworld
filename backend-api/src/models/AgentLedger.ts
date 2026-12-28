import mongoose, { Document, Schema } from 'mongoose';

/** One line of a B2B agent's account: invoices raise what they owe, payments and commission lower it. */
export interface IAgentLedger extends Document {
  agent: mongoose.Types.ObjectId;
  date: Date;
  /** payout: commission we paid to the agent. */
  kind: 'invoice' | 'payment' | 'commission' | 'adjustment' | 'payout';
  description: string;
  debit: number;
  credit: number;
  application: mongoose.Types.ObjectId | null;
  reference: string;
  /** For commission lines, the month it covers ("2026-10"), so a month is posted once. */
  period: string;
  by: string;
  /** Written into the accounts. */
  booked?: boolean;
}

const AgentLedgerSchema = new Schema<IAgentLedger>(
  {
    agent: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    date: { type: Date, required: true },
    kind: { type: String, enum: ['invoice', 'payment', 'commission', 'adjustment', 'payout'], required: true },
    description: { type: String, default: '' },
    debit: { type: Number, default: 0, min: 0 },
    credit: { type: Number, default: 0, min: 0 },
    application: { type: Schema.Types.ObjectId, ref: 'Application', default: null },
    reference: { type: String, default: '' },
    period: { type: String, default: '' },
    by: { type: String, default: '' },
    booked: Boolean,
  },
  { timestamps: true }
);

AgentLedgerSchema.index({ agent: 1, date: 1 });
// The commission of a customer's application is credited once.
AgentLedgerSchema.index({ application: 1 }, { unique: true, partialFilterExpression: { kind: 'commission', application: { $type: 'objectId' } } });

export default mongoose.model<IAgentLedger>('AgentLedger', AgentLedgerSchema);
