import mongoose, { Document, Schema } from 'mongoose';
import { encryptionPlugin } from '../plugins/encryptionPlugin';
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

// Pipeline order. The customer may pay at any time; once every document is approved they
// read the filled form, and their yes sends the file to the embassy.
export const APPLICATION_STATUSES: ApplicationStatus[] = [
  'submitted',
  'payment_pending',
  'payment_completed',
  'documents_under_review',
  'documents_approved',
  'form_approval',
  'visa_processing',
  'embassy_review',
  'visa_approved',
  'visa_rejected',
  'visa_delivered',
];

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

// The steps the customer sees, matching lib/caseSteps.ts in the user portal.
const PIPELINE: { label: string; statuses: ApplicationStatus[] }[] = [
  { label: 'Documents', statuses: ['submitted', 'payment_pending', 'payment_completed', 'documents_under_review'] },
  { label: 'Your approval', statuses: ['documents_approved', 'form_approval'] },
  { label: 'With the embassy', statuses: ['visa_processing', 'embassy_review'] },
  { label: 'Sending to you', statuses: ['visa_approved'] },
  { label: 'Done', statuses: ['visa_delivered'] },
];

const STATUS_MESSAGES: Record<ApplicationStatus, string> = {
  submitted: 'We have your application. Our team will check your documents next.',
  payment_pending: 'We are waiting for your payment.',
  payment_completed: 'Your payment is verified. Our team will check your documents next.',
  documents_under_review: 'Our team is checking your documents.',
  documents_approved: 'Your documents are approved. We are filling your form, and you will read it next.',
  form_approval: 'Your form is filled. Please read it and tell us if everything is correct. We send it only after you say yes.',
  visa_processing: 'Your application has been sent to the embassy.',
  embassy_review: 'The embassy is reviewing your application.',
  visa_approved: 'Your visa is approved. We will send it to you shortly.',
  visa_rejected: 'The embassy did not approve this visa. Our team will contact you about next steps.',
  visa_delivered: 'Your visa has been delivered. Have a great trip!',
};

/** Customer wording for a status: the step it belongs to plus a one-line explanation. */
export function customerStatus(status: ApplicationStatus) {
  return {
    stage: PIPELINE.find((s) => s.statuses.includes(status))?.label || '',
    label: STATUS_LABELS[status] || status,
    message: STATUS_MESSAGES[status] || '',
  };
}

// Some missions want original papers in hand rather than scans. When the admin asks
// for them, the applicant ships the documents and reports the consignment back. The
// whole exchange sits outside the main flow, nothing here ever blocks an application.
export interface ICourierRequest {
  requested: boolean;
  instructions: string;
  address: string;
  requestedAt: Date | null;
  trackingNumber: string;
  phone: string;
  // When the applicant expects the shipment to land, so the office knows what to watch
  // for. Their estimate, not a commitment, receivedAt is what actually happened.
  expectedDate: string;
  submittedAt: Date | null;
  receivedAt: Date | null;
}

export type ParentRelation = 'father' | 'mother' | 'guardian';
export const PARENT_RELATIONS: ParentRelation[] = ['father', 'mother', 'guardian'];

// How a traveller gets to the embassy: they visit VFS for biometrics, or Pravasa submits
// for them because their fingerprints are still reusable (Schengen: taken within 2 years).
export type SubmissionMode = '' | 'visit_vfs' | 'pravasa';
export interface ISubmission {
  mode: SubmissionMode;
  biometricsWithin2Years: '' | 'yes' | 'no';
  previousVisaVerified: boolean;
  centre: string;
  reference: string;
  date: string;
  notifiedAt: Date | null;
}

// One person on the order. The order's referenceId is the family group; each traveller
// gets its own ID under it. Names stay in the encrypted formResponses, never here.
export interface ITraveller {
  ref: string;
  key: string;
  kind: 'adult' | 'child';
  label: string;
  // Only on children: the adults on the same order who are this child's parents or guardian.
  parents: { key: string; relation: ParentRelation }[];
  submission?: ISubmission;
}

