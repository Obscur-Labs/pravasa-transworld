import { formatDate } from '@/lib/utils';
import { STATUS_LABELS } from '@/types';
import type { Application, ApplicationStatus, Document } from '@/types';

export type StepId = 'documents' | 'approval' | 'centre' | 'embassy' | 'sending' | 'done';

const STEPS: { id: StepId; name: string; statuses: ApplicationStatus[] }[] = [
  { id: 'documents', name: 'Documents', statuses: ['submitted', 'payment_pending', 'payment_completed', 'documents_under_review'] },
  { id: 'approval', name: 'Your approval', statuses: ['documents_approved', 'form_approval'] },
  { id: 'centre', name: 'Visa centre visit', statuses: [] },
  { id: 'embassy', name: 'With the embassy', statuses: ['visa_processing', 'embassy_review'] },
  { id: 'sending', name: 'Sending to you', statuses: ['visa_approved'] },
  { id: 'done', name: 'Done', statuses: ['visa_delivered'] },
];

/** Someone has to go to the visa centre: not for e-visas, nor when we submit for every traveller. */
const needsVisit = (app: Application) =>
  !/\be[-_ ]?visa|arrival/i.test(app.visaType?.visaSubType || '')
  && !(app.travellers?.length && app.travellers.every((t) => t.submission?.mode === 'pravasa'));

const saidYes = (app: Application) => app.status === 'form_approval' && !!app.filledForm?.approvedAt;

export const isRefused = (app: Application) => app.status === 'visa_rejected';

export const stepsOf = (app: Application) => STEPS.filter((s) => s.id !== 'centre' || needsVisit(app));

/** How many steps are finished; the step with this number is the one now. */
export function stepNow(app: Application) {
  const steps = stepsOf(app);
  if (app.status === 'visa_delivered') return steps.length;
  if (isRefused(app)) return steps.findIndex((s) => s.id === 'embassy');
  const i = steps.findIndex((s) => s.statuses.includes(app.status));
  return saidYes(app) ? i + 1 : i;
}

/** When the application first reached each step; the first falls back to the order date. */
export const stepTimes = (app: Application) => stepsOf(app).map((step, i) => {
  if (step.id === 'centre') return app.filledForm?.approvedAt || '';
  const hit = app.statusHistory?.find((h) => step.statuses.includes(h.status));
  return hit?.at || (i === 0 ? app.createdAt : '');
});

export const statusLabel = (app: Application) => (saidYes(app) ? 'Form approved' : STATUS_LABELS[app.status]);

const papers = (n: number) => `${n} ${n === 1 ? 'paper' : 'papers'}`;

/** The big line on the application page and what it means for the customer. */
export function customerView(app: Application, documents: Document[]): { title: string; say: string } {
  if (isRefused(app)) return { title: 'Your visa was refused', say: app.rejectionReason || 'Our team will contact you about the next steps.' };
  if (app.status === 'visa_delivered') return { title: 'Your visa is ready', say: 'Have a lovely trip!' };
  if (app.status === 'visa_approved') return { title: 'Approved', say: 'Good news! We are sending your visa now.' };

  const again = documents.filter((d) => d.status === 'rejected').length;
  if (again) return { title: `${papers(again)} to send again`, say: 'Add them below. We check them as they come.' };
  const asked = app.additionalDocs?.items.filter((i) => i.status === 'requested').length || 0;
  if (asked) return { title: `${papers(asked)} more needed`, say: 'The embassy asked for this. Add it below.' };

  const visit = app.vfsAppointment?.sentAt ? app.vfsAppointment : null;
  if (saidYes(app)) {
    if (!needsVisit(app)) return { title: 'Sending your form', say: 'Thank you for your yes. We are sending it to the embassy.' };
    return visit
      ? { title: 'Your visit is booked', say: `${formatDate(visit.date)}, ${visit.time}. Carry your passport and original papers.` }
      : { title: 'Booking your visit', say: 'We are finding a date at the visa centre.' };
  }
  if (app.status === 'form_approval') return { title: 'Please read your form', say: 'We send it only after you say yes.' };
  if (['visa_processing', 'embassy_review'].includes(app.status)) return { title: 'With the embassy', say: 'Nothing to do now. We will show the answer here.' };

  if (!documents.length && app.status !== 'documents_approved') return { title: 'We have your application', say: 'Our team is looking at it now.' };
  if (documents.some((d) => d.status === 'pending')) return { title: 'Checking your papers', say: 'Got them. Our team is checking them now.' };
  return app.filledForm?.correction && app.status === 'documents_approved'
    ? { title: 'Correcting your form', say: 'We send you the new form to read as soon as it is ready.' }
    : { title: 'Filling your form', say: 'Every paper is approved. Next, you will read your form.' };
}
