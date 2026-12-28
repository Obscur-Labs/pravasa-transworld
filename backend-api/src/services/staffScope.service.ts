import { NextFunction, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { AdminRequest } from '../middleware/adminAuth.middleware';
import { IAdmin, roleKey } from '../models/Admin';
import Application from '../models/Application';
import Booking from '../models/Booking';
import ContactLead from '../models/ContactLead';
import ServiceInquiry from '../models/ServiceInquiry';
import { sendError } from '../utils/response';

/** A visa expert works only on what was given to them. Everyone else sees all of it. */
export const isExpert = (admin?: IAdmin) => !!admin && roleKey(admin) === 'expert';
export const ownOnly = (admin?: IAdmin): Record<string, unknown> => (isExpert(admin) ? { assignedTo: admin!._id } : {});

const usersOf = async (filter: Record<string, unknown>) =>
  [...await Application.distinct('user', filter), ...await Booking.distinct('user', filter)];

/** The customers whose chat this person sees: an expert their own, sales those with no application or booking yet. */
export async function chatScope(admin?: IAdmin): Promise<Record<string, unknown>> {
  if (isExpert(admin)) return { user: { $in: await usersOf(ownOnly(admin)) } };
  if (admin && roleKey(admin) === 'sales') return { user: { $nin: await usersOf({}) } };
  return {};
}

export async function maySeeCustomer(admin: IAdmin | undefined, user: unknown): Promise<boolean> {
  if (isExpert(admin)) return !!(await Application.exists({ user, ...ownOnly(admin) }) || await Booking.exists({ user, ...ownOnly(admin) }));
  if (admin && roleKey(admin) === 'sales') return !(await Application.exists({ user }) || await Booking.exists({ user }));
  return true;
}

/** Stops an expert at an application or booking of somebody else, whatever they ask of it. */
export const ownWork = (kind: 'applications' | 'bookings') => async (req: AdminRequest, res: Response, next: NextFunction): Promise<void> => {
  if (!isExpert(req.admin) || !isValidObjectId(req.params.id)) { next(); return; }
  const mine = { _id: req.params.id, ...ownOnly(req.admin) };
  if (await (kind === 'bookings' ? Booking.exists(mine) : Application.exists(mine))) { next(); return; }
  sendError(res, 'This was not given to you. Ask an admin to assign it.', 404);
};

export const notForExpert = (req: AdminRequest, res: Response, next: NextFunction): void => {
  if (isExpert(req.admin)) sendError(res, 'Only an admin gives work to people', 403);
  else next();
};

/** Pages of the office. The fixed roles do not open them; admins and roles made before do. */
export const officeOnly = (req: AdminRequest, res: Response, next: NextFunction): void => {
  if (req.admin && roleKey(req.admin)) sendError(res, 'Only an admin can open this', 403);
  else next();
};

const OPEN = ['new', 'open', 'awaiting_customer'];
/** When someone leaves or gets another role, their open work goes back to unassigned. */
export async function releaseWork(admin: unknown): Promise<number> {
  const free = { $set: { assignedTo: null } };
  const done = await Promise.all([
    Application.updateMany({ assignedTo: admin, status: { $nin: ['visa_delivered', 'visa_rejected'] } }, free),
    Booking.updateMany({ assignedTo: admin, closed: null, status: { $ne: 'delivered' } }, free),
    ContactLead.updateMany({ assignedTo: admin, status: { $in: OPEN } }, free),
    ServiceInquiry.updateMany({ assignedTo: admin, status: { $in: OPEN } }, free),
  ]);
  return done.reduce((sum, r) => sum + r.modifiedCount, 0);
}