// A child-only order travels on a parent's earlier application. `parents` are adult
// traveller keys on that application. A rejected or removed parent breaks the link.
export interface IParentLink {
  application: mongoose.Types.ObjectId;
  ref: string;
  parents: { key: string; relation: ParentRelation }[];
  status: 'ok' | 'broken';
  reason: string;
  checkedAt: Date;
}

export interface IVfsAppointment {
  centre: string;
  date: string;
  time: string;
  reference: string;
  letterUrl: string;
  letterPublicId: string;
  letterName: string;
  sentAt: Date | null;
}

// Documents the embassy asks for after biometrics. The customer uploads each one under
// `requirementName`; the team then marks the set as handed to VFS / the embassy.
export interface IAdditionalDoc {
  _id?: mongoose.Types.ObjectId;
  name: string;
  appliesTo: string;
  requirementName: string;
  status: 'requested' | 'uploaded';
  requestedAt: Date;
}
export interface IAdditionalDocs {
  items: IAdditionalDoc[];
  note: string;
  dueDate: string;
  submittedMethod: string;
  submittedRef: string;
  submittedDate: string;
}

export interface IDispatch {
  method: '' | 'courier' | 'pickup' | 'digital';
  courier: string;
  trackingNumber: string;
  dispatchedAt: Date | null;
  notifiedAt: Date | null;
}

/** The filled visa form the customer reads before it goes to the embassy. */
export interface IFilledForm {
  /** Changes with every upload, so an answer always belongs to the form the customer read. */
  formId: string;
  url: string;
  publicId: string;
  name: string;
  sentAt: Date;
  sentByName: string;
  approvedAt: Date | null;
  /** What the customer asked us to correct. */
  correction: string;
}

export interface IApplication extends Document {
  user: mongoose.Types.ObjectId;
  visaType: mongoose.Types.ObjectId;
  country: mongoose.Types.ObjectId;
  status: ApplicationStatus;
  /** Every status the order has been in, with when it got there; drives the customer tracker. */
  statusHistory: { status: ApplicationStatus; at: Date }[];
  formResponses: Map<string, string>;
  adults: number;
  children: number;
  travelDate: string;
  travelEndDate: string;
  rejectionReason: string;
  adminNotes: string;
  processingReferenceNumber: string;
  embassyName: string;
  submissionDate: string;
  expectedDate: string;
  paymentAmount: number;
  // Per-traveler pricing snapshot at submission time, so receipts stay accurate even if
  // the visa type's price is edited later. base = visa fee, vfs = VFS fee, fee = service fee.
  adultBase: number;
  adultVfs: number;
  adultFee: number;
  childBase: number;
  childVfs: number;
  childFee: number;
  // 18% GST on the pre-GST subtotal, included in paymentAmount. 0 on legacy applications
  // created before GST was added on top (their paymentAmount has no GST component).
  gstAmount: number;
  // Which price list the applicant was charged from, fixed at submission. Admin-only.
  pricingTier: 'individual' | 'corporate' | 'b2b_agent';
  // Snapshot of the visa terms the applicant ticked at submission, so the record of
  // what was agreed to survives later edits to the visa type's terms.
  acceptedTerms: { text: string; required: boolean }[];
  courier: ICourierRequest;
  travellers: ITraveller[];
  parentLink: IParentLink | null;
  vfsAppointment: IVfsAppointment | null;
  additionalDocs: IAdditionalDocs | null;
  dispatch: IDispatch | null;
  filledForm: IFilledForm | null;
  /** Discount from staff on the whole price; promo discounts live on the payments. */
  discount: number;
  discountNote: string;
  discountAt: Date | null;
  /** Promo code staff used for the discount. */
  staffPromo?: string;
  /** Agent who sent this customer, and their commission percent on that day. Only for staff. */
  agent?: mongoose.Types.ObjectId | null;
  agentPct?: number;
  /** Goes up with every change to the money, so two people cannot save over each other. */
  moneyVersion: number;
  /** Staff chose to send the file before it was paid, so the payment stays open. */
  startedUnpaid: boolean;
  /** Team member handling it. */
  assignedTo: mongoose.Types.ObjectId | null;
  referenceId: string;
  /** Family group (FAM-0193) shared with linked child-only orders; groups the processing board. */
  familyId?: string;
  createdAt: Date;
  updatedAt: Date;
}

