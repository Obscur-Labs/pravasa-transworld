// Rules and small helpers of the apply form: who answers what, uploads, dates and contact checks.
import { formatDate } from '@/lib/utils';
import { docRuleMet, mergeFormItems, shownSubFields } from '@/types';
import type { DocumentRequirement, FormField, FormItem, SubField } from '@/types';

export type Traveler = { key: string; label: string; type: 'adult' | 'child' };

export const TYPE_EXTENSIONS: Record<string, string[]> = { pdf: ['pdf'], jpg: ['jpg', 'jpeg'], png: ['png'], doc: ['doc', 'docx'] };
export const TYPE_LABELS: Record<string, string> = { pdf: 'PDF', jpg: 'JPG', png: 'PNG', doc: 'Word' };

/** The kinds and size one document slot takes, from the admin's rules or the site defaults. */
export function uploadRules(req?: DocumentRequirement) {
  const types = (req?.fileTypes || []).filter((t) => TYPE_EXTENSIONS[t]);
  const exts = types.length ? types.flatMap((t) => TYPE_EXTENSIONS[t]) : ['jpg', 'jpeg', 'png', 'pdf', 'doc', 'docx'];
  const maxMb = req?.maxSizeMb && req.maxSizeMb > 0 && req.maxSizeMb < 10 ? req.maxSizeMb : 10;
  const kinds = (types.length ? types : ['pdf', 'jpg', 'png', 'doc']).map((t) => TYPE_LABELS[t]).join(', ');
  return { accept: exts.map((e) => `.${e}`).join(','), exts, maxBytes: maxMb * 1024 * 1024, maxMb, hint: `${kinds} up to ${maxMb} MB` };
}

// The first file keeps the requirement's name, extras get "(2)", "(3)" so they share its slot.
export const partName = (label: string, i: number) => (i === 0 ? label : `${label} (${i + 1})`);
// Fixed 18% GST applied to the service fee only (visa + VFS are untaxed), mirrors backend.
export const GST_RATE = 0.18;

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}


export const isPassportReq = (name: string) => name.toLowerCase().includes('passport');
// Only the explicit 'passport' docType renders the 2-slot front+back uploader, a
// document merely named "passport ..." (e.g. an extra/external page) should not be
// swept into the pair card, it just needs a single simple upload.
export const isPassportPair = (req: DocumentRequirement) => req.docType === 'passport';
// order -1 keeps the implicit passport ahead of every authored row, matching the
// prepend it used to get before fields and documents shared one ordering.
export const PASSPORT_DEFAULT_REQ: DocumentRequirement = {
  _id: '__passport_default__', name: 'Passport', description: '', required: true, applicantType: 'both', docType: 'passport', ocrEnabled: true, order: -1,
};
export const withDefaultPassport = (docs: DocumentRequirement[]): DocumentRequirement[] => {
  const hasPassport = docs.some((d) => (!!d.docType && d.docType.startsWith('passport')) || isPassportReq(d.name));
  return hasPassport ? docs : [PASSPORT_DEFAULT_REQ, ...docs];
};

export function getVaultType(reqName: string): string | null {
  const lower = reqName.toLowerCase();
  if (lower.includes('passport')) return 'passport';
  if (lower.includes('aadhaar') || lower.includes('aadhar') || lower.includes('adhar')) return 'aadhar';
  if (lower.includes('pan')) return 'pan';
  if (lower.includes('photograph') || lower.includes('photo')) return 'photograph';
  if (lower.includes('bank')) return 'bank_statement';
  if (lower.includes('degree') || lower.includes('diploma')) return 'degree';
  return null;
}

export const fmtDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fmtDisplay = (s: string) => (s ? formatDate(s) : '');

export const buildTravelers = (adults: number, children: number): Traveler[] => {
  const list: Traveler[] = [];
  for (let i = 0; i < adults; i++) list.push({ key: `a${i}`, label: `Adult ${i + 1}`, type: 'adult' });
  for (let i = 0; i < children; i++) list.push({ key: `c${i}`, label: `Child ${i + 1}`, type: 'child' });
  return list;
};

export const appliesToTraveler = (applicantType: string | undefined, trType: 'adult' | 'child'): boolean => {
  const t = applicantType || 'adult';
  return t === 'both' || t === trType;
};

