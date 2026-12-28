import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.middleware';
import Application, { IApplication } from '../../models/Application';
import Document from '../../models/Document';
import VisaFile from '../../models/VisaFile';
import VisaType from '../../models/VisaType';
import Country from '../../models/Country';
import VisaConfigOption from '../../models/VisaConfigOption';
import Payment from '../../models/Payment';
import Notification from '../../models/Notification';
import { loadPaymentConfig, moneyOf, notifyAdmins } from '../../services/payment.service';
import { deliveryUrl, uploadToCloudinary } from '../../services/cloudinary.service';
import { buildCarryChecklist } from '../admin/processing.controller';
import { isWordFile } from '../../middleware/upload.middleware';
import { extractPassport } from '../../services/ocr.service';
import { generateVisaSummaryPDF } from '../../services/pdf.service';
import { buildTravellers } from '../../utils/travellers';
import { resolveParentLink } from './parentLink.controller';
import { familyIdOf, newFamilyId, newReferenceId } from '../../utils/references';
import AgentLedger from '../../models/AgentLedger';
import { agentBalance, agentStatement } from '../../utils/agentLedger';
import { guideOf } from '../../utils/guide';
import { passportsEnding } from '../../services/passports.service';
import { sendSuccess, sendError } from '../../utils/response';
import { computeVisaPricing, computeSubtotal, computeGst, pricingTierOf, GST_RATE } from '../../utils/pricing';

export const getDashboard = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user!._id;
  const [active, pending, approved, rejected, total] = await Promise.all([
    Application.countDocuments({ user: userId, status: { $in: ['visa_processing', 'embassy_review', 'payment_completed'] } }),
    Application.countDocuments({ user: userId, status: { $in: ['submitted', 'documents_under_review', 'payment_pending', 'documents_approved', 'form_approval'] } }),
    Application.countDocuments({ user: userId, status: { $in: ['visa_approved', 'visa_delivered'] } }),
    Application.countDocuments({ user: userId, status: 'visa_rejected' }),
    Application.countDocuments({ user: userId }),
  ]);

  const recent = await Application.find({ user: userId })
    .select('-formResponses')
    .populate('visaType', 'name price processingTime visaSubType')
    .populate('country', 'name flag')
    .sort({ createdAt: -1 })
    .limit(5);

  // The newest message sent about each order, shown as its "Latest update".
  const notes = await Notification.find({ user: userId, application: { $in: recent.map((a) => a._id) }, type: { $ne: 'otp' } })
    .sort({ createdAt: -1 }).select('application title message createdAt').lean();
  const latestUpdate: Record<string, { title: string; message: string; at: Date }> = {};
  for (const n of notes) {
    const key = String(n.application);
    latestUpdate[key] ??= { title: n.title, message: n.message, at: n.createdAt };
  }

  sendSuccess(res, { stats: { active, pending, approved, rejected, total }, recent, latestUpdate });
};

export const getApplications = async (req: AuthRequest, res: Response): Promise<void> => {
  const applications = await Application.find({ user: req.user!._id })
    .populate('visaType', 'name price processingTime')
    .populate('country', 'name flag')
    .sort({ createdAt: -1 });
  sendSuccess(res, applications);
};

