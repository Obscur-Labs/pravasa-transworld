import { Response } from 'express';
import { AdminRequest } from '../../middleware/adminAuth.middleware';
import User from '../../models/User';
import { say } from '../../services/chat.service';
import { claimReminder, passportsEnding } from '../../services/passports.service';
import { isExpert, maySeeCustomer } from '../../services/staffScope.service';
import Application from '../../models/Application';
import { logActivity } from '../../utils/activityLog';
import { istDay } from '../../utils/ist';
import { sendError, sendSuccess } from '../../utils/response';

export const getPassports = async (req: AdminRequest, res: Response): Promise<void> => {
  // An expert sees the travellers of the applications given to them.
  const mine = isExpert(req.admin) ? new Set((await Application.distinct('user', { assignedTo: req.admin!._id })).map(String)) : null;
  const rows = (await passportsEnding()).filter((r) => !mine || mine.has(r.user));
  const users = await User.find({ _id: { $in: rows.map((r) => r.user) } }).select('name phone').lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  sendSuccess(res, rows.flatMap(({ user, ...row }) => {
    const u = byId.get(user);
    return u ? [{ ...row, customer: { _id: u._id, name: u.name, phone: u.phone } }] : [];
  }));
};

const showDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Tells the customer in the chat and by email, at most once a week for each passport. */
export const remindPassport = async (req: AdminRequest, res: Response): Promise<void> => {
  const user = await maySeeCustomer(req.admin, req.params.userId) ? await User.findById(req.params.userId).select('name').catch(() => null) : null;
  const row = user && (await passportsEnding(user._id)).find((r) => r.id === req.params.id);
  if (!row) { sendError(res, 'Passport not found', 404); return; }
  const claim = await claimReminder(row.id);
  if (!claim) { sendError(res, 'The customer got this message a few days ago', 409); return; }
  try {
    const verb = row.expires < istDay() ? 'ended' : 'ends';
    const why = row.state === 'short' && row.trip
      ? `For your trip to ${row.trip.country} it must be valid until ${showDay(row.trip.needed)} or later, so please get a new one before we apply.`
      : 'Many countries want 6 months left on a passport, so please get a new one before your next trip.';
    await say(user!._id, 'staff', `The passport of ${row.name} ${verb} on ${showDay(row.expires)}. ${why} When you have it, add a photo of it under Papers, or send it to us here.`,
      { name: req.admin!.name, answers: false, alwaysEmail: true });
  } catch (err) {
    await claim.undo();
    throw err;
  }
  logActivity(req, 'update', 'Passport reminder', user!.name);
  sendSuccess(res, { remindedAt: claim.at }, 'Reminder sent');
};
