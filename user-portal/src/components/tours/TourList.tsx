'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, MapPin } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { getTours } from '@/lib/api';
import { hasRange, photoOf, placeOf, stayOf, type TourCard } from '@/lib/tour';
import { formatCurrency } from '@/lib/utils';

const TYPES = [['domestic', 'In India'], ['international', 'Abroad']] as const;

function Card({ tour: t }: { tour: TourCard }) {
  return (
    <Link href={`/tours/${t.slug}`} className="group grid overflow-hidden rounded-[22px] border border-slate-200 bg-white transition-colors hover:border-brand-600 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
      <img src={photoOf(t)} alt="" loading="lazy" className="h-52 w-full object-cover md:h-full" />
      <div className="flex flex-wrap items-end justify-between gap-5 p-5 sm:p-7">
        <div className="min-w-0 flex-1 basis-72">
          <p className="font-semibold text-slate-500">{placeOf(t)}, {stayOf(t)}</p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight">{t.name}</h2>
          <p className="mt-2 flex items-start gap-1.5 text-slate-600"><MapPin className="mt-1 h-4 w-4 shrink-0" aria-hidden />{t.route.map((r) => r.city).join(', ')}</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {(t.highlights.length ? t.highlights : t.includes.slice(0, 3)).map((x) => <li key={x} className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold">{x}</li>)}
          </ul>
        </div>
        <div>
          <p className="text-sm text-slate-500">{hasRange(t) ? 'From, for one person' : 'For one person'}</p>
          <p className="text-3xl font-extrabold tracking-tight tabular-nums">{formatCurrency(t.price)}</p>
          <span className="btn-key btn-key-sm mt-3">See the plan</span>
        </div>
      </div>
    </Link>
  );
}

export default function TourList() {
  const [tours, setTours] = useState<TourCard[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [type, setType] = useState<TourCard['type']>('domestic');
  const [area, setArea] = useState('');

  const load = useCallback(() => {
    setFailed(false);
    getTours().then((r) => {
      const list = r.data.data as TourCard[];
      setTours(list);
      if (list.length && !list.some((t) => t.type === 'domestic')) setType('international');
    }).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const inType = tours?.filter((t) => t.type === type) || [];
  const areas = [...new Set(inType.map(placeOf))].filter(Boolean).sort();
  const shown = inType.filter((t) => !area || placeOf(t) === area);

  return (
    <main className="flex-1">
      <section className="page-hero px-6 py-12 text-white sm:px-11 sm:py-16">
        <h1 className="display text-[clamp(40px,6vw,72px)]">Tours</h1>
        <p className="mt-4 max-w-xl text-lg text-white/85">Hotels, car and a plan for every day, in one price. You see the final price for your dates before you pay.</p>
      </section>
      <div className="page-container">
        {!tours && !failed && <div className="grid gap-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-56 rounded-[22px]" />)}</div>}
        {failed && <div role="alert" className="py-12 text-center"><p className="mb-4 font-semibold">Could not load the tours.</p><button type="button" className="btn-key btn-key-sm" onClick={load}>Try again</button></div>}
        {tours && tours.length > 0 && (
          <>
            <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="In India or abroad">
              {TYPES.map(([key, label]) => <button key={key} type="button" className="chip" aria-pressed={type === key} onClick={() => { setType(key); setArea(''); }}>{label}</button>)}
            </div>
            {inType.length > 6 && areas.length > 1 && (
              <div className="mb-5 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Place">
                {['', ...areas].map((a) => <button key={a} type="button" className="chip shrink-0" aria-pressed={area === a} onClick={() => setArea(a)}>{a || 'All places'}</button>)}
              </div>
            )}
            <div className="grid gap-4">{shown.map((t) => <Card key={t._id} tour={t} />)}</div>
            {inType.length === 0 && <p className="py-8 text-lg text-slate-600">No ready tour here yet. Tell us where you want to go and we plan it.</p>}
          </>
        )}
        <section className="mt-10 flex flex-wrap items-center justify-between gap-6 rounded-[26px] bg-brand-950 p-6 text-white sm:p-11">
          <div>
            <h2 className="display text-[clamp(34px,5vw,60px)]">Made for you</h2>
            <p className="mt-3 text-lg text-white/80">Tap what you like. We plan it and send a price.</p>
          </div>
          <Link href="/services/tour-package" className="btn-key">Plan my own<ArrowRight className="h-5 w-5" aria-hidden /></Link>
        </section>
      </div>
    </main>
  );
}