export const createApplication = async (req: AuthRequest, res: Response): Promise<void> => {
  const { visaTypeId, formResponses, adults, children, travelDate, travelEndDate, acceptedTerms, travellers, parentLink } = req.body;
  if (!visaTypeId) { sendError(res, 'Visa type is required'); return; }

  const visaType = await VisaType.findById(visaTypeId);
  if (!visaType || !visaType.isActive) { sendError(res, 'Visa type not found', 404); return; }

  // Terms are matched by text, since the client sends back the wording it displayed.
  const accepted: string[] = Array.isArray(acceptedTerms) ? acceptedTerms.map(String) : [];
  const missingTerm = (visaType.terms || []).find((t) => t.required && !accepted.includes(t.text));
  if (missingTerm) { sendError(res, 'Please accept all required terms before submitting'); return; }
  const acceptedSnapshot = (visaType.terms || [])
    .filter((t) => accepted.includes(t.text))
    .map((t) => ({ text: t.text, required: t.required }));

  const referenceId = await newReferenceId();

  const pricingTier = pricingTierOf(req.user);
  const numChildren = Math.max(0, Number(children) || 0);
  // Zero adults is a child-only order, which has to travel on a parent's application.
  const numAdults = Math.max(numChildren > 0 ? 0 : 1, Number(adults ?? 1) || 0);
  let link = null;
  if (numAdults === 0) {
    const resolved = await resolveParentLink(req.user!._id, parentLink, {
      countryId: String(visaType.country), from: String(travelDate || ''), to: String(travelEndDate || ''),
    });
    if ('error' in resolved) { sendError(res, resolved.error); return; }
    link = resolved.link;
  }
  const familyId = link ? await familyIdOf(link.application) : await newFamilyId();

  const breakdown = computeVisaPricing(visaType, pricingTier, req.user!._id);
  const { adultBase, adultVfs, adultFee, childBase, childVfs, childFee } = breakdown;
  const subtotal = computeSubtotal(breakdown, numAdults, numChildren);
  const gstAmount = computeGst(breakdown, numAdults, numChildren);
  const paymentAmount = subtotal + gstAmount;

  const application = await Application.create({
    user: req.user!._id,
    visaType: visaType._id,
    country: visaType.country,
    status: 'submitted',
    formResponses: formResponses || {},
    adults: numAdults,
    children: numChildren,
    travelDate: travelDate || (formResponses?.travelDate ?? ''),
    travelEndDate: String(travelEndDate || ''),
    travellers: buildTravellers(referenceId, numAdults, numChildren, travellers),
    parentLink: link,
    paymentAmount,
    adultBase, adultVfs, adultFee, childBase, childVfs, childFee, gstAmount,
    pricingTier,
    acceptedTerms: acceptedSnapshot,
    referenceId,
    familyId,
  });

  // B2B agents with room on their credit line can bill the order to their account instead of paying now.
  const u = req.user as unknown as { corporateType?: string; creditLimit?: number; agentPaused?: boolean };
  if (req.body.payOnCredit && u.corporateType === 'b2b_agent' && !u.agentPaused && (u.creditLimit || 0) > 0) {
    const owed = await agentBalance(req.user!._id);
    if (owed + paymentAmount <= (u.creditLimit || 0)) {
      const now = new Date();
      await Payment.create({ application: application._id, user: req.user!._id, amount: paymentAmount, method: 'credit', status: 'completed', paidAt: now, verifiedAt: now });
      await AgentLedger.create({
        agent: req.user!._id, date: now, kind: 'invoice', debit: paymentAmount, application: application._id, reference: referenceId,
        description: `${referenceId} · ${visaType.name}${numAdults + numChildren > 1 ? ` x${numAdults + numChildren}` : ''}`,
      });
      application.status = 'payment_completed';
      await application.save();
    }
  }

  const populated = await Application.findById(application._id)
    .populate('visaType', 'name price processingTime')
    .populate('country', 'name flag');

  const AdminNotification = (await import('../../models/AdminNotification')).default;
  const { getIO } = await import('../../utils/socket');
  
  const notif = await AdminNotification.create({
    title: 'New Application Submitted',
    message: `A new application (${application.referenceId}) was submitted for ${visaType.name}${numAdults + numChildren > 1 ? `, family of ${numAdults + numChildren}` : ''}.`,
    type: 'new_application',
    application: application._id,
  });

  try {
    getIO().to('admin_room').emit('admin_notification', notif);
  } catch (err) {
    console.error('Socket emission failed', err);
  }

  sendSuccess(res, populated, 'Application submitted successfully', 201);
};

// Live OCR for the apply flow: reads a single passport image (front or back) and
// returns the extracted fields so the UI can pre-fill an editable review form.
// Does not persist anything.
export const scanPassport = async (req: AuthRequest, res: Response): Promise<void> => {
  if (!req.file) { sendError(res, 'Image file is required'); return; }
  if (!req.file.mimetype.startsWith('image/')) { sendError(res, 'Only image files can be scanned'); return; }
  const side: 'front' | 'back' = req.body.side === 'back' ? 'back' : 'front';
  const rescan = req.body.rescan === 'true';
  try {
    const ocr = await extractPassport(req.file.buffer, side, { rescan });
    sendSuccess(res, { fields: ocr.fields, confidence: ocr.confidence }, 'Passport scanned');
  } catch (err) {
    console.error('Passport scan failed:', err);
    sendError(res, 'Could not read the passport image', 500);
  }
};

