import { Response } from 'express';
import { AdminRequest, hasAccess } from '../../middleware/adminAuth.middleware';
import Country from '../../models/Country';
import Tour, { RULE_KEYS, TourRules } from '../../models/Tour';
import { deleteFromCloudinary, uploadToCloudinary } from '../../services/cloudinary.service';
import { logActivity } from '../../utils/activityLog';
import { sendError, sendSuccess } from '../../utils/response';
import { TourError, readTourForm } from '../../utils/tourForm';
import { moveToTrash } from '../../utils/trash';

/** What the supplier asks is only for people who may edit tours. */
const withCost = (req: AdminRequest) => (hasAccess(req.admin, 'tours', 'manage') ? '+cost' : '');
const find = (req: AdminRequest, id: unknown) => Tour.findById(id).select(withCost(req)).populate('country', 'name flag images isActive');

export const getTours = async (req: AdminRequest, res: Response): Promise<void> => {
  const [tours, countries] = await Promise.all([
    Tour.find().select(withCost(req)).populate('country', 'name flag images isActive').sort({ createdAt: -1 }),
    Country.find().select('name isActive').sort({ name: 1 }).lean(),
  ]);
  sendSuccess(res, { tours, countries });
};

const slugOf = (name: string) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'tour';

/** The checked form, or null after the error was sent. */
async function read(req: AdminRequest, res: Response) {
  try {
    const form = readTourForm(req.body || {});
    const id = String(req.body.country || '');
    const country = form.type === 'international' && /^[a-f0-9]{24}$/i.test(id) ? await Country.findById(id).select('_id') : null;
    if (form.type === 'international' && !country) throw new TourError('Choose a country');
    return { ...form, country: country?._id ?? null };
  } catch (err) {
    if (!(err instanceof TourError)) throw err;
    sendError(res, err.message);
    return null;
  }
}

export const createTour = async (req: AdminRequest, res: Response): Promise<void> => {
  const form = await read(req, res);
  if (!form) return;
  const base = slugOf(form.name!);
  let slug = base;
  for (let n = 2; await Tour.exists({ slug }); n++) slug = `${base}-${n}`;
  const tour = await Tour.create({ ...form, slug });
  logActivity(req, 'create', 'Tour', tour.name);
  sendSuccess(res, await find(req, tour._id), 'Tour saved. It is hidden until you show it.', 201);
};

export const updateTour = async (req: AdminRequest, res: Response): Promise<void> => {
  const form = await read(req, res);
  if (!form) return;
  const tour = await Tour.findByIdAndUpdate(req.params.id, { $set: form });
  if (!tour) { sendError(res, 'Tour not found', 404); return; }
  logActivity(req, 'update', 'Tour', form.name!);
  sendSuccess(res, await find(req, tour._id), 'Tour saved');
};

export const showTour = async (req: AdminRequest, res: Response): Promise<void> => {
  const live = req.body?.live === true;
  const tour = await Tour.findByIdAndUpdate(req.params.id, { $set: { live } });
  if (!tour) { sendError(res, 'Tour not found', 404); return; }
  logActivity(req, 'update', 'Tour', `${tour.name}: ${live ? 'shown' : 'hidden'}`);
  sendSuccess(res, await find(req, tour._id), live ? 'Customers see it now' : 'Hidden');
};

export const uploadTourPhoto = async (req: AdminRequest, res: Response): Promise<void> => {
  if (!req.file || !req.file.mimetype.startsWith('image/')) { sendError(res, 'Choose a JPG or PNG photo'); return; }
  if (!(await Tour.exists({ _id: req.params.id }))) { sendError(res, 'Tour not found', 404); return; }
  const { url, publicId } = await uploadToCloudinary(req.file.buffer, 'tours', 'image');
  const before = await Tour.findByIdAndUpdate(req.params.id, { $set: { photo: url, photoId: publicId } });
  if (before?.photoId) deleteFromCloudinary(before.photoId, before.photo).catch((err) => console.error('Tour photo delete failed', err));
  sendSuccess(res, await find(req, req.params.id), 'Photo saved');
};

export const deleteTour = async (req: AdminRequest, res: Response): Promise<void> => {
  const tour = await Tour.findById(req.params.id).select('+cost');
  if (!tour) { sendError(res, 'Tour not found', 404); return; }
  await moveToTrash('tour', tour);
  logActivity(req, 'delete', 'Tour', tour.name);
  sendSuccess(res, null, 'Tour moved to trash');
};

export const getTourRules = async (_req: AdminRequest, res: Response): Promise<void> => {
  sendSuccess(res, (await TourRules.findOne().lean()) || { live: false, payment: '', change: '', cancel: '', other: '' });
};

export const saveTourRules = async (req: AdminRequest, res: Response): Promise<void> => {
  const texts = Object.fromEntries(RULE_KEYS.map((k) => [k, String(req.body?.[k] ?? '').trim().slice(0, 2000)]));
  const rules = await TourRules.findOneAndUpdate({}, { $set: { live: req.body?.live === true, ...texts } }, { upsert: true, new: true });
  logActivity(req, 'update', 'Tour', 'Payment and cancellation text');
  sendSuccess(res, rules, 'Saved');
};
