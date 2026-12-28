import { formatDate } from '@/lib/utils';
import type { Application, ApplicationStatus, Document } from '@/types';

export type StepId = 'documents' | 'approval' | 'centre' | 'embassy' | 'sending' | 'done';

const STEPS: { id: StepId; name: string; statuses: ApplicationStatus[] }[] = [
  { id: 'documents', name: 'Documents', statuses: ['submitted', 'payment_pending', 'payment_completed', 'documents_under_review'] },
  { id: 'approval', name: 'Customer approval', statuses: ['documents_approved', 'form_approval'] },
  { id: 'centre', name: 'Visa centre', statuses: [] },
  { id: 'embassy', name: 'With the embassy', statuses: ['visa_processing', 'embassy_review'] },
  { id: 'sending', name: 'Ready to send', statuses: ['visa_approved'] },
  { id: 'done', name: 'Delivered', statuses: ['visa_delivered'] },
];

export const isElectronic = (app: Application) => /\be[-_ ]?visa|arrival/i.test(app.visaType?.visaSubType || '');

/** Someone has to go to the visa centre: not for e-visas, nor when we submit for every traveller. */
const needsVisit = (app: Application) =>
  !isElectronic(app) && !(app.travellers?.length && app.travellers.every((t) => t.submission?.mode === 'pravasa'));

const saidYes = (app: Application) => app.status === 'form_approval' && !!app.filledForm?.approvedAt;

export const stepsOf = (app: Application) => STEPS.filter((s) => s.id !== 'centre' || needsVisit(app));

/** How many steps are finished; the step with this number is the one now. */
export function stepNow(app: Application) {
  const steps = stepsOf(app);
  if (app.status === 'visa_delivered') return steps.length;
  if (app.status === 'visa_rejected') return steps.findIndex((s) => s.id === 'embassy');
  const i = steps.findIndex((s) => s.statuses.includes(app.status));
  return saidYes(app) ? i + 1 : i;
}

export type JobAction = 'check' | 'form' | 'waiting' | 'visit' | 'submit' | 'answer' | 'deliver';
export interface Job { task: string; help: string; action?: JobAction }

const papers = (n: number) => `${n} ${n === 1 ? 'paper' : 'papers'}`;

/** The one next thing to do on an application. */
export function staffJob(app: Application, documents: Document[]): Job {
  switch (app.status) {
    case 'visa_rejected': return { task: 'Refused', help: app.rejectionReason || 'The customer was told.' };
    case 'visa_delivered': return { task: 'Delivered', help: 'Nothing left to do.' };
    case 'visa_approved': return isElectronic(app)
      ? { task: 'Send the visa', help: 'Add the visa file. The customer can open it at once.', action: 'deliver' }
      : { task: 'Send the visa and passport', help: 'Write the courier under Dispatch, then add the visa copy.', action: 'deliver' };
    case 'visa_processing':
    case 'embassy_review': return { task: 'With the embassy', help: 'Press Approved or Refused when the answer comes.', action: 'answer' };
  }

  const check = documents.filter((d) => d.status === 'pending').length;
  if (check) return { task: `Check ${papers(check)}`, help: 'Approve or reject each new paper.', action: 'check' };
  const left = documents.filter((d) => d.status === 'rejected').length;
  if (left) return { task: `Waiting for ${papers(left)}`, help: 'The customer was asked to send this again.' };

  if (saidYes(app)) {
    const visit = app.vfsAppointment?.date ? app.vfsAppointment : null;
    if (needsVisit(app) && !visit) return { task: 'Book the visit', help: 'The customer said yes to the form. Book the visa centre and send them the date.', action: 'visit' };
    return { task: 'Submit the file', help: visit ? `Visit: ${formatDate(visit.date)}, ${visit.time}.` : 'The customer said yes to the form.', action: 'submit' };
  }
  if (app.status === 'form_approval') return { task: 'Waiting for customer approval', help: 'We submit only after the customer says yes.', action: 'waiting' };
  return app.filledForm?.correction
    ? { task: 'Correct the form', help: `The customer says: ${app.filledForm.correction}`, action: 'form' }
    : { task: 'Send the form', help: `${documents.length ? 'Every paper is approved. ' : ''}Add the filled form for the customer to read.`, action: 'form' };
}