/** A cleared courier exchange, also the shape applications created before this existed get. */
export const EMPTY_COURIER: ICourierRequest = {
  requested: false, instructions: '', address: '', requestedAt: null,
  trackingNumber: '', phone: '', expectedDate: '', submittedAt: null, receivedAt: null,
};

const CourierSchema = new Schema<ICourierRequest>(
  {
    requested: { type: Boolean, default: false },
    instructions: { type: String, default: '' },
    address: { type: String, default: '' },
    requestedAt: { type: Date, default: null },
    trackingNumber: { type: String, default: '' },
    phone: { type: String, default: '' },
    expectedDate: { type: String, default: '' },
    submittedAt: { type: Date, default: null },
    receivedAt: { type: Date, default: null },
  },
  { _id: false }
);

const ParentRefSchema = new Schema(
  { key: { type: String, required: true }, relation: { type: String, enum: PARENT_RELATIONS, required: true } },
  { _id: false }
);

const SubmissionSchema = new Schema<ISubmission>(
  {
    mode: { type: String, enum: ['', 'visit_vfs', 'pravasa'], default: '' },
    biometricsWithin2Years: { type: String, enum: ['', 'yes', 'no'], default: '' },
    previousVisaVerified: { type: Boolean, default: false },
    centre: { type: String, default: '' },
    reference: { type: String, default: '' },
    date: { type: String, default: '' },
    notifiedAt: { type: Date, default: null },
  },
  { _id: false }
);

const TravellerSchema = new Schema<ITraveller>(
  {
    ref: { type: String, required: true },
    key: { type: String, required: true },
    kind: { type: String, enum: ['adult', 'child'], required: true },
    label: { type: String, default: '' },
    parents: { type: [ParentRefSchema], default: [] },
    submission: { type: SubmissionSchema, default: undefined },
  },
  { _id: false }
);

