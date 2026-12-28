import type { Permissions, StaffRoleKey } from '@/config/permissions';

export type ApplicationStatus =
  | 'submitted'
  | 'documents_under_review'
  | 'documents_approved'
  | 'payment_pending'
  | 'payment_completed'
  | 'form_approval'
  | 'visa_processing'
  | 'embassy_review'
  | 'visa_approved'
  | 'visa_rejected'
  | 'visa_delivered';

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  submitted: 'Application Submitted',
  documents_under_review: 'Documents Under Review',
  documents_approved: 'Documents Approved',
  payment_pending: 'Payment Pending',
  payment_completed: 'Payment Completed',
  form_approval: 'Customer Approval',
  visa_processing: 'Visa Processing',
  embassy_review: 'Embassy Review',
  visa_approved: 'Visa Approved',
  visa_rejected: 'Visa Rejected',
  visa_delivered: 'Visa Delivered',
};

// Pipeline order: pay at submission, documents reviewed after the payment is verified.
export const ALL_STATUSES: ApplicationStatus[] = [
  'submitted', 'payment_pending', 'payment_completed', 'documents_under_review',
  'documents_approved', 'form_approval', 'visa_processing', 'embassy_review', 'visa_approved',
  'visa_rejected', 'visa_delivered',
];

// The six stages every application moves through. `status` is what moving an
// application into the stage sets; `statuses` are all the statuses shown as that stage.
export const PIPELINE_STAGES: { label: string; status: ApplicationStatus; statuses: ApplicationStatus[] }[] = [
  { label: 'Submitted', status: 'submitted', statuses: ['submitted', 'payment_pending'] },
  { label: 'Payment Verified', status: 'payment_completed', statuses: ['payment_completed'] },
  { label: 'Docs Review', status: 'documents_under_review', statuses: ['documents_under_review', 'documents_approved'] },
  { label: 'Customer Approval', status: 'form_approval', statuses: ['form_approval'] },
  { label: 'Sent to Embassy', status: 'visa_processing', statuses: ['visa_processing', 'embassy_review'] },
  { label: 'Decision', status: 'visa_approved', statuses: ['visa_approved', 'visa_rejected'] },
  { label: 'Delivered', status: 'visa_delivered', statuses: ['visa_delivered'] },
];

// Statuses an admin can set manually: one per stage, plus Rejected.
export const SELECTABLE_STATUSES: ApplicationStatus[] = [
  'submitted', 'payment_completed', 'documents_under_review', 'visa_processing', 'visa_approved', 'visa_rejected', 'visa_delivered',
];

// 'file' was dropped when fields and documents merged into one ordered list, a
// document requirement covers uploads properly (review lifecycle + OCR).
export type FieldType = 'text' | 'number' | 'email' | 'date' | 'select' | 'radio' | 'textarea';
export type ApplicantType = 'adult' | 'child' | 'both';

export interface FormField {
  _id?: string;
  label: string;
  fieldName: string;
  type: FieldType;
  required: boolean;
  options: string[];
  placeholder: string;
  order: number;
  applicantType?: ApplicantType;
  subFields?: SubField[];
}

// A follow-up shown under its parent. Empty `showWhen` means any answer reveals it.
export type SubField = Pick<FormField, 'label' | 'fieldName' | 'type' | 'required' | 'options' | 'placeholder'> & { showWhen: string[] };

export const hasOptions = (type: FieldType) => type === 'select' || type === 'radio';

export type DocumentType =
  | 'custom' | 'passport' | 'passport_front' | 'passport_back' | 'page' | 'photo' | 'aadhaar' | 'pan';

// Saved document kinds an admin can pick in form config. Passport front/back kinds
// auto-extract details from the uploaded image. `defaultName` pre-fills the requirement name.
export const DOC_TYPE_OPTIONS: { value: DocumentType; label: string; defaultName: string; extracts?: boolean }[] = [
  { value: 'custom', label: 'Custom (no OCR)', defaultName: '' },
  { value: 'passport_front', label: 'Passport Front (OCR)', defaultName: 'Passport Front', extracts: true },
  { value: 'passport_back', label: 'Passport Back (OCR)', defaultName: 'Passport Back', extracts: true },
  { value: 'page', label: 'Page', defaultName: 'Additional Page' },
];

