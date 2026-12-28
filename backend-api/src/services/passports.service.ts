import crypto from 'crypto';
import { encryptionKey } from '../config/env';
import Application from '../models/Application';
import ApplicationDocument from '../models/Document';
import DocumentVault from '../models/DocumentVault';
import PassportReminder from '../models/PassportReminder';
import { decryptData } from '../utils/encryption';
import { SCHENGEN } from '../utils/guideFacts';
import { istDay } from '../utils/ist';
import { normalizeDob as isoDay } from '../utils/parentLink';

// Months: a new passport takes time, so the list starts early.
const AHEAD = 9;
export const REMIND_AGAIN_DAYS = 7;

export interface PassportRow {
  id: string;
  user: string;
  name: string;
  expires: string;
  /** short: too little time left for an open trip. */
  state: 'ended' | 'short' | 'soon';
  trip: { _id: string; referenceId: string; country: string; travelDate: string; needed: string } | null;
  remindedAt: Date | null;
}

/** The same day `months` later, or the last day of that month: 31 August and 6 months is 28 February. */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

interface Seen { user: string; name: string; person: string; expires: string; at: number }
interface Trip { _id: unknown; user: unknown; referenceId: string; status: string; country: { name: string; flag: string } | null; travelDate?: string; travelEndDate?: string; formResponses?: Record<string, string>; createdAt: Date }

const TRAVELLER = /^((?:Adult|Child) \d+) - (.+)$/i;
const isExpiry = (q: string) => /^date of expiry$/i.test(q) || (/passport/i.test(q) && /expir/i.test(q));
// Word order differs between scans ("MEHTA ROHAN" and "Rohan Mehta"), the person does not.
const personOf = (user: string, name: string) => `${user}|${name.toLowerCase().split(/\s+/).filter(Boolean).sort().join(' ')}`;
const hash = (person: string) => crypto.createHmac('sha256', encryptionKey()).update(person).digest('hex').slice(0, 32);

/**
 * Passports that end soon, or too soon for an open trip, for one customer or all of them. One row
 * per person, from their newest passport. Passport numbers are never read.
 */
export async function passportsEnding(userId?: unknown): Promise<PassportRow[]> {
  const where = userId ? { user: userId } : {};
  const [apps, vault] = await Promise.all([
    Application.find(where).select('user referenceId status country travelDate travelEndDate formResponses createdAt').populate('country', 'name flag').lean() as unknown as Promise<Trip[]>,
    DocumentVault.find({ ...where, type: 'passport' }).select('user label extractedData createdAt').lean() as unknown as Promise<{ user: unknown; label: string; extractedData?: Record<string, string>; createdAt: Date }[]>,
  ]);
  const scans = await ApplicationDocument.find({ application: { $in: apps.map((a) => a._id) }, 'extractedData.Date of Expiry': { $exists: true } })
    .select('application requirementName extractedData updatedAt').lean() as unknown as { application: unknown; requirementName: string; extractedData: Record<string, string>; updatedAt: Date }[];

  const seen: Seen[] = [];
  const add = (user: string, name: string, raw: string, at: Date, fallback: string) => {
    const expires = isoDay(raw);
    if (expires) seen.push({ user, name: name || fallback, person: name ? personOf(user, name) : `${user}|${fallback}`, expires, at: +new Date(at) });
    return name ? personOf(user, name) : `${user}|${fallback}`;
  };

  const tripsOf = new Map<string, Trip[]>();
  for (const app of apps) {
    const user = String(app.user);
    const people = new Map<string, { given: string; surname: string; expires: string; at: Date }>();
    const one = (label: string) => {
      if (!people.has(label)) people.set(label, { given: '', surname: '', expires: '', at: app.createdAt });
      return people.get(label)!;
    };
    for (const [key, value] of Object.entries(app.formResponses || {})) {
      const m = key.match(TRAVELLER);
      if (!m) continue;
      if (isExpiry(m[2])) one(m[1]).expires ||= decryptData(value);
      else if (/^given name/i.test(m[2])) one(m[1]).given = decryptData(value);
      else if (/^surname$/i.test(m[2])) one(m[1]).surname = decryptData(value);
    }
    // A passport sent again later replaces the date from the form.
    for (const scan of scans.filter((s) => String(s.application) === String(app._id))) {
      const label = scan.requirementName.match(TRAVELLER)?.[1];
      if (label && scan.extractedData['Date of Expiry']) Object.assign(one(label), { expires: scan.extractedData['Date of Expiry'], at: scan.updatedAt });
    }
    for (const [label, p] of people) {
      const person = add(user, [p.given, p.surname].filter(Boolean).join(' ').trim(), p.expires, p.at, `${label}, ${app.referenceId}`);
      if (!['visa_delivered', 'visa_rejected'].includes(app.status)) tripsOf.set(person, [...(tripsOf.get(person) || []), app]);
    }
  }
  for (const doc of vault) add(String(doc.user), decryptData(doc.extractedData?.name || '').trim(), decryptData(doc.extractedData?.expiryDate || ''), doc.createdAt, doc.label);

  const newest = new Map<string, Seen>();
  for (const s of seen) if (s.at >= (newest.get(s.person)?.at ?? 0)) newest.set(s.person, s);

  const today = istDay();
  const rows = [...newest.values()].flatMap((s): PassportRow[] => {
    // Schengen wants 3 months after the way back, the others 6. Same rule as the apply form.
    const trips = (tripsOf.get(s.person) || []).map((app) => {
      const r = (k: string) => decryptData(app.formResponses?.[k] || '');
      const start = isoDay(app.travelDate || r('Travel Start Date'));
      const back = isoDay(app.travelEndDate || r('Travel End Date')) || start;
      const needed = addMonths(back > today ? back : today, SCHENGEN.includes(app.country?.flag?.toLowerCase() || '') ? 3 : 6);
      return { _id: String(app._id), referenceId: app.referenceId, country: app.country?.name || '', travelDate: start, needed };
    }).sort((a, b) => (a.travelDate || '9').localeCompare(b.travelDate || '9'));
    const short = trips.find((t) => s.expires < t.needed);
    if (!short && s.expires > addMonths(today, AHEAD)) return [];
    return [{ id: hash(s.person), user: s.user, name: s.name, expires: s.expires, state: s.expires < today ? 'ended' : short ? 'short' : 'soon', trip: short || trips[0] || null, remindedAt: null }];
  });

  const reminders = new Map((await PassportReminder.find({ key: { $in: rows.map((r) => r.id) } }).lean()).map((r) => [r.key, r.at]));
  return rows.map((r) => ({ ...r, remindedAt: reminders.get(r.id) || null })).sort((a, b) => a.expires.localeCompare(b.expires));
}

/** Takes the right to remind, so two clicks send one message. Gives a way to undo it, or null when it is too soon. */
export async function claimReminder(key: string): Promise<{ at: Date; undo: () => Promise<unknown> } | null> {
  const at = new Date();
  const old = await PassportReminder.findOne({ key }).lean();
  try {
    await PassportReminder.updateOne({ key, at: { $lt: new Date(at.getTime() - REMIND_AGAIN_DAYS * 86400000) } }, { $set: { at } }, { upsert: true });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return null;
    throw err;
  }
  return { at, undo: () => (old ? PassportReminder.updateOne({ key, at }, { $set: { at: old.at } }) : PassportReminder.deleteOne({ key, at })) };
}
