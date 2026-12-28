'use client';
import { useState } from 'react';
import { ExternalLink, Loader2 } from 'lucide-react';
import { toast } from '@/components/ui/use-toast';
import { answerFilledForm } from '@/lib/api';

/** The customer reads the filled form, then says yes or tells what is wrong. */
export default function FormAnswer({ applicationId, formId, href, onDone }: {
  applicationId: string; formId: string; href: string; onDone: () => void;
}) {
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const answer = async (ok: boolean) => {
    setBusy(true);
    try {
      const r = await answerFilledForm(applicationId, { ok, formId, correction: ok ? undefined : wrong?.trim() });
      toast({ title: r.data.message, variant: 'success' });
    } catch (err: any) {
      toast({ title: 'Could not save your answer', description: err.response?.data?.message || 'Please try again.', variant: 'destructive' });
    } finally {
      onDone();
      setBusy(false);
    }
  };

  return (
    <div className="mt-6 max-w-xl">
      <a href={href} target="_blank" rel="noopener noreferrer" className="btn-key btn-key-line w-full sm:w-auto">
        <ExternalLink className="h-4 w-4" aria-hidden />Read my form
      </a>
      {wrong === null ? (
        <div className="mt-4 flex flex-col items-start gap-x-5 gap-y-2 sm:flex-row sm:items-center">
          <button type="button" className="btn-key w-full sm:w-auto" disabled={busy} onClick={() => answer(true)}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}Yes, everything is correct
          </button>
          <button type="button" className="min-h-[44px] font-semibold underline underline-offset-4" disabled={busy} onClick={() => setWrong('')}>Something is wrong</button>
        </div>
      ) : (
        <form className="mt-4" onSubmit={(e) => { e.preventDefault(); answer(false); }}>
          <label htmlFor="form-wrong" className="mb-2 block font-semibold">What should we correct?</label>
          <textarea id="form-wrong" autoFocus required maxLength={500} rows={3} value={wrong} onChange={(e) => setWrong(e.target.value)}
            className="w-full rounded-[14px] border border-white/40 bg-white p-3.5 text-base text-brand-950" />
          <div className="mt-3 flex flex-wrap items-center gap-5">
            <button className="btn-key" disabled={busy || !wrong.trim()}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Send to the team</button>
            <button type="button" className="min-h-[44px] font-semibold underline underline-offset-4" onClick={() => setWrong(null)}>Back</button>
          </div>
        </form>
      )}
    </div>
  );
}