export interface DocumentRequirement {
  _id?: string;
  name: string;
  description: string;
  required: boolean;
  applicantType?: ApplicantType;
  docType?: DocumentType;
  ocrEnabled?: boolean;
  // Shares one sequence with FormField.order, see mergeFormItems().
  order: number;
  // Conditional upload: shown only when the answer to `field` is one of `values`.
  showWhen?: DocumentShowWhen | null;
  // A filled-in example for the customer, plus allowed kinds and size (empty = site defaults).
  sampleUrl?: string;
  fileTypes?: DocFileType[];
  maxSizeMb?: number;
  /** One file is enough for the whole group; the first traveller sends it. */
  shared?: boolean;
}

export type DocFileType = 'pdf' | 'jpg' | 'png' | 'doc';
export const DOC_FILE_TYPES: { value: DocFileType; label: string }[] = [
  { value: 'pdf', label: 'PDF' },
  { value: 'jpg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
  { value: 'doc', label: 'Word' },
];

export interface DocumentShowWhen {
  field: string;
  values: string[];
}

/** A single row of the application form: either a question or a document upload. */
export type FormItem =
  | { kind: 'field'; order: number; field: FormField }
  | { kind: 'document'; order: number; doc: DocumentRequirement };

/**
 * Interleaves fields and documents into the single ordered list admins author and applicants fill.
 *
 * `order` spans both arrays. When those orders are coherent (all distinct) they are
 * used as-is. Records written before documents had an `order` at all have every
 * document sitting at 0, which would interleave nonsensically, that duplication is
 * the tell, and such records fall back to "fields first, then documents" in stored
 * array order, exactly how they used to render. Opening and re-saving one in the
 * admin rewrites proper orders, so legacy data heals itself on first edit.
 */
export function mergeFormItems(fields: FormField[], docs: DocumentRequirement[]): FormItem[] {
  const items: FormItem[] = [
    ...fields.map((field): FormItem => ({ kind: 'field', order: field.order ?? 0, field })),
    ...docs.map((doc): FormItem => ({ kind: 'document', order: doc.order ?? 0, doc })),
  ];

  const orders = items.map((it) => it.order);
  if (new Set(orders).size !== orders.length) {
    return items.map((item, i) => ({ ...item, order: i }));
  }

  return items.sort((a, b) => a.order - b.order);
}

/**
 * Derives the machine key a field is stored under from its human label:
 * "Phone Number" → "phoneNumber". Admins never need to type this themselves.
 */
export function toFieldName(label: string): string {
  const camel = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : ''));
  if (!camel) return '';
  // Mongo Map keys can't contain dots, and a leading digit makes an awkward key.
  return /^\d/.test(camel) ? `field${camel[0].toUpperCase()}${camel.slice(1)}` : camel;
}

/**
 * Prepares both arrays for saving:
 *  - drops rows the admin added but never filled in (a stray "Add Field" click),
 *  - fills any missing `fieldName` from the label, keeping keys unique,
 *  - rewrites `order` from position in the merged list, so the sequence an admin
 *    sees is exactly what gets persisted.
 *
 * Blank rows are dropped rather than rejected, the same way empty terms already are,
 * so an untouched row can never fail server-side validation.
 */
export function orderedFormArrays(fields: FormField[], docs: DocumentRequirement[]) {
  const kept = mergeFormItems(fields, docs).filter((it) =>
    it.kind === 'field'
      ? !!(it.field.label.trim() || it.field.fieldName.trim())
      : !!it.doc.name.trim(),
  );

  const seen = new Set<string>();
  const uniqueFieldName = (field: FormField): string => {
    const base = field.fieldName.trim() || toFieldName(field.label) || 'field';
    let name = base;
    for (let n = 2; seen.has(name); n++) name = `${base}${n}`;
    seen.add(name);
    return name;
  };

  return {
    formFields: kept.flatMap((it, i) =>
      it.kind === 'field' ? [{ ...it.field, label: it.field.label.trim() || it.field.fieldName.trim(), fieldName: uniqueFieldName(it.field), order: i }] : [],
    ),
    documentRequirements: kept.flatMap((it, i) =>
      it.kind === 'document' ? [{ ...it.doc, name: it.doc.name.trim(), order: i }] : [],
    ),
  };
}