export const getApplication = async (req: AuthRequest, res: Response): Promise<void> => {
  const application = await Application.findOne({ _id: req.params.id, user: req.user!._id })
    .populate('visaType')
    .populate('country');
  if (!application) { sendError(res, 'Application not found', 404); return; }

  const [documents, visaFile, payment, payments, paymentConfig, money] = await Promise.all([
    Document.find({ application: application._id }),
    VisaFile.findOne({ application: application._id }),
    // Latest attempt only: enough to show "being verified" or why the last one was rejected.
    Payment.findOne({ application: application._id, amount: { $gt: 0 }, status: { $ne: 'cancelled' } })
      .sort({ createdAt: -1 })
      .select('amount method status utr rejectedUtr proofUrl proofPublicId submittedAt failureReason failedAt paidAt createdAt'),
    Payment.find({ application: application._id, status: 'completed' }).sort({ paidAt: 1 }).select('amount method paidAt'),
    loadPaymentConfig(),
    moneyOf(application),
  ]);
  // The populated visa type carries every price override; keep only this customer's own.
  const app = application.toJSON() as Record<string, any>;
  if (app.visaType && typeof app.visaType === 'object') app.visaType = sanitizeVisaType(app.visaType, req.user);
  const vfsLetterUrl = application.vfsAppointment?.letterUrl
    ? deliveryUrl(application.vfsAppointment.letterUrl, application.vfsAppointment.letterPublicId)
    : '';
  const form = application.filledForm;
  const filledFormUrl = form ? deliveryUrl(form.url, form.publicId) : '';
  sendSuccess(res, {
    application: app, documents, visaFile, payment, payments, money, unpaid: money.due > 0, vfsLetterUrl, filledFormUrl,
    verificationHours: paymentConfig.verificationHours,
  });
};

/** The customer read the filled form: yes lets the team send it, anything else goes back to the team. */
export const answerFilledForm = async (req: AuthRequest, res: Response): Promise<void> => {
  const ok = req.body?.ok === true;
  const correction = String(req.body?.correction ?? '').trim().slice(0, 500);
  if (!ok && !correction) { sendError(res, 'Tell us what to correct'); return; }

  // One conditional write, so an answer never lands on a form the team replaced meanwhile.
  const application = await Application.findOneAndUpdate(
    {
      _id: req.params.id, user: req.user!._id, status: 'form_approval',
      'filledForm.formId': String(req.body?.formId || ''), 'filledForm.approvedAt': null,
    },
    ok
      ? { $set: { 'filledForm.approvedAt': new Date() } }
      : {
        $set: { status: 'documents_approved', 'filledForm.correction': correction },
        $push: { statusHistory: { status: 'documents_approved', at: new Date() } },
      },
    { new: true },
  ).select('referenceId status');
  if (!application) { sendError(res, 'This form was changed or already answered. Please refresh the page.', 409); return; }

  await notifyAdmins({
    title: ok ? 'Form approved by the customer' : 'Form needs a correction',
    message: ok ? `${application.referenceId}: the form is correct. It can go to the embassy.` : `${application.referenceId}: ${correction}`,
    type: 'status_update',
    application: application._id,
  });
  sendSuccess(res, { status: application.status }, ok ? 'Thank you. We send your form now.' : 'Our team corrects it and sends you a new form.');
};

// Stages during which an applicant may still add or swap documents.
const UPLOAD_STAGES = ['submitted', 'payment_pending', 'payment_completed', 'documents_under_review', 'documents_approved'];

// Rejecting a document is an explicit request for a replacement, so that one document
// stays replaceable even once the application has moved past the upload stages. The same
// goes for documents the embassy asked for after biometrics.
async function canReplace(application: IApplication, requirementName: string): Promise<boolean> {
  if (application.additionalDocs?.items.some((i) => i.requirementName === requirementName)) return true;
  const existing = await Document.findOne({ application: application._id, requirementName });
  return existing?.status === 'rejected';
}

// An upload answering an additional-documents request ticks it off and tells the team.
async function markAdditionalUploaded(application: IApplication, requirementName: string): Promise<void> {
  const item = application.additionalDocs?.items.find((i) => i.requirementName === requirementName);
  if (!item || item.status === 'uploaded') return;
  item.status = 'uploaded';
  application.markModified('additionalDocs');
  await application.save();
  const AdminNotification = (await import('../../models/AdminNotification')).default;
  await AdminNotification.create({
    title: 'Additional document uploaded',
    message: `${application.referenceId}: ${requirementName}`,
    type: 'general',
    application: application._id,
  });
}

