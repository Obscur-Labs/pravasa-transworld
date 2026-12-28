import Application from '../models/Application';
import Booking from '../models/Booking';
import Chat, { ChatBy, ChatMessage, IChatMessage } from '../models/Chat';
import User from '../models/User';
import { getIO } from '../utils/socket';
import { isWordFile } from '../middleware/upload.middleware';
import { deleteFromCloudinary, deliveryUrl, uploadToCloudinary } from './cloudinary.service';
import { customerAppUrl, sendInquiryReplyEmail } from './email.service';
import { notifyAdmins } from './payment.service';

const PAGE = 300;
export const MAX_TEXT = 2000;

interface SayOptions {
  name?: string;
  application?: unknown;
  booking?: unknown;
  applicationRef?: string;
  file?: { url: string; publicId: string; name: string };
  /** False when a staff message is not a reply, such as a reminder. */
  answers?: boolean;
  /** No alert to the team, because another one goes out for the same thing. */
  quiet?: boolean;
  /** Email the customer even while earlier messages are unread. */
  alwaysEmail?: boolean;
}

/** Open pages fetch again when they hear this. No text goes out, since every staff socket hears it. */
function ping(userId: unknown, toCustomer: boolean) {
  try {
    getIO().to('admin_room').emit('chat_changed', { user: String(userId) });
    if (toCustomer) getIO().to(`user_${userId}`).emit('chat_changed');
  } catch { /* sockets not running (e.g. serverless); open pages poll */ }
}

export async function say(userId: unknown, by: ChatBy, text: string, opts: SayOptions = {}): Promise<IChatMessage> {
  const message = await ChatMessage.create({
    user: userId, by, text, name: opts.name || '', application: opts.application || null, booking: opts.booking || null, applicationRef: opts.applicationRef || '', file: opts.file || null,
  });
  // Notes and automatic steps leave the list of chats as it is: that shows what people wrote.
  if (by === 'note' || by === 'auto') { ping(userId, by === 'auto'); return message; }

  const at = message.createdAt;
  const short = (text || opts.file?.name || '').slice(0, 160);
  const answers = by === 'staff' && opts.answers !== false;
  const before = await Chat.findOneAndUpdate(
    { user: userId },
    {
      $set: { last: { text: short, by, at }, ...(by === 'customer' ? { ask: { text: short, at } } : answers ? { ask: null } : {}) },
      ...(by === 'staff' ? { $inc: { news: 1 } } : {}),
    },
    { upsert: true, new: false, setDefaultsOnInsert: true },
  );
  ping(userId, true);

  // One alert for a run of messages: the next goes out after the team answers, or the customer reads.
  if (by === 'customer' && !before?.ask && !opts.quiet) {
    await notifyAdmins({ title: 'New chat message', message: `${opts.name || 'A customer'}: ${short}`, type: 'chat_message', application: null })
      .catch((err) => console.error('Chat alert failed', err));
  }
  if (by === 'staff' && (opts.alwaysEmail || !before?.news)) emailCustomer(userId, text || `We sent you a file: ${opts.file?.name}`);
  return message;
}

function emailCustomer(userId: unknown, body: string) {
  User.findById(userId).select('name email').then(async (user) => {
    if (user?.email) await sendInquiryReplyEmail({
      email: user.email, name: user.name, body, subject: 'New message from Pravasa Transworld', title: 'You have a new message',
      link: customerAppUrl('/chat'), linkLabel: 'Open the chat',
    });
  }).catch((err) => console.error('Chat email failed', err));
}

/** A step of an application or booking, repeated in the chat. Never stops the action behind it. */
export async function sayStep(userId: unknown, text: string, application: unknown, booking?: unknown): Promise<void> {
  if (!application && !booking) return;
  try {
    const of = booking ? await Booking.findById(booking).select('referenceId').lean() : await Application.findById(application).select('referenceId').lean();
    await say(userId, 'auto', text, { application, booking, applicationRef: of?.referenceId });
  } catch (err) { console.error('Chat step failed', err); }
}

/** Checks, stores and sends a file. The upload is removed again when the message cannot be saved. */
export async function sayFile(userId: unknown, by: ChatBy, upload: Express.Multer.File, name: string): Promise<IChatMessage> {
  const fileName = Buffer.from(upload.originalname, 'latin1').toString('utf8').replace(/[\\/\r\n]/g, ' ').slice(-120) || 'file';
  const folder = `users/${userId}/chat`;
  const ext = fileName.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'docx';
  const stored = isWordFile(upload.mimetype)
    ? await uploadToCloudinary(upload.buffer, folder, 'raw', { private: true, publicId: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.${ext}` })
    : await uploadToCloudinary(upload.buffer, folder, 'auto', { private: true });
  try {
    return await say(userId, by, '', { name, file: { ...stored, name: fileName } });
  } catch (err) {
    await deleteFromCloudinary(stored.publicId, stored.url).catch(() => {});
    throw err;
  }
}

const show = (m: IChatMessage, forStaff: boolean) => ({
  _id: m._id, by: m.by, text: m.text, applicationRef: m.applicationRef, application: m.application, booking: m.booking, fileName: m.file?.name || '', createdAt: m.createdAt,
  ...(forStaff ? { name: m.name } : {}),
});
export const showMessage = show;

/**
 * The newest messages, oldest first. `after` is when the newest one on screen was sent; the last
 * few seconds before it come again, so a message saved out of order is not missed.
 */
export async function listMessages(userId: unknown, after: unknown, forStaff: boolean) {
  const since = after ? new Date(String(after)) : null;
  const rows = await ChatMessage.find({
    user: userId,
    ...(forStaff ? {} : { by: { $ne: 'note' } }),
    ...(since && !Number.isNaN(since.getTime()) ? { createdAt: { $gte: new Date(since.getTime() - 15000) } } : {}),
  }).sort({ createdAt: -1, _id: -1 }).limit(PAGE);
  return rows.reverse().map((m) => show(m, forStaff));
}

/** A one hour link to a file of this customer's chat, or an empty string. */
export async function fileLink(userId: unknown, messageId: string, forStaff: boolean): Promise<string> {
  const m = await ChatMessage.findOne({ _id: messageId, user: userId, ...(forStaff ? {} : { by: { $ne: 'note' } }) }).catch(() => null);
  return m?.file ? deliveryUrl(m.file.url, m.file.publicId) : '';
}

/** Removes a customer's whole chat, once they are deleted for good. */
export async function purgeChat(userId: unknown): Promise<void> {
  const files = await ChatMessage.find({ user: userId, file: { $ne: null } }).select('file').lean();
  await Promise.all(files.map((m) => deleteFromCloudinary(m.file!.publicId, m.file!.url).catch((err) => console.error('Chat file delete failed', err))));
  await Promise.all([ChatMessage.deleteMany({ user: userId }), Chat.deleteOne({ user: userId })]);
}

/** Trimmed text, or an empty string when it is missing or too long. */
export const cleanText = (raw: unknown) => {
  const text = typeof raw === 'string' ? raw.trim() : '';
  return text.length <= MAX_TEXT ? text : '';
};