// A consent checkbox shown to the applicant before payment. `required` blocks
// submission until ticked; `defaultChecked` pre-ticks it.
// A file applicants can download from the visa's page, e.g. a blank form or checklist.
export interface VisaDownload {
  _id?: string;
  name: string;
  url: string;
  publicId: string;
  fileName: string;
  size: number;
}

export interface VisaTerm {
  _id?: string;
  text: string;
  required: boolean;
  defaultChecked: boolean;
  order: number;
}

export interface CountryFaq {
  question: string;
  answer: string;
}

export interface CountryWebContent {
  overview: string;
  requirements: string;
  processingInfo: string;
  tips: string;
  faqs: CountryFaq[];
}

export interface Country {
  _id: string;
  name: string;
  flag: string;
  /** Last embassy/agency address an application for this country was mailed to. */
  embassyEmail?: string;
  description: string;
  isActive: boolean;
  showOnWebsite: boolean;
  slug: string;
  images: string[];
  webContent: CountryWebContent;
}

// Widened to plain string, these value sets are admin-configurable on the Visa Config page.
export type EntryType = string;
export type VisaSubType = string;
export type JurisdictionType = string;
export type VisaCategoryType = string;
export type ProcessType = 'normal' | 'express';

export type VisaConfigCategory = 'jurisdiction' | 'visaCategory' | 'visaSubType' | 'entryType';

export interface VisaConfigOption {
  _id: string;
  category: VisaConfigCategory;
  value: string;
  label: string;
  order: number;
  isActive: boolean;
}

export interface ReceiptConfig {
  _id: string;
  companyName: string;
  addressLine1: string;
  addressLine2: string;
  phone: string;
  fax: string;
  email: string;
  gstin: string;
  pan: string;
  stateName: string;
  stateCode: string;
  sacCode: string;
  logoUrl: string;
  brandPrimary: string;
  brandAccent: string;
  brandFont: string;
  phone2: string;
  website: string;
  businessHours: string;
  /** Day-by-day hours (Sunday = 0); businessHours is generated from it. */
  hoursSchedule?: { day: number; open: boolean; from: string; to: string }[];
}

/** The house format every embassy mail starts from, one saved record, edited on the config page. */
export interface EmbassyMailConfig {
  _id: string;
  subjectTemplate: string;
  bodyTemplate: string;
  defaultCc: string;
  replyTo: string;
}

/** A {{token}} the template understands. Served by the backend so the docs can't drift. */
export interface EmbassyMailPlaceholder {
  token: string;
  description: string;
}

/** The address embassy mail actually goes out as, env-driven, shown read-only. */
export interface EmbassyMailSender {
  name: string;
  email: string;
  /** True when it shares the no-reply notification sender instead of having its own. */
  shared: boolean;
}

export interface EmbassyMailAttachment {
  document: string | null;
  name: string;
  size: number;
}

/** A mail that actually went out, the record kept against the application. */
export interface EmbassyMail {
  _id: string;
  to: string;
  cc: string[];
  subject: string;
  body: string;
  attachments: EmbassyMailAttachment[];
  sentByName: string;
  createdAt: string;
}

export interface EmbassyMailDraftDocument {
  _id: string;
  requirementName: string;
  status: 'pending' | 'approved' | 'rejected';
  /** Approved documents arrive pre-ticked; the admin can change that before sending. */
  selected: boolean;
}

/** One form answer, offered to the composer as its own tickable line. */
export interface EmbassyMailDraftField {
  /** The original form key, what the composer tracks its selection by. */
  key: string;
  /** "Adult 1", "Child 1", or empty for answers that belong to the trip as a whole. */
  group: string;
  label: string;
  value: string;
  /** Trip-wide answers arrive pre-ticked; each traveller's personal answers do not. */
  selected: boolean;
}

/** Everything the composer opens with: the filled-in format, what can be attached, what was sent before. */
export interface EmbassyMailDraft {
  to: string;
  cc: string;
  subject: string;
  body: string;
  /** The raw saved template, so the composer can re-render as form details are ticked. */
  bodyTemplate: string;
  tokens: Record<string, string>;
  formFields: EmbassyMailDraftField[];
  documents: EmbassyMailDraftDocument[];
  history: EmbassyMail[];
}

export interface AgentServiceFee {
  agent: string;
  enabled: boolean;
  adultFee?: number;
  childFee?: number;
}

export interface B2bAgent {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  isActive: boolean;
}