const KIND_OF: Record<string, string> = {
  'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png',
  'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'doc',
};
const KIND_LABEL: Record<string, string> = { pdf: 'PDF', jpg: 'JPG', png: 'PNG', doc: 'Word' };

/** The admin's type and size rules for one slot; extras named "Name (2)" share the slot's rules. */
async function uploadRuleProblem(visaTypeId: unknown, requirementName: string, file: Express.Multer.File) {
  const visa = await VisaType.findById(visaTypeId).select('documentRequirements').lean();
  const base = requirementName.replace(/ \(\d+\)$/, '');
  const slot = visa?.documentRequirements?.find((d) => d.name === requirementName || d.name === base);
  if (!slot) return '';
  const types = slot.fileTypes || [];
  if (types.length && !types.includes(KIND_OF[file.mimetype])) {
    return `${slot.name} takes ${types.map((t) => KIND_LABEL[t] || t).join(', ')} files only`;
  }
  if (slot.maxSizeMb && file.size > slot.maxSizeMb * 1024 * 1024) return `${slot.name} must be ${slot.maxSizeMb} MB or smaller`;
  return '';
}

export const uploadDocument = async (req: AuthRequest, res: Response): Promise<void> => {
  if (!req.file) { sendError(res, 'File is required'); return; }
  const { requirementName } = req.body;
  if (!requirementName) { sendError(res, 'requirementName is required'); return; }

  const application = await Application.findOne({ _id: req.params.id, user: req.user!._id });
  if (!application) { sendError(res, 'Application not found', 404); return; }

  if (!UPLOAD_STAGES.includes(application.status) && !(await canReplace(application, requirementName))) {
    sendError(res, 'Cannot upload documents at this stage'); return;
  }

  const ruleProblem = await uploadRuleProblem(application.visaType, String(requirementName), req.file);
  if (ruleProblem) { sendError(res, ruleProblem); return; }

  const userId = String(req.user!._id);
  // Word files are stored raw with their extension, so downloads and attachments open correctly.
  const ext = req.file.originalname.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'docx';
  const { url, publicId } = isWordFile(req.file.mimetype)
    ? await uploadToCloudinary(req.file.buffer, `users/${userId}/documents`, 'raw', {
      private: true, publicId: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.${ext}`,
    })
    : await uploadToCloudinary(req.file.buffer, `users/${userId}/documents`, 'auto', { private: true });

  // Auto-extract passport details from the image. The doc kind comes from the
  // requirement's docType when sent; otherwise we fall back to the name.
  const docType: string = req.body.docType || '';
  const lowerName = requirementName.toLowerCase();
  const isPassport = docType.startsWith('passport') || lowerName.includes('passport');
  let extractedData: Record<string, string> = {};
  // Reviewed/edited values from the apply flow take precedence over a fresh OCR pass.
  if (req.body.extractedData) {
    try {
      const parsed = JSON.parse(req.body.extractedData);
      if (parsed && typeof parsed === 'object') extractedData = parsed;
    } catch { /* ignore malformed payload */ }
  }
  if (Object.keys(extractedData).length === 0 && isPassport && req.file.mimetype.startsWith('image/')) {
    const side: 'front' | 'back' =
      docType === 'passport_back' || /\bback\b/.test(lowerName) ? 'back' : 'front';
    try {
      const ocr = await extractPassport(req.file.buffer, side);
      extractedData = ocr.fields;
    } catch (err) {
      console.error('Passport OCR failed:', err);
    }
  }

  const triggeredBy = String(req.body.triggeredBy || '').slice(0, 200);

  // Mongoose Map rejects keys containing ".", strip dots from all keys before DB write.
  const safeData = Object.fromEntries(
    Object.entries(extractedData).map(([k, v]) => [k.replace(/\./g, ''), v])
  );

  const existing = await Document.findOne({ application: application._id, requirementName });
  let doc;
  if (existing) {
    existing.url = url;
    existing.publicId = publicId;
    existing.status = 'pending';
    existing.rejectionReason = '';
    existing.reviewedAt = null;
    if (docType) existing.docType = docType;
    existing.extractedData = safeData as any;
    existing.triggeredBy = triggeredBy;
    doc = await existing.save();
  } else {
    doc = await Document.create({ application: application._id, requirementName, url, publicId, docType, extractedData: safeData, triggeredBy });
  }
  await markAdditionalUploaded(application, requirementName);

  sendSuccess(res, doc, 'Document uploaded');
};

/**
 * Reports back a shipment of original documents the admin asked for. Every field is
 * accepted on its own, an applicant who only has a consignment number, or only a
 * contact number to reach them on, can still tell us what they know.
 */
export const submitCourierDetails = async (req: AuthRequest, res: Response): Promise<void> => {
  const { trackingNumber, phone, expectedDate } = req.body || {};

  const application = await Application.findOne({ _id: req.params.id, user: req.user!._id });
  if (!application) { sendError(res, 'Application not found', 404); return; }
  if (!application.courier?.requested) { sendError(res, 'No courier request on this application'); return; }

  const tracking = String(trackingNumber || '').trim();
  const contact = String(phone || '').trim();
  const eta = String(expectedDate || '').trim();
  if (!tracking && !contact && !eta) { sendError(res, 'Enter a consignment number, a contact number or an expected date'); return; }

  application.courier.trackingNumber = tracking;
  application.courier.phone = contact;
  application.courier.expectedDate = eta;
  application.courier.submittedAt = new Date();
  await application.save();

  const AdminNotification = (await import('../../models/AdminNotification')).default;
  const notif = await AdminNotification.create({
    title: 'Documents Couriered',
    message: `${req.user!.name} couriered the documents for application ${application.referenceId}${tracking ? `, consignment ${tracking}` : ''}${eta ? `, expected around ${eta}` : ''}.`,
    type: 'courier_shipped',
    application: application._id,
  });

  try {
    const { getIO } = await import('../../utils/socket');
    getIO().to('admin_room').emit('admin_notification', notif);
  } catch (err) {
    console.error('Socket emission failed', err);
  }

  sendSuccess(res, application, 'Courier details saved');
};

// Per-adult public price incl. GST on the service fee, the figure every listing shows.
const adultDisplayPrice = (v: Parameters<typeof computeVisaPricing>[0]) => {
  const b = computeVisaPricing(v, 'individual');
  return b.adultBase + b.adultVfs + b.adultFee + Math.round(b.adultFee * GST_RATE);
};

/**
 * Website countries with a listing summary: the cheapest adult price ("from"), that
 * visa's processing time, how many visa types are live and which kinds (e-visa, sticker).
 */
export const getPublicCountries = async (_req: AuthRequest, res: Response): Promise<void> => {
  const countries = await Country.find({ isActive: true, showOnWebsite: true }).select('-guide').sort({ name: 1 }).lean();
  const visas = await VisaType.find({ country: { $in: countries.map((c) => c._id) }, isActive: true })
    .select('country name price adultPrice adultVfsFee adultServiceFee processingTime visaSubType')
    .lean();

  sendSuccess(res, countries.map((c) => {
    const own = visas.filter((v) => String(v.country) === String(c._id));
    const arrival = own.find((v) => /arrival/i.test(v.visaSubType || '') || /arrival card/i.test(v.name));
    const cheapest = own
      .map((v) => ({ v, price: adultDisplayPrice(v as any) }))
      .filter((x) => x.price > 0)
      .sort((a, b) => a.price - b.price)[0];
    return {
      ...c,
      visaTypeCount: own.length,
      fromPrice: cheapest?.price ?? null,
      processingTime: cheapest?.v.processingTime || own[0]?.processingTime || '',
      visaSubTypes: [...new Set(own.map((v) => v.visaSubType).filter(Boolean))],
      arrivalCard: arrival ? { visaId: arrival._id, name: arrival.name, price: adultDisplayPrice(arrival as any) || null } : null,
    };
  }));
};

// All active countries, for logged-in users applying for a visa.
// showOnWebsite is irrelevant here; a country can be active for applications without being public.
export const getActiveCountries = async (_req: AuthRequest, res: Response): Promise<void> => {
  const countries = await Country.find({ isActive: true }).sort({ name: 1 });
  sendSuccess(res, countries);
};

const OVERRIDE_PRICE_FIELDS = [
  'corporateAdultServiceFee', 'corporateChildServiceFee', 'b2bAdultServiceFee', 'b2bChildServiceFee', 'agentServiceFees',
  // Retired overrides, dropped so stale values on older documents never leak.
  'b2bAdultPrice', 'b2bChildPrice', 'b2bAdultVfsFee', 'b2bChildVfsFee',
  'corporateAdultPrice', 'corporateChildPrice', 'corporateAdultVfsFee', 'corporateChildVfsFee', 'corporatePrice',
];

/**
 * Each account sees only its own prices. Individuals and visitors get no overrides;
 * corporate accounts and B2B agents get their service fee written into the corporate
 * fields, so the site prices them correctly without the B2B tier being exposed.
 */
function sanitizeVisaType(visaType: Record<string, unknown>, user: AuthRequest['user']) {
  const v = visaType as Record<string, any>;
  const sanitized: Record<string, any> = { ...v };
  for (const field of OVERRIDE_PRICE_FIELDS) delete sanitized[field];
  delete sanitized.description;
  sanitized.downloads = (v.downloads || []).map((d: any) => ({ _id: d._id, name: d.name, url: d.url, fileName: d.fileName, size: d.size }));
  const tier = pricingTierOf(user);
  if (tier === 'individual') return sanitized;

  const { adultFee, childFee } = computeVisaPricing(v as any, tier, user?._id);
  sanitized.corporateAdultServiceFee = adultFee;
  sanitized.corporateChildServiceFee = childFee;
  return sanitized;
}

export const getPublicCountryBySlug = async (req: AuthRequest, res: Response): Promise<void> => {
  const country = await Country.findOne({ slug: req.params.slug, isActive: true, showOnWebsite: true }).lean();
  if (!country) { sendError(res, 'Country not found', 404); return; }
  const visaTypes = await VisaType.find({ country: country._id, isActive: true }).sort({ order: 1, name: 1 }).lean();
  sendSuccess(res, {
    country, visaTypes: visaTypes.map((vt) => sanitizeVisaType(vt, req.user)),
    guide: { ...guideOf(country, visaTypes), ...country.guide },
  });
};

export const getPublicVisaTypes = async (req: AuthRequest, res: Response): Promise<void> => {
  // Deactivating a country hides all of its visa types, regardless of each visa's own
  // isActive flag. This is enforced on read (non-destructive) so re-activating the country
  // restores exactly the per-visa states it had before.
  const activeCountryIds = await Country.find({ isActive: true }).distinct('_id');
  const filter: Record<string, unknown> = { isActive: true, country: { $in: activeCountryIds } };
  if (req.query.country) {
    const requested = String(req.query.country);
    filter.country = activeCountryIds.map(String).includes(requested) ? requested : { $in: [] as unknown[] };
  }
  // Same admin-arranged sequence the dashboard shows, see VisaType.order. `order` is
  // scoped per country, so group by country first for the (unfiltered) all-countries case.
  const visaTypes = await VisaType.find(filter).populate('country', 'name flag').sort({ country: 1, order: 1, name: 1 }).lean();
  sendSuccess(res, visaTypes.map((vt) => sanitizeVisaType(vt, req.user)));
};

// Public "Download PDF" button on the visa details view. Pricing is deliberately
// left out, the PDF is an information sheet, not a quote.
export const downloadVisaSummaryPdf = async (req: AuthRequest, res: Response): Promise<void> => {
  const visaType = await VisaType.findOne({ _id: req.params.id, isActive: true }).populate('country', 'name');
  if (!visaType) { sendError(res, 'Visa type not found', 404); return; }

  const configOptions = await VisaConfigOption.find({ isActive: true }).select('category value label');
  const labelFor = (category: string, value: string | undefined) =>
    value ? configOptions.find((o) => o.category === category && o.value === value)?.label || value : undefined;

  const country = visaType.country as any;

  try {
    const pdfBuffer = await generateVisaSummaryPDF({
      visaName: visaType.name,
      countryName: country?.name || 'N/A',
      additionalNotes: visaType.additionalNotes,
      processingTime: visaType.processingTime,
      validity: visaType.validity,
      stayDuration: visaType.stayDuration,
      visaSubTypeLabel: labelFor('visaSubType', visaType.visaSubType),
      visaCategoryLabel: labelFor('visaCategory', visaType.visaCategory),
      entryLabels: (visaType.entry || []).map((e) => labelFor('entryType', e) || e),
      // Fields and documents are one authored sequence, the sheet lists them in that
      // same order so it matches what the applicant will actually see on the form.
      documents: [
        ...(visaType.formFields || []).flatMap((f) => [
          {
            kind: 'field' as const, order: f.order ?? 0,
            name: f.label || f.fieldName, description: f.placeholder || '', required: f.required, applicantType: f.applicantType,
          },
          ...(f.subFields || []).map((sub) => ({
            kind: 'field' as const, order: f.order ?? 0,
            name: `${sub.label} (if ${f.label}: ${sub.showWhen.length ? sub.showWhen.join(' / ') : 'answered'})`,
            description: sub.placeholder || '', required: sub.required, applicantType: f.applicantType,
          })),
        ]),
        ...(visaType.documentRequirements || []).map((d) => ({
          kind: 'document' as const, order: d.order ?? 0,
          name: d.name, description: d.description, required: d.required, applicantType: d.applicantType,
        })),
      ].sort((a, b) => a.order - b.order || (a.kind === b.kind ? 0 : a.kind === 'field' ? -1 : 1)),
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="visa-details-${visaType.name.replace(/\s+/g, '-')}.pdf"`);
    res.end(pdfBuffer);
  } catch (err) {
    sendError(res, 'Failed to generate PDF', 500);
  }
};