const ParentLinkSchema = new Schema<IParentLink>(
  {
    application: { type: Schema.Types.ObjectId, ref: 'Application', required: true },
    ref: { type: String, default: '' },
    parents: { type: [ParentRefSchema], default: [] },
    status: { type: String, enum: ['ok', 'broken'], default: 'ok' },
    reason: { type: String, default: '' },
    checkedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const VfsAppointmentSchema = new Schema<IVfsAppointment>(
  {
    centre: { type: String, default: '' },
    date: { type: String, default: '' },
    time: { type: String, default: '' },
    reference: { type: String, default: '' },
    letterUrl: { type: String, default: '' },
    letterPublicId: { type: String, default: '' },
    letterName: { type: String, default: '' },
    sentAt: { type: Date, default: null },
  },
  { _id: false }
);

const AdditionalDocsSchema = new Schema<IAdditionalDocs>(
  {
    items: [{
      name: { type: String, required: true },
      appliesTo: { type: String, default: 'All' },
      requirementName: { type: String, required: true },
      status: { type: String, enum: ['requested', 'uploaded'], default: 'requested' },
      requestedAt: { type: Date, default: Date.now },
    }],
    note: { type: String, default: '' },
    dueDate: { type: String, default: '' },
    submittedMethod: { type: String, default: '' },
    submittedRef: { type: String, default: '' },
    submittedDate: { type: String, default: '' },
  },
  { _id: false }
);

const DispatchSchema = new Schema<IDispatch>(
  {
    method: { type: String, enum: ['', 'courier', 'pickup', 'digital'], default: '' },
    courier: { type: String, default: '' },
    trackingNumber: { type: String, default: '' },
    dispatchedAt: { type: Date, default: null },
    notifiedAt: { type: Date, default: null },
  },
  { _id: false }
);

const FilledFormSchema = new Schema<IFilledForm>(
  {
    formId: { type: String, required: true },
    url: { type: String, required: true },
    publicId: { type: String, default: '' },
    name: { type: String, default: '' },
    sentAt: { type: Date, default: Date.now },
    sentByName: { type: String, default: '' },
    approvedAt: { type: Date, default: null },
    correction: { type: String, default: '' },
  },
  { _id: false }
);

const ApplicationSchema = new Schema<IApplication>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    visaType: { type: Schema.Types.ObjectId, ref: 'VisaType', required: true },
    country: { type: Schema.Types.ObjectId, ref: 'Country', required: true },
    status: {
      type: String,
      enum: APPLICATION_STATUSES,
      default: 'submitted',
    },
    statusHistory: {
      type: [{ _id: false, status: { type: String, enum: APPLICATION_STATUSES }, at: { type: Date, default: Date.now } }],
      default: [],
    },
    formResponses: { type: Map, of: String, default: {} },
    // 0 only on a child-only order linked to a parent's application.
    adults: { type: Number, default: 1, min: 0 },
    children: { type: Number, default: 0, min: 0 },
    travelDate: { type: String, default: '' },
    travelEndDate: { type: String, default: '' },
    rejectionReason: { type: String, default: '' },
    adminNotes: { type: String, default: '' },
    processingReferenceNumber: { type: String, default: '' },
    embassyName: { type: String, default: '' },
    submissionDate: { type: String, default: '' },
    expectedDate: { type: String, default: '' },
    paymentAmount: { type: Number, default: 0 },
    adultBase: { type: Number, default: 0 },
    adultVfs: { type: Number, default: 0 },
    adultFee: { type: Number, default: 0 },
    childBase: { type: Number, default: 0 },
    childVfs: { type: Number, default: 0 },
    childFee: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    // select: false keeps it out of every customer response; admin reads ask for +pricingTier.
    pricingTier: { type: String, enum: ['individual', 'corporate', 'b2b_agent'], default: 'individual', select: false },
    acceptedTerms: [{ text: { type: String }, required: { type: Boolean, default: false }, _id: false }],
    courier: { type: CourierSchema, default: () => ({}) },
    travellers: { type: [TravellerSchema], default: [] },
    parentLink: { type: ParentLinkSchema, default: null },
    vfsAppointment: { type: VfsAppointmentSchema, default: null },
    additionalDocs: { type: AdditionalDocsSchema, default: null },
    dispatch: { type: DispatchSchema, default: null },
    filledForm: { type: FilledFormSchema, default: null },
    discount: { type: Number, default: 0, min: 0 },
    // Staff only, so customer responses never carry it.
    discountNote: { type: String, default: '', select: false },
    discountAt: { type: Date, default: null },
    staffPromo: { type: String, select: false },
    agent: { type: Schema.Types.ObjectId, ref: 'User', select: false },
    agentPct: { type: Number, select: false },
    moneyVersion: { type: Number, default: 0 },
    startedUnpaid: { type: Boolean, default: false },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'Admin', default: null, index: true },
    referenceId: { type: String, unique: true },
    familyId: { type: String, index: true },
  },
  { timestamps: true }
);

ApplicationSchema.index({ 'parentLink.application': 1 });

ApplicationSchema.plugin(encryptionPlugin, { fields: ['formResponses'] });

ApplicationSchema.pre('save', function (next) {
  if (!this.referenceId) {
    const num = String(Math.floor(10000 + Math.random() * 90000));
    this.referenceId = `PRS-UNI-${num}`;
  }
  if (this.isNew || this.isModified('status')) this.statusHistory.push({ status: this.status, at: new Date() });
  next();
});

export default mongoose.model<IApplication>('Application', ApplicationSchema);