export interface VisaType {
  _id: string;
  country: Country;
  name: string;
  price: number;
  adultPrice: number;
  childPrice: number;
  adultVfsFee?: number;
  childVfsFee?: number;
  adultServiceFee: number;
  childServiceFee: number;
  // Corporate accounts override only the service fee (0 waives it, unset charges standard).
  corporateAdultServiceFee?: number;
  corporateChildServiceFee?: number;
  // B2B agents pay the common B2B service fee (unset falls back to corporate, then
  // standard), or their own fee when individual pricing is switched on for them.
  b2bAdultServiceFee?: number;
  b2bChildServiceFee?: number;
  agentServiceFees?: AgentServiceFee[];
  processingTime: string;
  validity: string;
  entry: EntryType[];
  visaSubType: VisaSubType;
  stayDuration: string;
  jurisdiction: JurisdictionType;
  visaCategory: VisaCategoryType;
  process: ProcessType;
  formFields: FormField[];
  documentRequirements: DocumentRequirement[];
  terms?: VisaTerm[];
  downloads?: VisaDownload[];
  additionalNotes?: string;
  /** Admin-arranged position within its country. Listings sort on this, then name. */
  order?: number;
  isActive: boolean;
  createdAt: string;
}

export interface FormPreset {
  _id: string;
  name: string;
  description: string;
  formFields: FormField[];
  documentRequirements: DocumentRequirement[];
  createdAt: string;
  updatedAt: string;
}

export interface TermPreset {
  _id: string;
  name: string;
  description: string;
  terms: VisaTerm[];
  createdAt: string;
  updatedAt: string;
}

export interface VaultDocument {
  _id: string;
  type: string;
  label: string;
  url: string;
  publicId: string;
  createdAt: string;
}

export interface User {
  _id: string;
  name: string;
  email: string;
  phone: string;
  accountType: 'individual' | 'corporate';
  /** Admin-only. Only meaningful when accountType is corporate. */
  corporateType?: CorporateType;
  gstNumber?: string;
  isActive: boolean;
  promoApplicable: boolean;
  createdAt: string;
  /** From the customers list: totals across their applications and verified payments. */
  applicationCount?: number;
  lifetimeValue?: number;
  lastActiveAt?: string | null;
}

export type CorporateType = 'corporate' | 'b2b_agent';

export type DiscountType = 'percentage' | 'fixed';

