'use client';
import { useRef } from 'react';
import { AlertTriangle, Check, ExternalLink, Loader2, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { staffJob, stepNow, stepsOf } from '@/lib/caseSteps';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { Application, ApplicationStatus, Document } from '@/types';

/** The steps of the application across the top of the page. */
export function StepList({ application }: { application: Application }) {
  const at = stepNow(application);
  const refused = application.status === 'visa_rejected';
  return (
    <ol className="mb-6 flex gap-2 overflow-x-auto pb-1">
      {stepsOf(application).map((step, i) => {
        const now = i === at;
        return (
          <li key={step.id} aria-current={now ? 'step' : undefined}
            className={cn('flex min-w-max flex-1 items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold',
              now ? (refused ? 'border-destructive bg-destructive text-destructive-foreground' : 'border-primary bg-primary text-primary-foreground')
                : i < at ? 'border-border bg-muted text-foreground' : 'border-border text-muted-foreground')}>
            {i < at ? <Check className="h-4 w-4 text-success" aria-label="Done" /> : now && refused ? <X className="h-4 w-4" aria-hidden /> : <span aria-hidden>{i + 1}</span>}
            {now && refused ? 'Refused' : step.name}
          </li>
        );
      })}
    </ol>
  );
}

const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

/** The one next job, with its button. */
export function NextJob({ application, documents, unpaid, formUrl, visaUrl, busy, onForm, onVisa, onMove }: {
  application: Application; documents: Document[]; unpaid: boolean; formUrl: string; visaUrl?: string; busy: boolean;
  onForm: (file: File) => void; onVisa: (file: File) => void; onMove: (to: ApplicationStatus) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const job = staffJob(application, documents);
  const form = application.filledForm;
  const forVisa = job.action === 'deliver';
  const upload = (label: string, variant: 'default' | 'outline' = 'default') => (
    <Button className="w-full" variant={variant} disabled={busy} onClick={() => picker.current?.click()}>
      {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}{label}
    </Button>
  );

  return (
    <Card className="border-primary/40">
      <CardContent className="space-y-3 p-5">
        <div aria-live="polite">
          <p className="text-xs font-semibold text-muted-foreground">Next job</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-foreground">{job.task}</h2>
          <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{job.help}</p>
        </div>
        {unpaid && (
          <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />{formatCurrency(application.paymentAmount)} is not paid yet.
          </p>
        )}

        <input ref={picker} type="file" className="hidden" aria-label={forVisa ? 'Visa file' : 'Filled form'}
          accept={forVisa ? '.pdf' : '.pdf,.jpg,.jpeg,.png'}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) (forVisa ? onVisa : onForm)(file);
          }} />
        {job.action === 'check' && <Button className="w-full" onClick={() => scrollTo('papers')}>Check papers</Button>}
        {job.action === 'form' && upload(form?.correction ? 'Send the corrected form' : 'Send the form')}
        {job.action === 'waiting' && upload('Send another form', 'outline')}
        {job.action === 'visit' && <Button className="w-full" onClick={() => scrollTo('visit')}>Book the visit</Button>}
        {job.action === 'submit' && <Button className="w-full" onClick={() => onMove('visa_processing')}>Submitted</Button>}
        {job.action === 'answer' && (
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => onMove('visa_approved')}>Approved</Button>
            <Button className="flex-1" variant="outline" onClick={() => onMove('visa_rejected')}>Refused</Button>
          </div>
        )}
        {forVisa && upload('Send the visa file')}

        {(formUrl || visaUrl) && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {form && formUrl && (
              <a href={formUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                <ExternalLink className="h-3 w-3" />Filled form, {form.approvedAt ? `approved ${formatDate(form.approvedAt)}` : `sent ${formatDate(form.sentAt)}`}
              </a>
            )}
            {visaUrl && (
              <a href={visaUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                <ExternalLink className="h-3 w-3" />Visa file
              </a>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
