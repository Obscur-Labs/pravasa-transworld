import { Building2, Check, FileText, Landmark, PartyPopper, PenLine, Send, X } from 'lucide-react';
import { isRefused, stepNow, stepTimes, stepsOf } from '@/lib/caseSteps';
import type { StepId } from '@/lib/caseSteps';
import { cn, formatDateTimeIST } from '@/lib/utils';
import type { Application } from '@/types';

const ICONS: Record<StepId, typeof FileText> = {
  documents: FileText, approval: PenLine, centre: Building2, embassy: Landmark, sending: Send, done: PartyPopper,
};

interface RoadStep { id: string; name: string; icon: typeof FileText; time?: string }

/** Steps across on a wide screen, down on a phone. */
export function Road({ steps, at, refused = false, className }: { steps: RoadStep[]; at: number; refused?: boolean; className?: string }) {
  return (
    <ol className={cn('grid grid-cols-1 rounded-[20px] border-t-4 bg-white p-5 shadow-[0_18px_44px_rgb(11_11_13/.16)] md:auto-cols-fr md:grid-flow-col md:grid-cols-none md:px-3', refused ? 'border-red-600' : 'border-brand-600', className)}>
      {steps.map((step, i) => {
        const done = i < at;
        const now = i === at;
        const Icon = done ? Check : now && refused ? X : step.icon;
        return (
          <li key={step.id} aria-current={now ? 'step' : undefined}
            className="relative flex items-center gap-3.5 pb-4 last:pb-0 md:flex-col md:gap-2.5 md:px-1.5 md:pb-0 md:text-center">
            {i < steps.length - 1 && (
              <span aria-hidden className={cn('absolute bottom-0 left-[19px] top-10 w-0.5 md:bottom-auto md:left-[calc(50%+30px)] md:right-[calc(-50%+30px)] md:top-[23px] md:h-0.5 md:w-auto', done ? 'bg-brand-950' : 'bg-slate-200')} />
            )}
            <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full md:h-12 md:w-12',
              done ? 'bg-brand-950 text-white' : now ? (refused ? 'bg-red-600 text-white' : 'bg-brand-600 text-white') : 'bg-slate-100 text-slate-500')}>
              <Icon className="h-5 w-5" aria-hidden />
            </span>
            <span className={cn('leading-tight', now ? 'font-extrabold text-brand-950' : done ? 'font-semibold text-brand-950' : 'font-semibold text-slate-500')}>
              {now && refused ? 'Refused' : step.name}
              {done && <span className="sr-only"> (done)</span>}
              {(done || now) && step.time && <span className="mt-1 block text-xs font-medium text-slate-500">{formatDateTimeIST(step.time)}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** The steps of one visa. */
export default function StepRoad({ app, times = false, className }: { app: Application; times?: boolean; className?: string }) {
  const reached = stepTimes(app);
  return <Road at={stepNow(app)} refused={isRefused(app)} className={className}
    steps={stepsOf(app).map((s, i) => ({ ...s, icon: ICONS[s.id], time: times ? reached[i] : undefined }))} />;
}
