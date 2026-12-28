'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, FileCheck2, LayoutList, UserRound } from 'lucide-react';
import { getPublicCountries } from '@/lib/api';
import { MAX_TRAVELLERS } from '@/lib/applyForm';
import { useBusinessInfo, whatsappHref } from '@/lib/business';
import { formatCurrency } from '@/lib/utils';
import type { Country } from '@/types';

const WHY = [
  { icon: UserRound, name: 'One person', text: 'You handle it for everyone.' },
  { icon: FileCheck2, name: 'Shared papers once', text: 'Where one ticket or travel plan is enough for all, you send it one time.' },
  { icon: LayoutList, name: 'One page', text: 'See who is ready and who is not.' },
];
const ROUND = 'grid h-12 w-12 place-items-center rounded-full bg-white/15 text-2xl font-bold hover:bg-white/25 disabled:opacity-40';

export default function GroupStart() {
  const [people, setPeople] = useState(4);
  const [countries, setCountries] = useState<Country[] | null>(null);
  const [failed, setFailed] = useState(false);
  const biz = useBusinessInfo();
  useEffect(() => {
    getPublicCountries().then((r) => setCountries((r.data.data as Country[]).filter((c) => c.visaTypeCount))).catch(() => setFailed(true));
  }, []);

  return (
    <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 pb-20 sm:px-6">
      <section className="mt-5 grid items-end gap-8 rounded-[26px] bg-brand-950 p-6 text-white sm:p-12 lg:grid-cols-[1fr_auto]">
        <div>
          <h1 className="display text-[clamp(44px,7vw,84px)]">Group visa</h1>
          <p className="mt-4 text-[19px] text-white/85">One family. One application.</p>
          <div aria-hidden className="mt-7 flex flex-wrap gap-2">
            {Array.from({ length: people }, (_, i) => <span key={i} className="grid h-12 w-12 place-items-center rounded-full bg-brand-600"><UserRound className="h-6 w-6" /></span>)}
          </div>
        </div>
        <div className="grid justify-items-start gap-3 lg:justify-items-end">
          <div role="group" aria-label="People" className="flex items-center gap-3 rounded-full bg-white/10 p-1.5">
            <button type="button" aria-label="One less" disabled={people === 2} onClick={() => setPeople(people - 1)} className={ROUND}>−</button>
            <b aria-live="polite" className="min-w-[110px] text-center text-2xl">{people} people</b>
            <button type="button" aria-label="One more" disabled={people === MAX_TRAVELLERS} onClick={() => setPeople(people + 1)} className={ROUND}>+</button>
          </div>
          <a href={whatsappHref(biz.phones[0] || '', `Hi, we are more than ${MAX_TRAVELLERS} people and need visas`)} target="_blank" rel="noopener noreferrer" className="min-h-[44px] py-2 underline underline-offset-4">More than {MAX_TRAVELLERS}? Write to us</a>
        </div>
      </section>

      <section aria-label="Why together" className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
        {WHY.map(({ icon: Icon, name, text }) => (
          <div key={name} className="rounded-[20px] bg-slate-50 p-6">
            <span className="grid h-12 w-12 place-items-center rounded-[14px] bg-brand-950 text-white"><Icon className="h-6 w-6" aria-hidden /></span>
            <h2 className="mt-4 text-[21px] font-extrabold">{name}</h2>
            <p className="mt-1 text-slate-500">{text}</p>
          </div>
        ))}
      </section>

      <section className="pt-14">
        <h2 className="display text-[clamp(32px,4.6vw,56px)]">Where are you all going?</h2>
        {failed ? <p className="mt-6 text-lg">We could not load the countries. Please reload the page.</p>
          : countries === null ? <div className="mt-6 grid gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-[18px] bg-slate-50" />)}</div>
            : countries.length === 0 ? <p className="mt-6 text-lg">Our visa list is being updated. Please come back soon.</p> : (
              <>
                <ul className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {countries.map((c) => (
                    <li key={c._id}>
                      <Link href={`/countries/${c.slug}?people=${people}`} className="group flex min-h-[80px] items-center gap-4 rounded-[18px] border-2 border-slate-200 px-5 py-3 transition-colors hover:border-brand-600 hover:bg-brand-50">
                        <img src={`https://flagcdn.com/w80/${c.flag}.png`} alt="" className="h-7 w-10 shrink-0 rounded object-cover" />
                        <span className="min-w-0 flex-1 leading-tight"><b className="block text-lg">{c.name}</b>{c.fromPrice ? <span className="text-slate-500">from {formatCurrency(c.fromPrice)} each</span> : null}</span>
                        {c.fromPrice ? <b className="shrink-0 text-lg tabular-nums">{formatCurrency(c.fromPrice * people)}</b> : null}
                        <ArrowRight className="h-5 w-5 shrink-0 transition-transform group-hover:-rotate-45" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-slate-500">Prices are for adults, with GST. A child often costs less, you see it on the next page.</p>
              </>
            )}
      </section>
    </main>
  );
}
