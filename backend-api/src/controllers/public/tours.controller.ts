import { Request, Response } from 'express';
import Tour, { ITour, RULE_KEYS, TourRules } from '../../models/Tour';
import { sendError, sendSuccess } from '../../utils/response';

type Place = { _id: unknown; name: string; flag: string; images: string[]; isActive: boolean } | null;
const PLACE = 'name flag images isActive';
const place = (t: ITour) => t.country as unknown as Place;
/** A tour goes with its country: when that is off, so is the tour. */
const open = (t: ITour) => t.type === 'domestic' || !!place(t)?.isActive;

const card = (t: ITour) => ({
  _id: t._id, slug: t.slug, name: t.name, type: t.type, region: t.region, country: place(t) && { _id: place(t)!._id, name: place(t)!.name, images: (place(t)!.images || []).slice(0, 1) },
  nights: t.nights, route: t.route, price: t.price, people: t.people, sizes: t.sizes, optionCount: t.options.length, valid: t.valid,
  highlights: t.highlights.slice(0, 3), includes: t.includes.slice(0, 6), photo: t.photo,
});

/** Only what a list shows, so many tours load fast. */
export const getTours = async (_req: Request, res: Response): Promise<void> => {
  const tours = await Tour.find({ live: true }).populate('country', PLACE).sort({ createdAt: -1 }).limit(300);
  sendSuccess(res, tours.filter(open).map(card));
};

export const getTour = async (req: Request, res: Response): Promise<void> => {
  const tour = await Tour.findOne({ slug: req.params.slug, live: true }).populate('country', PLACE);
  if (!tour || !open(tour)) { sendError(res, 'Tour not found', 404); return; }
  const rules = await TourRules.findOne({ live: true }).lean();
  sendSuccess(res, {
    tour: {
      ...card(tour), options: tour.options, meals: tour.meals, vehicle: tour.vehicle, highlights: tour.highlights,
      includes: tour.includes, excludes: tour.excludes, notes: tour.notes, plan: tour.plan,
    },
    rules: rules ? Object.fromEntries(RULE_KEYS.map((k) => [k, rules[k]])) : null,
  });
};
