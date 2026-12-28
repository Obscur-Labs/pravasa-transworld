import { Response } from 'express';
import { AdminRequest, hasAccess } from '../../middleware/adminAuth.middleware';
import AdminNotification, { AdminNotificationType } from '../../models/AdminNotification';
import type { ModuleKey } from '../../config/permissions';
import { isExpert, ownOnly } from '../../services/staffScope.service';
import { roleKey } from '../../models/Admin';
import Application from '../../models/Application';
import Booking from '../../models/Booking';
import { sendSuccess, sendError } from '../../utils/response';
import Admin from '../../models/Admin';

const PAGE_SIZE = 50;

// Which module a notification belongs to; members only see the ones they can act on.
// The admin portal applies the same map to live socket pushes.
const MODULE_OF: Record<AdminNotificationType, ModuleKey | null> = {
  new_application: 'applications',
  status_update: 'applications',
  courier_shipped: 'applications',
  new_lead: 'inquiries',
  new_booking: 'bookings',
  booking_answer: 'bookings',
  payment_received: 'payments',
  payment_submitted: 'payments',
  payment_reminder: 'payments',
  payment_failed: 'payments',
  chat_message: 'chat',
  mention: null,
  general: null,
};

// Categories a member can mute in their notification preferences. Mentions can't be muted.
export const MUTABLE_CATEGORIES: Record<string, AdminNotificationType[]> = {
  applications: ['new_application', 'status_update', 'courier_shipped'],
  payments: ['payment_received', 'payment_submitted', 'payment_reminder', 'payment_failed'],
  inquiries: ['new_lead'],
  bookings: ['new_booking', 'booking_answer'],
  chat: ['chat_message'],
  general: ['general'],
};

/**
 * Notifications this member sees: the modules they can open, minus muted categories,
 * and of the @mentions only their own. An expert sees only their own applications and bookings.
 */
async function visibleTo(req: AdminRequest): Promise<Record<string, unknown>> {
  const muted = new Set((req.admin!.mutedNotifications || []).flatMap((c) => MUTABLE_CATEGORIES[c] || []));
  const types = (Object.keys(MODULE_OF) as AdminNotificationType[])
    .filter((t) => req.admin!.isSuperAdmin || MODULE_OF[t] === null || hasAccess(req.admin, MODULE_OF[t]!, 'view'))
    .filter((t) => !muted.has(t))
    // Sales see new chats in Chat; the text of the others is not for them.
    .filter((t) => t !== 'chat_message' || roleKey(req.admin!) !== 'sales');
  const visible = { type: { $in: types }, $or: [{ recipient: null }, { recipient: req.admin!._id }] };
  if (!isExpert(req.admin)) return visible;
  const own = ownOnly(req.admin);
  const [applications, bookings] = await Promise.all([Application.distinct('_id', own), Booking.distinct('_id', own)]);
  return { ...visible, $and: [{ $or: [{ recipient: req.admin!._id }, { application: { $in: applications } }, { booking: { $in: bookings } }] }] };
}

// `before` is the createdAt of the oldest notification already loaded.
// ?tab=unread|mentions|payments narrows the list; the unread count is always the full one.
const TAB_FILTERS: Record<string, Record<string, unknown>> = {
  unread: { read: false },
  mentions: { type: 'mention' },
  payments: { type: { $in: MUTABLE_CATEGORIES.payments } },
};

export const getNotifications = async (req: AdminRequest, res: Response): Promise<void> => {
  const before = req.query.before ? new Date(String(req.query.before)) : null;
  const scope = await visibleTo(req);
  const tab = TAB_FILTERS[String(req.query.tab)] || {};
  const filter = {
    $and: [scope, tab, before && !Number.isNaN(before.getTime()) ? { createdAt: { $lt: before } } : {}],
  };
  const [notifications, unreadCount] = await Promise.all([
    AdminNotification.find(filter).sort({ createdAt: -1 }).limit(PAGE_SIZE + 1).populate('application', 'referenceId').populate('booking', 'referenceId').lean(),
    AdminNotification.countDocuments({ ...scope, read: false }),
  ]);
  // The application stays an id for links; its number rides along for grouping headers.
  const shaped = notifications.slice(0, PAGE_SIZE).map((n) => {
    const app = n.application as unknown as { _id: unknown; referenceId?: string } | null;
    const booking = n.booking as unknown as { _id: unknown; referenceId?: string } | null;
    return { ...n, application: app?._id ?? null, booking: booking?._id ?? null, applicationRef: (booking || app)?.referenceId ?? '' };
  });
  sendSuccess(res, {
    notifications: shaped,
    hasMore: notifications.length > PAGE_SIZE,
    unreadCount,
  });
};

export const markAsRead = async (req: AdminRequest, res: Response): Promise<void> => {
  const notification = await AdminNotification.findOneAndUpdate(
    { _id: req.params.id, ...await visibleTo(req) },
    { read: true },
    { new: true }
  );
  if (!notification) {
    sendError(res, 'Notification not found', 404);
    return;
  }
  sendSuccess(res, notification, 'Notification marked as read');
};

export const markAllAsRead = async (req: AdminRequest, res: Response): Promise<void> => {
  await AdminNotification.updateMany({ ...await visibleTo(req), read: false }, { read: true });
  sendSuccess(res, null, 'All notifications marked as read');
};

export const deleteNotification = async (req: AdminRequest, res: Response): Promise<void> => {
  const notification = await AdminNotification.findOneAndDelete({ _id: req.params.id, ...await visibleTo(req) });
  if (!notification) { sendError(res, 'Notification not found', 404); return; }
  sendSuccess(res, null, 'Notification deleted');
};

export const deleteAllNotifications = async (req: AdminRequest, res: Response): Promise<void> => {
  await AdminNotification.deleteMany(await visibleTo(req));
  sendSuccess(res, null, 'All notifications deleted');
};

export const getNotificationPreferences = async (req: AdminRequest, res: Response): Promise<void> => {
  sendSuccess(res, { categories: Object.keys(MUTABLE_CATEGORIES), muted: req.admin!.mutedNotifications || [] });
};

export const updateNotificationPreferences = async (req: AdminRequest, res: Response): Promise<void> => {
  const muted = (Array.isArray(req.body?.muted) ? req.body.muted : []).filter((c: unknown) => typeof c === 'string' && c in MUTABLE_CATEGORIES);
  await Admin.updateOne({ _id: req.admin!._id }, { $set: { mutedNotifications: muted } });
  sendSuccess(res, { muted }, 'Preferences saved');
};
