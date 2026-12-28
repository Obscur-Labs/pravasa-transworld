'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown, Loader2, Lock } from 'lucide-react';

export interface FileLine { name: string; value: string; state: 'done' | 'now' | ''; onClick?: () => void }
export interface TravellerTab { key: string; name: string; state: 'done' | 'now' | 'open' | 'locked'; onClick: () => void }

/** The big blue button that moves the form on. small: what comes next, or what is missing. */
export function GoButton({ children, small, busy, onClick }: { children: React.ReactNode; small?: string; busy?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={busy}
      className="group flex min-h-[64px] w-full items-center justify-between gap-4 rounded-full bg-brand-600 pl-6 pr-2.5 text-left text-white transition-colors hover:bg-brand-950 disabled:opacity-70">
      <span className="min-w-0 leading-tight"><b className="block text-[17px]">{children}</b>{small && <small className="block truncate text-sm">{small}</small>}</span>
      <i className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-brand-600">
        {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <ArrowRight className="h-5 w-5" aria-hidden />}
      </i>
    </button>
  );
}

/**
 * The black file that fills itself while the customer answers. Finished lines open their question again.
 * On phones it stays folded, so the question is on the first screen.
 */
function VisaFileCard({ head, code, lines, total, totalNote }: { head: string; code: string; lines: FileLine[]; total: string; totalNote: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section aria-label="Your visa file" className="overflow-hidden rounded-[22px] bg-brand-950 text-white shadow-[0_14px_30px_-12px_rgb(11_11_13/.5)]">
      <div className="hidden justify-between gap-3 border-b border-dashed border-white/25 px-5 py-3 text-sm font-semibold text-white/70 lg:flex"><span>{head}</span><span className="truncate">{code}</span></div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-[56px] w-full items-center gap-3 px-5 text-left lg:hidden">
        <span className="min-w-0 flex-1 leading-tight"><b className="block truncate">{code}</b><small className="text-[13px] text-white/65">{head}</small></span>
        <b className="text-xl font-extrabold tabular-nums">{total}</b>
        <ChevronDown className={`h-5 w-5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      <ul className={`${open ? 'border-t border-dashed border-white/25' : 'hidden'} lg:block lg:border-0`}>
        {lines.map((l) => (
          <li key={l.name}>
            <button type="button" disabled={!l.onClick} onClick={l.onClick} aria-current={l.state === 'now' ? 'step' : undefined}
              className={`grid min-h-[42px] w-full grid-cols-[92px_minmax(0,1fr)_22px] items-center gap-2.5 border-b border-white/10 px-5 text-left enabled:hover:bg-white/10 ${l.state === 'now' ? 'bg-brand-600/25 shadow-[inset_3px_0_0_#6D84FF]' : ''}`}>
              <span className={`text-sm ${l.state === 'now' ? 'text-brand-200' : 'text-white/65'}`}>{l.name}</span>
              <b className="truncate">{l.value || <span className="text-white/40">...</span>}</b>
              {l.state === 'done' && <i className="grid h-[22px] w-[22px] place-items-center rounded-full bg-green-700"><Check className="h-3.5 w-3.5" aria-label="Done" /></i>}
            </button>
          </li>
        ))}
      </ul>
      <div className={`${open ? 'flex' : 'hidden'} items-baseline justify-between gap-3 px-5 py-3.5 lg:flex`} aria-live="polite">
        <small className="text-[13px] text-white/65">{totalNote}</small>
        <b className="text-[26px] font-extrabold tracking-tight tabular-nums">{total}</b>
      </div>
    </section>
  );
}

/**
 * One question of the application on one screen, with the visa file beside it (above it on phones).
 * id changes with every screen, so the page scrolls up and the new question is read out.
 */
export default function ApplySheet({ id, title, why, tabs = [], bars, back, action, alt, file, children }: {
  id: string; title: string; why?: string; tabs?: TravellerTab[]; bars?: { at: number; of: number; label: string };
  back: () => void; action: React.ReactNode; alt?: React.ReactNode; file: React.ComponentProps<typeof VisaFileCard>; children: React.ReactNode;
}) {
  const head = useRef<HTMLHeadingElement>(null);
  const shown = useRef(id);
  useEffect(() => {
    if (shown.current === id) return;
    shown.current = id;
    window.scrollTo({ top: 0, behavior: 'instant' });
    head.current?.focus({ preventScroll: true });
  }, [id]);

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10">
      <aside className="lg:sticky lg:top-[92px] lg:order-last"><VisaFileCard {...file} /></aside>
      <div className="min-w-0">
        {tabs.length > 1 && (
          <nav aria-label="Travellers" className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
            {tabs.map((t) => (
              <button key={t.key} type="button" onClick={t.onClick} disabled={t.state === 'locked'} aria-current={t.state === 'now' ? 'step' : undefined}
                className="chip shrink-0 aria-[current]:border-brand-950 aria-[current]:bg-brand-950 aria-[current]:text-white disabled:bg-slate-50 disabled:text-slate-500">
                {t.state === 'done' && <Check className="h-4 w-4 text-green-700" aria-label="Done" />}
                {t.state === 'locked' && <Lock className="h-3.5 w-3.5" aria-label="Opens after the traveller before" />}
                {t.name}
              </button>
            ))}
          </nav>
        )}
        {bars && (
          <div className="mb-4">
            <div aria-hidden className="flex gap-1.5">
              {Array.from({ length: bars.of }, (_, i) => <span key={i} className={`h-[5px] flex-1 rounded-full ${i < bars.at ? 'bg-brand-950' : i === bars.at ? 'bg-brand-600' : 'bg-slate-200'}`} />)}
            </div>
            <p className="mt-2 text-sm text-slate-500">{bars.label}, {bars.at + 1} of {bars.of}</p>
          </div>
        )}
        <div key={id} className="animate-fade-in">
          <div className="mb-5 flex items-start gap-3">
            <img src="/face.svg" alt="" width={46} height={46} className="shrink-0 rounded-full" />
            <div className="flex-1 rounded-[20px] rounded-tl bg-slate-50 px-5 py-3.5">
              <h1 ref={head} tabIndex={-1} className="text-[23px] font-extrabold leading-tight outline-none [text-wrap:balance] focus-visible:outline-none">{title}</h1>
              {why && <p className="mt-1 text-[15px] text-slate-500">{why}</p>}
            </div>
          </div>
          {children}
        </div>
        <div className="sticky bottom-0 z-20 -mx-4 mt-6 bg-gradient-to-b from-white/0 to-white to-[22%] px-4 pb-4 pt-5 sm:mx-0 sm:px-0">
          {action}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6">
            <button type="button" onClick={back} className="min-h-[44px] font-semibold underline-offset-4 hover:underline">Back</button>
            {alt}
          </div>
        </div>
      </div>
    </div>
  );
}
