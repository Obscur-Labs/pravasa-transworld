'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowLeft, Check, ChevronDown, Minus, X } from 'lucide-react';
import ServiceInquiryForm from '@/components/services/ServiceInquiryForm';
import { Skeleton } from '@/components/ui/skeleton';
import { getTour } from '@/lib/api';
import { tripDates } from '@/lib/bookings';
import { hasRange, photoOf, placeOf, priceFor, stayOf, type Tour, type TourRules } from '@/lib/tour';
import { formatCurrency } from '@/lib/utils';

const H2 = 'text-[clamp(26px,3.4vw,38px)] font-extrabold tracking-tight';
const RULES: [keyof TourRules, string][] = [['payment', 'Payment'], ['change', 'Changes'], ['cancel', 'Cancellation'], ['other', 'Other terms']];

function Fold({ title, open, children }: { title: React.ReactNode; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="group border-b border-slate-200">
      <summary className="flex min-h-[64px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-lg font-bold [&::-webkit-details-marker]:hidden">
        <span>{title}</span><ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="pb-5 text-slate-600">{children}</div>
    </details>
  );
}
function Points({ items, off }: { items: string[]; off?: boolean }) {
  const Icon = off ? Minus : Check;
  return <ul className="mt-3 grid gap-2">{items.map((x) => <li key={x} className="flex items-start gap-2.5"><Icon className={`mt-1 h-4 w-4 shrink-0 ${off ? 'text-slate-400' : 'text-green-700'}`} aria-hidden />{x}</li>)}</ul>;
}

