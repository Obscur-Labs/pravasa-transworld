import type { Country } from '@/types';

// Free-to-use photos (see public/photos/CREDITS.md) for countries without their own.
const PHOTOS: [RegExp, string][] = [
  [/dubai|emirates|\buae\b/i, 'uae'], [/france|schengen|paris/i, 'france'], [/japan/i, 'japan'],
  [/thailand/i, 'thailand'], [/vietnam/i, 'vietnam'], [/singapore/i, 'singapore'], [/switzerland/i, 'switzerland'],
  [/united kingdom|\buk\b|england/i, 'uk'], [/united states|\busa\b|america/i, 'usa'], [/australia/i, 'australia'],
];

/** The country's own cover photo, or a stock one for the well-known places. */
export function countryPhoto(c: Pick<Country, 'name' | 'images'>): string | undefined {
  if (c.images?.[0]) return c.images[0];
  const hit = PHOTOS.find(([re]) => re.test(c.name));
  return hit && `/photos/${hit[1]}-1.jpg`;
}