import DocumentVault from '../../models/DocumentVault';

export const addDocumentFromVault = async (req: AuthRequest, res: Response): Promise<void> => {
  const { vaultDocId, requirementName } = req.body;
  if (!vaultDocId || !requirementName) { sendError(res, 'vaultDocId and requirementName are required'); return; }

  const application = await Application.findOne({ _id: req.params.id, user: req.user!._id });
  if (!application) { sendError(res, 'Application not found', 404); return; }
  if (!UPLOAD_STAGES.includes(application.status) && !(await canReplace(application, requirementName))) {
    sendError(res, 'Cannot add documents at this stage'); return;
  }

  const vaultDoc = await DocumentVault.findOne({ _id: vaultDocId, user: req.user!._id });
  if (!vaultDoc) { sendError(res, 'Vault document not found', 404); return; }

  const triggeredBy = String(req.body.triggeredBy || '').slice(0, 200);
  const existing = await Document.findOne({ application: application._id, requirementName });
  let doc;
  if (existing) {
    existing.url = vaultDoc.url;
    existing.publicId = vaultDoc.publicId;
    existing.status = 'pending';
    existing.rejectionReason = '';
    existing.reviewedAt = null;
    existing.triggeredBy = triggeredBy;
    doc = await existing.save();
  } else {
    doc = await Document.create({ application: application._id, requirementName, url: vaultDoc.url, publicId: vaultDoc.publicId, triggeredBy });
  }
  await markAdditionalUploaded(application, requirementName);
  sendSuccess(res, doc, 'Document linked from vault');
};

