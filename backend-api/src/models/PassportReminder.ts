import mongoose, { Schema } from 'mongoose';

/** When a customer was last told that a passport ends soon. The key is a hash, names stay encrypted. */
export interface IPassportReminder { key: string; at: Date }

const PassportReminderSchema = new Schema<IPassportReminder>({
  key: { type: String, required: true, unique: true },
  at: { type: Date, required: true },
});

export default mongoose.model<IPassportReminder>('PassportReminder', PassportReminderSchema);