export const fieldsForTraveler = (fields: FormField[], tr: Traveler) =>
  fields.filter((f) => appliesToTraveler(f.applicantType, tr.type));

// Each question plus the follow-ups its current answer reveals.
export const questionsForTraveler = (fields: FormField[], tr: Traveler, formData: Record<string, string>) =>
  fieldsForTraveler(fields, tr).flatMap((f): (FormField | SubField)[] => [f, ...shownSubFields(f, formData[`${tr.key}__${f.fieldName}`])]);

// Conditional uploads appear only while the traveller's answer asks for them; a hidden
// one is never required and is left out of the submission.
// A shared one is asked from the first traveller it applies to.
export const docsForTraveler = (docs: DocumentRequirement[], tr: Traveler, formData: Record<string, string>, group: Traveler[]) => {
  const applies = (d: DocumentRequirement, who: Traveler) => appliesToTraveler(d.applicantType, who.type)
    && docRuleMet(d, (field) => formData[`${who.key}__${field}`]);
  return docs.filter((d) => applies(d, tr) && (!d.shared || group.find((who) => applies(d, who))?.key === tr.key));
};

// Questions and document uploads are one list for the applicant, the admin authors
// them in a single sequence, so they render interleaved in exactly that order.
export const itemsForTraveler = (fields: FormField[], docs: DocumentRequirement[], tr: Traveler): FormItem[] =>
  mergeFormItems(fieldsForTraveler(fields, tr), docs);

// Rows the form adds itself for children: a NOC when only one parent (or a guardian) is
// linked, and a birth certificate for child-only orders when the visa doesn't ask for one.
export const NOC_REQ: DocumentRequirement = {
  _id: '__noc__', name: 'NOC from other parent / guardianship document', required: true, applicantType: 'child', order: 9998,
  description: 'Needed when only one parent travels, or a guardian is linked',
};
export const BIRTH_REQ: DocumentRequirement = {
  _id: '__birth__', name: 'Birth certificate', required: true, applicantType: 'child', order: 9999,
  description: "Shows the child's parents' names",
};
export const PARENT_APP_KEY = '__parentapp__';

// Form-wide values ride along in formData under reserved keys, so local and server
// drafts keep them without a schema change. Real field keys always contain "__" after a traveller key.
export const CONTACT_EMAIL_KEY = '__contact__email';
export const CONTACT_MOBILE_KEY = '__contact__mobile';
export const parentsKey = (childKey: string) => `__parents__${childKey}`;

export type ParentRelation = 'father' | 'mother' | 'guardian';
export type ParentLink = { key: string; relation: ParentRelation };
export const RELATIONS: { value: ParentRelation; label: string }[] = [
  { value: 'father', label: 'Father' }, { value: 'mother', label: 'Mother' }, { value: 'guardian', label: 'Guardian' },
];
export const MAX_TRAVELLERS = 10;

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Indian mobile: 10 digits starting 6-9, typed with or without +91.
export const mobileDigits = (v: string) => v.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
export const MOBILE_RE = /^[6-9]\d{9}$/;

/** Upper bound of a processing time like "3-4 working days", "24-48 hours" or "2 weeks", in working days. */
export function processingWorkingDays(text: string | undefined): number {
  const t = (text || '').toLowerCase();
  const nums = (t.match(/\d+/g) || []).map(Number);
  if (!nums.length) return 0;
  const max = Math.max(...nums);
  if (/hour|hrs?\b/.test(t)) return Math.ceil(max / 24);
  if (/week/.test(t)) return max * 5;
  return max;
}

/** Allowed stay in days from a label like "30 days" or "Up to 90 Days"; 0 when not stated in days. */
export function allowedStayDays(text: string | undefined): number {
  const t = (text || '').toLowerCase();
  const n = Number(t.match(/\d+/)?.[0] || 0);
  if (!n) return 0;
  if (/day/.test(t)) return n;
  if (/month/.test(t)) return n * 30;
  return 0;
}

export const addWorkingDays = (from: Date, n: number) => {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (let added = 0; added < n;) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) added++;
  }
  return d;
};

// Both the departure and the return day count, so 26 Oct to 1 Nov is a 7-day stay.
export const stayLength = (from: string, to: string) =>
  Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000) + 1;
