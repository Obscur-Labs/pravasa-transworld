import { Response } from 'express';
import { AdminRequest, hasAccess } from '../../middleware/adminAuth.middleware';
import Payment from '../../models/Payment';
import Booking from '../../models/Booking';
import Chat from '../../models/Chat';
import ContactLead from '../../models/ContactLead';
import ServiceInquiry from '../../models/ServiceInquiry';
import { chatScope, ownOnly } from '../../services/staffScope.service';
import { sendSuccess } from '../../utils/response';

/** Sidebar counts, only for the modules this member can see. */
export const getBadges = async (req: AdminRequest, res: Response): Promise<void> => {
  const counts: { payments?: number; inquiries?: number; chat?: number; bookings?: number } = {};
  await Promise.all([
    hasAccess(req.admin, 'chat', 'view') && chatScope(req.admin).then((scope) => Chat.countDocuments({ ...scope, ask: { $ne: null } })).then((n) => { counts.chat = n; }),
    hasAccess(req.admin, 'bookings', 'view') && Booking.countDocuments({ ...ownOnly(req.admin), status: { $in: ['asked', 'booking'] }, closed: null }).then((n) => { counts.bookings = n; }),
    hasAccess(req.admin, 'payments', 'view') && Payment.countDocuments({ status: 'awaiting_verification' }).then((n) => { counts.payments = n; }),
    hasAccess(req.admin, 'inquiries', 'view') && Promise.all([
      ContactLead.countDocuments({ read: false }),
      ServiceInquiry.countDocuments({ read: false }),
    ]).then(([a, b]) => { counts.inquiries = a + b; }),
  ]);
  sendSuccess(res, counts);
};
