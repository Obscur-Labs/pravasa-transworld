// The price of a ready tour for one person. The user portal has the same rules in src/lib/tour.ts.
import type { ITour } from '../models/Tour';

const DAY = 86400000;
const isoAfter = (day: string, days: number) => new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);

type Priced = Pick<ITour, 'nights' | 'valid' | 'sizes' | 'options'>;

/** Are all nights inside the dates the price is made for? */
export function inDates(tour: Priced, from: string): boolean {
  if (!tour.valid || !from) return true;
  const last = isoAfter(from, Math.max(0, tour.nights - 1));
  return from >= tour.valid.from && last <= tour.valid.to && !tour.valid.closed.some((x) => from <= x.to && last >= x.from);
}

/** A group between two sizes pays the higher of the two prices. Zero: the team sends a price. */
export function priceFor(tour: Priced, option: number, count: number, from: string): number {
  if (!inDates(tour, from)) return 0;
  const one = tour.options[option];
  if (!tour.sizes.length) return one.price;
  const at = tour.sizes.findIndex((x) => x.people >= count);
  if (at < 0 || count < tour.sizes[0].people) return 0;
  return tour.sizes[at].people === count ? one.rates[at] : Math.max(one.rates[at - 1], one.rates[at]);
}
export const lastDay = (from: string, nights: number) => isoAfter(from, nights);
