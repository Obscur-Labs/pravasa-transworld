import { Request, Response } from 'express';
import ServiceInquiry from '../../models/ServiceInquiry';
import AdminNotification from '../../models/AdminNotification';
import { SERVICE_KEYS, SERVICE_SPECS, ServiceKey } from '../../config/serviceInquiries';
import { EMAIL_RE, readRequest } from '../../services/request.service';
import { getIO } from '../../utils/socket';
import { sendSuccess, sendError } from '../../utils/response';

export const submitServiceInquiry = async (req: Request, res: Response): Promise<void> => {
  const service = req.params.service as ServiceKey;
  if (!SERVICE_KEYS.includes(service)) { sendError(res, 'Unknown service', 404); return; }
  const spec = SERVICE_SPECS[service];
  const body = (req.body || {}) as Record<string, unknown>;

  const name = String(body.name ?? '').trim().slice(0, 100);
  const email = String(body.email ?? '').trim().toLowerCase().slice(0, 200);
  const phone = String(body.phone ?? '').trim().slice(0, 30);
  const location = String(body.location ?? '').trim().slice(0, 100);
  if (!name) { sendError(res, 'Your name is required'); return; }
  if (email && !EMAIL_RE.test(email)) { sendError(res, 'That email address does not look right'); return; }
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) { sendError(res, 'Enter a valid WhatsApp number'); return; }
  if (!location) { sendError(res, 'Your city or pincode is required'); return; }
  if (body.consent !== true && body.consent !== 'true') { sendError(res, 'Please accept the terms to send your request'); return; }

  const request = await readRequest(service, body);
  if ('error' in request) { sendError(res, request.error); return; }

  const inquiry = await ServiceInquiry.create({
    service, name, email, phone, location, details: request.details, summary: request.summary,
  });

  const notif = await AdminNotification.create({
    title: `New ${spec.label} Inquiry`,
    message: `${name}: ${inquiry.summary}`,
    type: 'new_lead',
  });
  try { getIO().to('admin_room').emit('admin_notification', notif); } catch { /* sockets not running */ }

  sendSuccess(res, { _id: inquiry._id }, 'Request received', 201);
};
