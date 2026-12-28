import { countryPhoto } from '@/lib/countryPhoto';

export interface DateSpan { from: string; to: string }
/** What a list shows. */
export interface TourCard {
  _id: string;
  slug: string;
  name: string;
  type: 'domestic' | 'international';
  region: string;
  country: { _id: string; name: string; images: string[] } | null;
  nights: number;
  route: { city: string; nights: number }[];
  price: number;
  people: number;
  sizes: { people: number; car: string }[];
  optionCount: number;
  valid: (DateSpan & { closed: DateSpan[] }) | null;
  highlights: string[];
  includes: string[];
  photo: string;
}
export interface Tour extends TourCard {
  options: { name: string; price: number; rates: number[]; bed: number; child: number; small: number; hotels: { city: string; hotel: string; room: string }[] }[];
  meals: string;
  vehicle: string;
  excludes: string[];
  notes: string[];
  plan: { title: string; text: string; places: { name: string; text: string }[] }[];
}
export type TourRules = Record<'payment' | 'change' | 'cancel' | 'other', string>;

export const placeOf = (t: TourCard) => (t.type === 'domestic' ? t.region : t.country?.name || '');
export const photoOf = (t: TourCard) => t.photo || (t.country && countryPhoto(t.country)) || '/photos/site-2.jpg';
export const stayOf = (t: Pick<TourCard, 'nights'>) => `${t.nights} ${t.nights === 1 ? 'night' : 'nights'}, ${t.nights + 1} days`;
/** Does the price depend on the group or the hotels? Then it is a "from" price. */
export const hasRange = (t: TourCard) => t.sizes.length > 1 || t.optionCount > 1;

const isoAfter = (day: string, days: number) => new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10);

// The server counts the same way in backend-api/src/utils/tourPrice.ts.
export function inDates(tour: Pick<Tour, 'nights' | 'valid'>, from: string): boolean {
  if (!tour.valid || !from) return true;
  const last = isoAfter(from, Math.max(0, tour.nights - 1));
  return from >= tour.valid.from && last <= tour.valid.to && !tour.valid.closed.some((x) => from <= x.to && last >= x.from);
}
/** For one person. A group between two sizes pays the higher price. Zero: the team sends a price. */
export function priceFor(tour: Tour, option: number, count: number, from = ''): number {
  if (!inDates(tour, from)) return 0;
  const one = tour.options[option];
  if (!tour.sizes.length) return one.price;
  const at = tour.sizes.findIndex((x) => x.people >= count);
  if (at < 0 || count < tour.sizes[0].people) return 0;
  return tour.sizes[at].people === count ? one.rates[at] : Math.max(one.rates[at - 1], one.rates[at]);
}
