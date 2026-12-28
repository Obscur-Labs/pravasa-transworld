import { Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { AdminRequest } from '../../middleware/adminAuth.middleware';
import Application from '../../models/Application';
import Chat, { IChat } from '../../models/Chat';
import User, { IUser } from '../../models/User';
import { MAX_TEXT, cleanText, fileLink, listMessages, say, sayFile, showMessage } from '../../services/chat.service';
import { chatScope, maySeeCustomer, ownOnly } from '../../services/staffScope.service';
import { logActivity } from '../../utils/activityLog';
import { sendError, sendSuccess } from '../../utils/response';

const LIST_MAX = 300;
type Trip = { _id: unknown; user: unknown; referenceId: string; status: string; country: { name: string } | null };

const tripsOf = (users: unknown[], admin: AdminRequest['admin']) => Application.find({ user: { $in: users }, ...ownOnly(admin) })
  .select('user referenceId status country').populate('country', 'name').sort({ createdAt: -1 }).lean<Trip[]>();

const card = (user: Pick<IUser, '_id' | 'name' | 'email' | 'phone'>, chat: Partial<IChat> | null, trips: Trip[]) => ({
  _id: user._id, name: user.name, email: user.email, phone: user.phone, last: chat?.last || null, ask: chat?.ask || null,
  trips: trips.filter((t) => String(t.user) === String(user._id)).map((t) => ({ _id: t._id, referenceId: t.referenceId, status: t.status, country: t.country?.name || '' })),
});

async function findUser(req: AdminRequest, res: Response) {
  const user = isValidObjectId(req.params.userId) ? await User.findById(req.params.userId).select('name email phone') : null;
  if (user && await maySeeCustomer(req.admin, user._id)) return user;
  sendError(res, 'Customer not found', 404);
  return null;
}

export const getChats = async (req: AdminRequest, res: Response): Promise<void> => {
  const scope = await chatScope(req.admin);
  // Unanswered chats always make the list, however old they are.
  const [recent, waiting] = await Promise.all([
    Chat.find({ ...scope, last: { $ne: null } }).sort({ 'last.at': -1 }).limit(LIST_MAX).lean(),
    Chat.find({ ...scope, ask: { $ne: null } }).sort({ 'ask.at': -1 }).limit(LIST_MAX).lean(),
  ]);
  const chats = [...new Map([...recent, ...waiting].map((c) => [String(c.user), c])).values()]
    .sort((a, b) => +new Date(b.last?.at || 0) - +new Date(a.last?.at || 0));
  const ids = chats.map((c) => c.user);
  const [users, trips] = await Promise.all([User.find({ _id: { $in: ids } }).select('name email phone').lean(), tripsOf(ids, req.admin)]);
  const byId = new Map(users.map((u) => [String(u._id), u]));
  // A deleted customer's chat waits in the background until they are restored.
  sendSuccess(res, chats.flatMap((c) => {
    const user = byId.get(String(c.user));
    return user ? [card(user as unknown as IUser, c as unknown as IChat, trips)] : [];
  }));
};

export const getChat = async (req: AdminRequest, res: Response): Promise<void> => {
  const user = await findUser(req, res);
  if (!user) return;
  const [chat, trips, messages] = await Promise.all([
    Chat.findOne({ user: user._id }).lean(), tripsOf([user._id], req.admin), listMessages(user._id, req.query.after, true),
  ]);
  sendSuccess(res, { customer: card(user, chat as unknown as IChat, trips), messages });
};

export const sendChat = async (req: AdminRequest, res: Response): Promise<void> => {
  const text = cleanText(req.body?.text);
  if (!text) { sendError(res, `Write a message of up to ${MAX_TEXT} characters`); return; }
  const user = await findUser(req, res);
  if (!user) return;
  const message = await say(user._id, req.body?.note === true ? 'note' : 'staff', text, { name: req.admin!.name });
  sendSuccess(res, showMessage(message, true), 'Sent', 201);
};

export const sendChatFile = async (req: AdminRequest, res: Response): Promise<void> => {
  if (!req.file) { sendError(res, 'File is required'); return; }
  const user = await findUser(req, res);
  if (!user) return;
  const message = await sayFile(user._id, 'staff', req.file, req.admin!.name);
  logActivity(req, 'create', 'Chat file', `${user.name}: ${message.file?.name}`);
  sendSuccess(res, showMessage(message, true), 'Sent', 201);
};

export const getChatFile = async (req: AdminRequest, res: Response): Promise<void> => {
  const url = isValidObjectId(req.params.userId) && await maySeeCustomer(req.admin, req.params.userId) ? await fileLink(req.params.userId, req.params.id, true) : '';
  if (!url) { sendError(res, 'File not found', 404); return; }
  sendSuccess(res, { url });
};

/** Clears the waiting mark, but only for the message that was on the screen. */
export const markAnswered = async (req: AdminRequest, res: Response): Promise<void> => {
  const at = new Date(String(req.body?.at));
  if (!isValidObjectId(req.params.userId) || Number.isNaN(at.getTime()) || !(await maySeeCustomer(req.admin, req.params.userId))) { sendError(res, 'Chat not found', 404); return; }
  await Chat.updateOne({ user: req.params.userId, 'ask.at': at }, { $set: { ask: null } });
  sendSuccess(res, null, 'Marked as answered');
};