export interface PromoCode {
  _id: string;
  code: string;
  description: string;
  discountType: DiscountType;
  discountValue: number;
  isActive: boolean;
  showOnWebsite: boolean;
  expiresAt?: string;
  usageLimit?: number;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PromoUsage {
  user: string;
  userName: string;
  userEmail: string;
  applicationId?: string;
  applicationRef?: string;
  usedAt: string;
  discountApplied: number;
}

export interface PromoHistory {
  code: string;
  usageCount: number;
  usageLimit?: number;
  usedBy: PromoUsage[];
}

/** Original documents shipped in, when the mission wants paper rather than scans. */
export interface CourierRequest {
  requested: boolean;
  instructions: string;
  address: string;
  requestedAt: string | null;
  trackingNumber: string;
  phone: string;
  /** The applicant's estimate of when the shipment lands, not a confirmed arrival. */
  expectedDate: string;
  submittedAt: string | null;
  receivedAt: string | null;
}

export type PaymentStatus = 'pending' | 'awaiting_verification' | 'completed' | 'failed' | 'refunded' | 'cancelled';

export interface Payment {
  _id: string;
  /** Minus means money returned to the customer. */
  amount: number;
  // 'online' only appears on records from the retired card gateway.
  method: 'upi' | 'bank_transfer' | 'cash' | 'manual_override' | 'online' | 'credit' | 'card' | 'cheque';
  status: PaymentStatus;
  transactionId: string;
  utr?: string;
  rejectedUtr?: string;
  acceptedTerms?: string[];
  /** Short-lived link to the customer's payment screenshot, empty when none was sent. */
  proofUrl?: string;
  submittedAt?: string | null;
  verifyBy?: string | null;
  verifiedAt?: string | null;
  verifiedByName?: string;
  discountApplied?: number;
  failureReason: string;
  failedAt: string | null;
  paidAt: string | null;
  adminNote: string;
  createdAt: string;
}

export interface Money {
  price: number;
  discount: number;
  promo: number;
  total: number;
  paid: number;
  returned: number;
  due: number;
  extra: number;
}

export type BookingService = 'flight' | 'hotel' | 'insurance' | 'tour';
/** asked: price to send. offer: the customer decides. booking: they said yes. delivered: tickets are sent. */
export type BookingStage = 'asked' | 'offer' | 'booking' | 'delivered';

export interface Booking {
  _id: string;
  referenceId: string;
  user: { _id: string; name: string; email?: string; phone: string } | null;
  service: BookingService;
  application: { _id: string; referenceId: string } | null;
  status: BookingStage;
  closed: { at: string; reason: string; by: string } | null;
  title: string;
  summary: string;
  startDate: string;
  endDate: string;
  people: number;
  offer: { price: number; taxable: number; gst: number; text: string; fileName: string; by: string; at: string } | null;
  change: string;
  acceptedAt: string | null;
  deliveredAt: string | null;
  files: { _id: string; name: string; at: string }[];
  assignedTo: { _id: string; name: string } | null;
  paymentAmount: number;
  discountNote?: string;
  /** The promo code the team gave. */
  staffPromo?: string;
  moneyVersion?: number;
  createdAt: string;
  updatedAt: string;
}
export interface BookingRow extends Booking { due: number }
export interface BookingDetail extends Booking {
  details: { key: string; label: string; value: string }[];
  contact: { name: string; phone: string; email: string; location: string };
}

export interface DateSpan { from: string; to: string }
export interface Tour {
  _id: string;
  slug: string;
  name: string;
  type: 'domestic' | 'international';
  country: { _id: string; name: string; images?: string[]; isActive: boolean } | null;
  region: string;
  route: { city: string; nights: number }[];
  nights: number;
  options: { name: string; price: number; rates: number[]; hotels: { city: string; hotel: string; room: string }[] }[];
  sizes: { people: number; car: string }[];
  valid: (DateSpan & { closed: DateSpan[] }) | null;
  price: number;
  people: number;
  meals: string;
  vehicle: string;
  includes: string[];
  excludes: string[];
  highlights: string[];
  notes: string[];
  plan: { title: string; text: string; places: { name: string; text: string }[] }[];
  photo: string;
  live: boolean;
  /** Only sent to members with full access to tours. */
  cost?: { supplier: string; code: string; profit: number; notes: string; options: { per: number[]; bed: number; child: number; small: number; meals: number }[] } | null;
}
export interface TourRules { live: boolean; payment: string; change: string; cancel: string; other: string }

export interface PaymentBookData {
  month: string;
  received: number;
  returned: number;
  left: number;
  rows: (Payment & { application?: { _id: string; referenceId: string } | null; booking?: { _id: string; referenceId: string } | null; user: { name: string } | null })[];
  due: {
    _id: string; referenceId: string; status: ApplicationStatus | BookingStage; createdAt: string; paid: number; due: number;
    /** Set on a travel booking, in place of the visa. */
    service?: BookingService; title?: string;
    user: { name: string } | null; visaType?: { name: string } | null; country?: { name: string } | null;
  }[];
}

/** A submitted UPI or bank payment in the verification queue, with its application and customer. */
export interface PendingPayment extends Payment {
  booking?: { _id: string; referenceId: string; title: string } | null;
  application: { _id: string; referenceId: string; status: ApplicationStatus; visaType?: { name: string }; country?: { name: string; flag: string }; adults?: number; children?: number } | null;
  user: { _id: string; name: string; email: string; phone: string } | null;
  promoCode?: { code: string } | null;
  /** What reached the bank, when an admin recorded it. */
  receivedAmount?: number | null;
  bankCreditDate?: string;
  mismatchNote?: string;
  /** This UTR was seen on another payment before. */
  utrReused?: boolean;
}

export type PaymentQueueTab = 'pending' | 'mismatch' | 'approved_today' | 'rejected';

export interface PaymentConfig {
  _id: string;
  upiId: string;
  payeeName: string;
  merchantCode: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  ifsc: string;
  branch: string;
  verificationHours: number;
  terms: string[];
}

export interface Application {
  _id: string;
  user: User;
  visaType: VisaType;
  country: Country;
  status: ApplicationStatus;
  formResponses: Record<string, string>;
  adults: number;
  children: number;
  travelDate: string;
  travelEndDate?: string;
  rejectionReason: string;
  adminNotes: string;
  processingReferenceNumber?: string;
  embassyName?: string;
  submissionDate?: string;
  expectedDate?: string;
  paymentAmount: number;
  discountNote?: string;
  /** The promo code the team gave. */
  staffPromo?: string;
  moneyVersion?: number;
  courier?: CourierRequest;
  travellers?: Traveller[];
  parentLink?: ParentLink | null;
  vfsAppointment?: VfsAppointment | null;
  additionalDocs?: AdditionalDocs | null;
  dispatch?: Dispatch | null;
  filledForm?: { formId: string; name: string; sentAt: string; sentByName: string; approvedAt: string | null; correction: string } | null;
  /** The B2B agent who sent this customer, and their percent at that time. */
  agent?: { _id: string; name: string; agentCode?: string } | null;
  agentPct?: number;
  assignedTo?: { _id: string; name: string } | null;
  referenceId: string;
  /** Family group shared with linked child-only orders, e.g. FAM-0193. */
  familyId?: string;
  createdAt: string;
  updatedAt: string;
}

export type ParentRelation = 'father' | 'mother' | 'guardian';

/** One person on the order; the order's referenceId is the family group. */
export interface Traveller {
  ref: string;
  key: string;
  kind: 'adult' | 'child';
  label: string;
  parents: { key: string; relation: ParentRelation }[];
  submission?: Submission;
}

export type SubmissionMode = '' | 'visit_vfs' | 'pravasa';
export interface Submission {
  mode: SubmissionMode;
  biometricsWithin2Years: '' | 'yes' | 'no';
  previousVisaVerified: boolean;
  centre: string;
  reference: string;
  date: string;
  notifiedAt: string | null;
}

/** A child-only order travelling on a parent's earlier application. */
export interface ParentLink {
  application: string;
  ref: string;
  parents: { key: string; relation: ParentRelation }[];
  status: 'ok' | 'broken';
  reason: string;
  checkedAt: string;
}

export interface LinkedParent {
  _id: string;
  referenceId: string;
  status: ApplicationStatus;
  adults: { key: string; label: string; name: string }[];
  passports: Document[];
}

export interface LinkedChild {
  _id: string;
  referenceId: string;
  status: ApplicationStatus;
  children: number;
  parentLink: ParentLink;
}

export interface VfsAppointment {
  centre: string;
  date: string;
  time: string;
  reference: string;
  letterName: string;
  sentAt: string | null;
}

export interface AdditionalDoc {
  _id: string;
  name: string;
  appliesTo: string;
  requirementName: string;
  status: 'requested' | 'uploaded';
  requestedAt: string;
}

export interface AdditionalDocs {
  items: AdditionalDoc[];
  note: string;
  dueDate: string;
  submittedMethod: string;
  submittedRef: string;
  submittedDate: string;
}

export interface Dispatch {
  method: '' | 'courier' | 'pickup' | 'digital';
  courier: string;
  trackingNumber: string;
  dispatchedAt: string | null;
  notifiedAt: string | null;
}

export interface Document {
  _id: string;
  requirementName: string;
  url: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason: string;
  docType?: string;
  extractedData?: Record<string, string>;
  // The answer that made a conditional upload appear, e.g. "Marital Status = Married".
  triggeredBy?: string;
  reviewedAt: string | null;
  createdAt: string;
}

export interface VisaFile {
  _id: string;
  url: string;
}

export type TrashEntityType = 'country' | 'visaType' | 'formPreset' | 'termPreset' | 'contactLead' | 'serviceInquiry' | 'application' | 'user' | 'booking' | 'tour';

export interface TrashItem {
  _id: string;
  entityType: TrashEntityType;
  entityLabel: string;
  label: string;
  sublabel: string;
  originalId: string;
  deletedAt: string;
  /** Days until it is removed for good. */
  daysLeft?: number;
}

export type ActivityAction = 'create' | 'update' | 'delete';

export interface AdminProfile {
  _id: string;
  name: string;
  username: string;
  email: string;
  phone: string;
  isSuperAdmin: boolean;
  roleName: string;
  /** Empty for admins and for roles made before the fixed ones. */
  roleKey?: StaffRoleKey | '';
  permissions: Permissions;
  mustChangePassword: boolean;
  twoFactorEnabled?: boolean;
  /** The team requires 2FA and this account hasn't turned it on yet. */
  twoFactorRequired?: boolean;
  createdAt: string;
}

/** A named set of module permissions (Team & Roles). */
export interface AdminRole {
  _id: string;
  /** Set on the fixed roles. */
  key?: StaffRoleKey;
  name: string;
  description: string;
  permissions: Permissions;
  memberCount: number;
  createdAt: string;
}

/** A staff account as the super admin sees it in Team & Roles. */
export interface TeamMember {
  _id: string;
  name: string;
  username: string;
  email: string;
  phone: string;
  isSuperAdmin: boolean;
  role: { _id: string; name: string } | null;
  roleName: string;
  permissions: Permissions;
  isActive: boolean;
  mustChangePassword: boolean;
  twoFactorEnabled: boolean;
  /** Invited by email and hasn't set a password yet. */
  invitePending: boolean;
  inviteExpired: boolean;
  hasLogin: boolean;
  lastLoginAt: string | null;
  lastActivityAt: string | null;
  /** Failed sign-ins in the last 24 hours. */
  recentFailures: number;
  createdAt: string;
}

export type LoginResult = 'success' | 'wrong_password' | 'wrong_code' | 'unknown_user' | 'locked' | 'disabled';

/** One admin panel sign-in attempt. */
export interface LoginEvent {
  _id: string;
  admin: string | { _id: string; name: string; username: string } | null;
  username: string;
  result: LoginResult;
  ip: string;
  userAgent: string;
  createdAt: string;
}

/** A customer in the chat list: newest message, what waits for an answer, and their trips. */
export interface ChatCustomer {
  _id: string;
  name: string;
  email: string;
  phone: string;
  last: { text: string; by: string; at: string } | null;
  ask: { text: string; at: string } | null;
  trips: { _id: string; referenceId: string; status: ApplicationStatus; country: string }[];
}

export interface EndingPassport {
  id: string;
  name: string;
  expires: string;
  state: 'ended' | 'short' | 'soon';
  trip: { _id: string; referenceId: string; country: string; travelDate: string; needed: string } | null;
  remindedAt: string | null;
  customer: { _id: string; name: string; phone: string };
}

/** Rules, places and questions on a country's page. */
export interface CountryGuide {
  rules: { title: string; text: string }[];
  places: { title: string; list: { code: string; name: string }[]; note: string };
  faqs: CountryFaq[];
}

export interface AdminNotification {
  _id: string;
  title: string;
  message: string;
  type: string;
  application: string | null;
  booking?: string | null;
  /** The application's or booking's number, for grouping. */
  applicationRef?: string;
  /** Set on @mentions; only that member sees it. */
  recipient?: string | null;
  read: boolean;
  createdAt: string;
}

export const ACTION_BADGE = { create: 'success', update: 'info', delete: 'destructive' } as const;

export interface ActivityLog {
  _id: string;
  admin: string | null;
  adminName: string;
  module: string;
  action: ActivityAction;
  entityType: string;
  entityLabel: string;
  /** Before/after values, on entries that recorded them. */
  changes?: { field: string; from: string; to: string }[];
  createdAt: string;
}

export type InquiryService = 'flight' | 'hotel' | 'transport' | 'insurance' | 'forex' | 'b2b_agent' | 'tour';
export type InquiryStatus = 'new' | 'open' | 'awaiting_customer' | 'converted' | 'closed';

/** A request from one of the website's "More Services" forms. */
export interface ServiceInquiry {
  _id: string;
  service: InquiryService;
  name: string;
  email: string;
  phone: string;
  location: string;
  summary: string;
  /** Answers in form order, already formatted for display. */
  details: { key: string; label: string; value: string }[];
  read: boolean;
  status?: InquiryStatus;
  assignedTo?: string | null;
  replies?: InquiryReply[];
  convertedTo?: { user: string; draft?: string; booking?: string; visaName: string; at: string } | null;
  createdAt: string;
}

export interface InquiryReply { body: string; channel: 'whatsapp' | 'email' | 'both'; by: string; at: string }
export interface ReplyTemplate { _id?: string; title: string; body: string }

export interface ContactLead {
  _id: string;
  name: string;
  email: string;
  phone: string;
  message: string;
  read: boolean;
  status?: InquiryStatus;
  assignedTo?: string | null;
  replies?: InquiryReply[];
  convertedTo?: { user: string; draft?: string; booking?: string; visaName: string; at: string } | null;
  createdAt: string;
}
