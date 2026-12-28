import mongoose, { Document, Schema } from 'mongoose';

/** customer and staff write; auto is a step the system reports; note is for the team only. */
export const CHAT_BY = ['customer', 'staff', 'auto', 'note'] as const;
export type ChatBy = (typeof CHAT_BY)[number];

export interface IChatMessage extends Document {
  user: mongoose.Types.ObjectId;
  by: ChatBy;
  name: string;
  text: string;
  application: mongoose.Types.ObjectId | null;
  booking: mongoose.Types.ObjectId | null;
  /** The number of the application or booking. */
  applicationRef: string;
  file: { url: string; publicId: string; name: string } | null;
  createdAt: Date;
}

const ChatMessageSchema = new Schema<IChatMessage>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    by: { type: String, enum: CHAT_BY, required: true },
    name: { type: String, default: '' },
    text: { type: String, default: '' },
    application: { type: Schema.Types.ObjectId, ref: 'Application', default: null },
    booking: { type: Schema.Types.ObjectId, ref: 'Booking', default: null },
    applicationRef: { type: String, default: '' },
    file: {
      type: new Schema({ url: { type: String, required: true }, publicId: { type: String, required: true }, name: { type: String, default: '' } }, { _id: false }),
      default: null,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
ChatMessageSchema.index({ user: 1, createdAt: -1 });

export const ChatMessage = mongoose.model<IChatMessage>('ChatMessage', ChatMessageSchema);

interface Short { text: string; by: ChatBy; at: Date }

/** One chat per customer: the newest message, what waits for an answer, and what they have not seen. */
export interface IChat extends Document {
  user: mongoose.Types.ObjectId;
  last: Short | null;
  ask: { text: string; at: Date } | null;
  news: number;
}

const ChatSchema = new Schema<IChat>({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  last: { type: new Schema({ text: String, by: String, at: Date }, { _id: false }), default: null },
  ask: { type: new Schema({ text: String, at: Date }, { _id: false }), default: null },
  news: { type: Number, default: 0 },
});
ChatSchema.index({ 'last.at': -1 });

export default mongoose.model<IChat>('Chat', ChatSchema);
