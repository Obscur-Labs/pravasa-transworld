import Tour from '../models/Tour';
import { BookedTour } from '../models/Booking';
import type { InquiryDetail } from '../models/ServiceInquiry';
import { BOOKING_LABELS, FieldSpec, SERVICE_SPECS, ServiceKey } from '../config/serviceInquiries';
import { lastDay, priceFor } from '../utils/tourPrice';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 24 * 60 * 60 * 1000;

export const showDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** A checked request, ready to read for the team. */
export interface TravelRequest {
  details: InquiryDetail[];
  summary: string;
  title: string;
  startDate: string;
  endDate: string;
  people: number;
  tour: BookedTour | null;
}
type Body = Record<string, unknown>;

const isActive = (field: FieldSpec, raw: Record<string, string>) => !field.when || field.when.in.includes(raw[field.when.key]);
const textOf = (v: unknown) => (Array.isArray(v) ? v.join(', ') : String(v ?? '')).trim();

function badDate(label: string, v: string): string {
  const t = Date.parse(`${v}T00:00:00Z`);
  if (!DATE_RE.test(v) || Number.isNaN(t)) return `${label} is not a valid date`;
  // A day of slack so a visitor west of UTC can still pick "today".
  return t < Date.now() - 2 * DAY ? `${label} cannot be in the past` : '';
}

/** Checks one form against its spec; returns cleaned raw values or an error message. */
function validate(fields: FieldSpec[], body: Body): { values: Record<string, string> } | { error: string } {
  const raw: Record<string, string> = {};
  for (const f of fields) raw[f.key] = textOf(body[f.key]).slice(0, f.type === 'longtext' ? 2000 : 200);

  const values: Record<string, string> = {};
  for (const f of fields) {
    if (!isActive(f, raw)) continue;
    let v = raw[f.key];
    if (!v) {
      if (f.required || (f.with && raw[f.with])) return { error: `${f.label} is required` };
      continue;
    }
    if (f.many) {
      const list = [...new Set(v.split(',').map((x) => x.trim()).filter(Boolean))];
      if (!list.every((x) => f.options!.includes(x))) return { error: `Choose a valid ${f.label.toLowerCase()}` };
      v = list.join(', ');
    } else if (f.type === 'choice' && !f.options!.includes(v)) return { error: `Choose a valid ${f.label.toLowerCase()}` };
    if (f.pattern && !f.pattern.re.test(v.toUpperCase())) return { error: f.pattern.message };
    if (f.type === 'number') {
      const n = Number(v);
      if (!Number.isFinite(n) || (f.min != null && n < f.min) || (f.max != null && n > f.max)) {
        return { error: `${f.label} must be between ${f.min ?? 0} and ${f.max}` };
      }
    }
    if (f.type === 'date') {
      const bad = badDate(f.label, v);
      if (bad) return { error: bad };
      if (f.after && values[f.after] && v < values[f.after]) {
        return { error: `${f.label} must be on or after ${fields.find((x) => x.key === f.after)!.label.toLowerCase()}` };
      }
    }
    if (f.differentFrom && v === values[f.differentFrom] && v !== 'Other') {
      return { error: `${f.label} must differ from ${fields.find((x) => x.key === f.differentFrom)!.label.toLowerCase()}` };
    }
    values[f.key] = f.type === 'number' ? String(Number(v)) : f.pattern ? v.toUpperCase() : v;
  }
  return { values };
}

const count = (v: unknown) => Number(v) || 0;

/** A ready tour: its place, length and hotels are fixed, so the first day and the people are left. */
async function readTour(body: Body): Promise<TravelRequest | { error: string }> {
  const tour = await Tour.findOne({ slug: String(body.tour), live: true });
  if (!tour) return { error: 'This tour is not available now.' };
  const option = count(body.option);
  const hotels = tour.options[option];
  if (!hotels) return { error: 'These hotels are not offered any more. Please load the page again.' };
  const from = textOf(body.startDate);
  const bad = from ? badDate('First day', from) : 'First day is required';
  if (bad) return { error: bad };
  const adults = count(body.adults);
  const children = count(body.children);
  if (!Number.isInteger(adults) || adults < 1 || !Number.isInteger(children) || children < 0 || adults + children > 60) return { error: 'Enter 1 to 60 people' };

  const people = adults + children;
  const each = priceFor(tour, option, people, from);
  const endDate = lastDay(from, tour.nights);
  const notes = textOf(body.notes).slice(0, 2000);
  const rows: [string, string, string][] = [
    ['tour', 'Tour', tour.name],
    ['option', 'Hotels', tour.options.length > 1 ? hotels.name : ''],
    ['startDate', 'First day', showDate(from)],
    ['endDate', 'Last day', showDate(endDate)],
    ['adults', 'Adults', String(adults)],
    ['children', 'Children', children ? String(children) : ''],
    ['each', 'Price they saw, one person', each ? `₹${each.toLocaleString('en-IN')}` : 'None for this group or these dates'],
    ['notes', 'Other details', notes],
  ];
  return {
    details: rows.filter((r) => r[2]).map(([key, label, value]) => ({ key, label, value })),
    title: tour.name, summary: `${tour.name} · ${showDate(from)} · ${people} ${people === 1 ? 'person' : 'people'}`,
    startDate: from, endDate, people,
    tour: {
      tour: tour._id as BookedTour['tour'], name: tour.name, nights: tour.nights, route: tour.route.map(({ city, nights }) => ({ city, nights })),
      option: tour.options.length > 1 ? hotels.name : '', hotels: hotels.hotels.filter((h) => h.hotel).map(({ city, hotel, room }) => ({ city, hotel, room })),
      meals: tour.meals, vehicle: (tour.sizes.find((s) => s.people >= people)?.car) || tour.vehicle, includes: tour.includes, excludes: tour.excludes, each,
    },
  };
}

/** Reads the answers of a request form, from the website or a signed-in customer. */
export async function readRequest(service: ServiceKey, body: Body): Promise<TravelRequest | { error: string }> {
  if (service === 'tour' && body.tour) return readTour(body);
  const spec = SERVICE_SPECS[service];
  const result = validate(spec.fields, body);
  if ('error' in result) return result;
  const v = result.values;
  if (count(v.infants) > count(v.adults)) return { error: 'Every infant needs an adult to sit with' };
  if (count(v.rooms) > Math.max(1, count(v.adults))) return { error: 'There are more rooms than adults' };

  // Display-ready text, so the staff portal can list any service without knowing its form.
  const display: Record<string, string> = {};
  const details: InquiryDetail[] = [];
  for (const f of spec.fields) {
    if (v[f.key] === undefined) continue;
    display[f.key] = f.type === 'date' ? showDate(v[f.key]) : v[f.key];
    details.push({ key: f.key, label: f.label, value: display[f.key] });
  }
  const lastLeg = [v.date4, v.date3, v.date2].find(Boolean);
  return {
    details, summary: spec.summary(display), tour: null,
    title: v.to || v.destination || (service in BOOKING_LABELS ? BOOKING_LABELS[service as keyof typeof BOOKING_LABELS] : spec.label),
    startDate: v.departDate || v.checkIn || v.startDate || v.date || '',
    endDate: v.returnDate || v.checkOut || v.endDate || lastLeg || '',
    people: count(v.travellers) || Math.max(1, count(v.adults) + count(v.children) + count(v.infants)),
  };
}