/** The documents-to-carry checklist for the customer's VFS appointment. */
export const downloadCarryChecklist = async (req: AuthRequest, res: Response): Promise<void> => {
  const app = await Application.findOne({ _id: req.params.id, user: req.user!._id })
    .populate('country', 'name').populate('visaType', 'name');
  if (!app) { sendError(res, 'Application not found', 404); return; }
  const pdf = await buildCarryChecklist(app);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="checklist-${app.referenceId}.pdf"`);
  res.end(pdf);
};

/** The customer's own passports that end soon. */
export const getEndingPassports = async (req: AuthRequest, res: Response): Promise<void> => {
  const rows = await passportsEnding(req.user!._id);
  sendSuccess(res, rows.map(({ id, name, expires, state, trip }) => ({ id, name, expires, state, trip })));
};

/** A B2B agent's own credit position and statement; other customers get isAgent false. */
export const getAgentAccount = async (req: AuthRequest, res: Response): Promise<void> => {
  const u = req.user as unknown as { corporateType?: string; creditLimit?: number; agentPaused?: boolean; agentCode?: string; paymentTermsDays?: number };
  if (u.corporateType !== 'b2b_agent') { sendSuccess(res, { isAgent: false }); return; }
  const to = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to)) ? new Date(`${req.query.to}T23:59:59+05:30`) : new Date();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from)) ? new Date(`${req.query.from}T00:00:00+05:30`) : new Date(to.getTime() - 30 * 86400000);
  const statement = await agentStatement(req.user!._id, from, to);
  const owed = await agentBalance(req.user!._id);
  const limit = u.creditLimit || 0;
  sendSuccess(res, {
    isAgent: true, agentCode: u.agentCode || '', creditLimit: limit, owed, available: Math.max(0, limit - owed),
    paused: !!u.agentPaused, paymentTermsDays: u.paymentTermsDays ?? 15, from, to, ...statement,
  });
};
