import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware';
import Chat from '../../models/Chat';
import { MAX_TEXT, cleanText, fileLink, listMessages, say, sayFile, showMessage } from '../../services/chat.service';
import { sendError, sendSuccess } from '../../utils/response';

export const getChat = async (req: AuthRequest, res: Response): Promise<void> => {
  sendSuccess(res, await listMessages(req.user!._id, req.query.after, false));
};

export const getChatNews = async (req: AuthRequest, res: Response): Promise<void> => {
  const chat = await Chat.findOne({ user: req.user!._id }).select('news').lean();
  sendSuccess(res, { news: chat?.news || 0 });
};

export const sendChat = async (req: AuthRequest, res: Response): Promise<void> => {
  const text = cleanText(req.body?.text);
  if (!text) { sendError(res, `Write a message of up to ${MAX_TEXT} characters`); return; }
  sendSuccess(res, showMessage(await say(req.user!._id, 'customer', text, { name: req.user!.name }), false), 'Sent', 201);
};

export const sendChatFile = async (req: AuthRequest, res: Response): Promise<void> => {
  if (!req.file) { sendError(res, 'File is required'); return; }
  sendSuccess(res, showMessage(await sayFile(req.user!._id, 'customer', req.file, req.user!.name), false), 'Sent', 201);
};

export const getChatFile = async (req: AuthRequest, res: Response): Promise<void> => {
  const url = await fileLink(req.user!._id, req.params.id, false);
  if (!url) { sendError(res, 'File not found', 404); return; }
  sendSuccess(res, { url });
};

export const markChatSeen = async (req: AuthRequest, res: Response): Promise<void> => {
  await Chat.updateOne({ user: req.user!._id, news: { $gt: 0 } }, { $set: { news: 0 } });
  sendSuccess(res, { news: 0 });
};