export default function TourView({ slug }: { slug: string }) {
  const [data, setData] = useState<{ tour: Tour; rules: TourRules | null } | null>(null);
  const [failed, setFailed] = useState<'' | 'gone' | 'error'>('');
  const [option, setOption] = useState(0);
  const [people, setPeople] = useState(2);
  const [asking, setAsking] = useState(false);

  const load = useCallback(() => {
    setFailed('');
    getTour(slug).then((r) => {
      setData(r.data.data);
      const { sizes } = r.data.data.tour as Tour;
      if (sizes.length) setPeople(sizes[0].people);
    }).catch((err) => setFailed(err.response?.status === 404 ? 'gone' : 'error'));
  }, [slug]);
  useEffect(load, [load]);

  if (!data) {
    return (
      <main className="page-container flex-1">
        {failed ? (
          <div role="alert" className="py-20 text-center">
            <p className="mb-5 text-xl font-bold">{failed === 'gone' ? 'This tour is not offered now.' : 'Could not load this tour.'}</p>
            {failed === 'gone' ? <Link href="/tours" className="btn-key">See all tours</Link> : <button type="button" className="btn-key" onClick={load}>Try again</button>}
          </div>
        ) : <div className="grid gap-5"><Skeleton className="h-80 rounded-[26px]" /><Skeleton className="h-60 rounded-[22px]" /></div>}
      </main>
    );
  }

  const { tour: t, rules } = data;
  const chosen = t.options[option];
  const each = priceFor(t, option, people);
  const car = t.sizes.find((s) => s.people >= people)?.car || t.vehicle;
  const hotels = chosen.hotels.filter((h) => h.hotel);
  const facts = [
    ['Stay', stayOf(t)], ['Meals', t.meals], ['Car', car], ['Price is for', t.people > 1 ? `${t.people} together` : ''],
    ['Price is good', t.valid ? tripDates(t.valid.from, t.valid.to) : ''],
  ].filter(([, v]) => v);
  const extras = [['Extra bed', chosen.bed], ['Child without a bed', chosen.child], ['Small child', chosen.small]].filter(([, v]) => v) as [string, number][];

  const price = (
    <>
      <p className="text-white/75">{each ? (t.sizes.length ? `For one person, ${people} going` : 'For one person') : 'For your group'}</p>
      <p className="display text-[clamp(30px,4vw,46px)] tabular-nums">{each ? formatCurrency(each) : 'We send a price'}</p>
    </>
  );

  return (
    <main className="flex-1 pb-28 lg:pb-0">
      <section className="mx-auto mt-5 w-[calc(100%-32px)] max-w-[1192px] rounded-[26px] bg-brand-950 bg-cover bg-center px-6 py-10 text-white sm:px-11 sm:py-16"
        style={{ backgroundImage: `linear-gradient(90deg, rgb(11 11 13 / .88), rgb(11 11 13 / .3)), url("${encodeURI(photoOf(t))}")` }}>
        <Link href="/tours" className="inline-flex min-h-[44px] items-center gap-2 font-semibold"><ArrowLeft className="h-4 w-4" aria-hidden />All tours</Link>
        <p className="mt-10 text-lg text-white/85">{placeOf(t)}, {stayOf(t)}</p>
        <h1 className="display mt-2 max-w-3xl text-[clamp(38px,6vw,72px)]">{t.name}</h1>
      </section>

      <div className="page-container grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-12">
          {facts.length > 0 && (
            <dl className="flex flex-wrap gap-x-10 gap-y-4 border-b border-slate-200 pb-6">
              {facts.map(([k, v]) => <div key={k}><dt className="text-sm text-slate-500">{k}</dt><dd className="text-lg font-bold">{v}</dd></div>)}
            </dl>
          )}
          {t.highlights.length > 0 && <section><h2 className={H2}>Best of this tour</h2><Points items={t.highlights} /></section>}
          <section>
            <h2 className={H2}>Your route</h2>
            <ol className="mt-4 flex flex-wrap gap-2">
              {t.route.map((r, i) => <li key={i} className="rounded-[14px] bg-slate-100 px-4 py-3"><b>{r.city}</b><span className="block text-sm text-slate-500">{r.nights} {r.nights === 1 ? 'night' : 'nights'}</span></li>)}
            </ol>
          </section>
          {t.sizes.length > 0 && (
            <section>
              <h2 className={H2}>How many are going?</h2>
              <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="How many are going">
                {t.sizes.map((s) => <button key={s.people} type="button" className="chip" aria-pressed={people === s.people} onClick={() => setPeople(s.people)}>{s.people} {s.people === 1 ? 'person' : 'people'}</button>)}
              </div>
              <p className="mt-3 text-slate-500">Another number? Ask for the tour and write it there. We send you the price.</p>
            </section>
          )}
          {(t.options.length > 1 || hotels.length > 0) && (
            <section>
              <h2 className={H2}>{t.options.length > 1 ? 'Choose your hotels' : 'Your hotels'}</h2>
              {t.options.length > 1 && (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {t.options.map((o, i) => {
                    const p = priceFor(t, i, people);
                    return (
                      <button key={o.name} type="button" aria-pressed={i === option} onClick={() => setOption(i)}
                        className="flex items-center justify-between gap-3 rounded-[18px] border-2 border-slate-200 p-4 text-left hover:border-slate-400 aria-pressed:border-brand-600 aria-pressed:bg-brand-50">
                        <b className="min-w-0 [overflow-wrap:anywhere]">{o.name}</b><span className="shrink-0 font-semibold tabular-nums">{p ? formatCurrency(p) : 'Ask us'}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {hotels.length > 0 && (
                <ul className="mt-4 divide-y divide-slate-200">
                  {hotels.map((h, i) => <li key={i} className="grid gap-1 py-3 sm:grid-cols-[160px_1fr]"><span className="text-slate-500">{h.city}</span><span><b>{h.hotel}</b>{h.room && `, ${h.room}`}</span></li>)}
                </ul>
              )}
              {extras.length > 0 && <p className="mt-3 text-slate-500">{extras.map(([k, v]) => `${k} ${formatCurrency(v)}`).join(', ')}</p>}
            </section>
          )}
          {t.plan.length > 0 && (
            <section>
              <h2 className={H2}>Day by day</h2>
              <div className="mt-2">
                {t.plan.map((d, i) => (
                  <Fold key={i} open={i === 0} title={<><span className="mr-3 text-brand-600">Day {i + 1}</span>{d.title}</>}>
                    <p className="whitespace-pre-line">{d.text}</p>
                    {d.places.length > 0 && <ul className="mt-3 grid gap-2">{d.places.map((p) => <li key={p.name}><b className="text-slate-900">{p.name}</b>{p.text && `: ${p.text}`}</li>)}</ul>}
                  </Fold>
                ))}
              </div>
            </section>
          )}
          {(t.includes.length > 0 || t.excludes.length > 0) && (
            <div className="grid gap-8 sm:grid-cols-2">
              {t.includes.length > 0 && <section><h2 className={H2}>Included</h2><Points items={t.includes} /></section>}
              {t.excludes.length > 0 && <section><h2 className={H2}>Not included</h2><Points items={t.excludes} off /></section>}
            </div>
          )}
          {t.notes.length > 0 && <section><h2 className={H2}>Important notes</h2><ul className="mt-3 list-disc space-y-2 pl-5 text-slate-600">{t.notes.map((n) => <li key={n}>{n}</li>)}</ul></section>}
          {rules && RULES.some(([k]) => rules[k]) && (
            <section><h2 className={H2}>Terms and conditions</h2><div className="mt-2">{RULES.filter(([k]) => rules[k]).map(([k, label]) => <Fold key={k} title={label}><p className="whitespace-pre-line">{rules[k]}</p></Fold>)}</div></section>
          )}
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-24 rounded-[26px] bg-brand-950 p-7 text-white">
            {price}
            {t.options.length > 1 && <p className="mt-2 text-white/75">{chosen.name}</p>}
            <button type="button" className="btn-key mt-6 w-full" onClick={() => setAsking(true)}>I want this tour</button>
            <p className="mt-5 text-white/75">We check your dates and send the final price. You pay only after you say yes.</p>
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-4 bg-brand-950 px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 text-white lg:hidden">
        <p className="min-w-0"><b className="block text-xl tabular-nums">{each ? formatCurrency(each) : 'We send a price'}</b><span className="block truncate text-sm text-white/75">{each ? `One person${hasRange(t) && t.sizes.length ? `, ${people} going` : ''}` : 'For your group'}</span></p>
        <button type="button" className="btn-key btn-key-sm shrink-0" onClick={() => setAsking(true)}>I want this tour</button>
      </div>

      <Dialog.Root open={asking} onOpenChange={setAsking}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/60" />
          <Dialog.Content className="fixed inset-x-0 bottom-0 z-[61] max-h-[92dvh] overflow-y-auto rounded-t-[26px] bg-white p-5 sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-32px)] sm:max-w-xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[26px] sm:p-8">
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <Dialog.Title className="text-2xl font-extrabold tracking-tight">{t.name}</Dialog.Title>
                <Dialog.Description className="mt-1 text-slate-600">{[stayOf(t), t.options.length > 1 && chosen.name].filter(Boolean).join(', ')}. We check your dates and send the final price.</Dialog.Description>
              </div>
              <Dialog.Close className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-slate-100" aria-label="Close"><X className="h-5 w-5" /></Dialog.Close>
            </div>
            <ServiceInquiryForm serviceKey="tour" tour={{ slug: t.slug, option }} start={{ adults: String(people) }} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </main>
  );
}
