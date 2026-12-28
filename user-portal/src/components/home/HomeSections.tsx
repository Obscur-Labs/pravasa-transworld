'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, BadgeCheck, FileCheck2, MessageCircle, Phone, Search, Stamp, TabletSmartphone } from 'lucide-react';
import api, { getPublicCountries } from '@/lib/api';
import { telHref, useBusinessInfo, whatsappHref } from '@/lib/business';
import { useHasSession } from '@/lib/useHasSession';
import { useVisaConfigLabels } from '@/lib/useVisaConfigLabels';
import { SERVICES, serviceHref } from '@/lib/services';
import CountryCard from '@/components/countries/CountryCard';
import type { Country } from '@/types';

// The ones the client sells most come first, the rest by name.
const POPULAR = [/dubai|emirates|uae/i, /vietnam/i, /france|schengen/i, /turkey|t[uü]rkiye/i];
const rank = (c: Country) => { const i = POPULAR.findIndex((re) => re.test(c.name)); return i < 0 ? POPULAR.length : i; };

const KINDS = [
  { icon: TabletSmartphone, name: 'eVisa', text: 'We apply online and check every paper first.' },
  { icon: Stamp, name: 'Sticker visa', text: 'File, appointment and passport, step by step.' },
  { icon: FileCheck2, name: 'Arrival card', text: 'Filled on the right day, ready before you land.' },
  { icon: BadgeCheck, name: 'Checked by people', text: 'Our team reads your file before the embassy does.' },
];
const STEPS = [
  ['Choose your visa', 'Pick the country and the visa type.'],
  ['Send photos', 'Passport and papers, straight from your phone.'],
  ['Pay by UPI', 'Pay and send the UTR number or a screenshot.'],
  ['Fly', 'Follow every step and get your visa online.'],
];
const H2 = 'display text-[clamp(34px,5vw,60px)]';

export default function HomeSections() {
  const biz = useBusinessInfo();
  const hasSession = useHasSession();
  const { labelFor } = useVisaConfigLabels();
  const row = useRef<HTMLDivElement>(null);
  const [countries, setCountries] = useState<Country[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [find, setFind] = useState('');
  const [kind, setKind] = useState('');
  const [all, setAll] = useState(false);
  const [reviews, setReviews] = useState<{ _id: string; name: string; city: string; rating: number; text: string }[]>([]);

  useEffect(() => {
    getPublicCountries().then((r) => setCountries(r.data.data)).catch(() => { setCountries([]); setFailed(true); });
    api.get('/public/testimonials', { params: { featured: 'true' } }).then((r) => setReviews(r.data.data.items.slice(0, 3))).catch(() => {});
  }, []);

  const kinds = useMemo(() => [...new Set((countries ?? []).flatMap((c) => c.visaSubTypes || []))].sort(), [countries]);
  const seen = useMemo(() => {
    const q = find.trim().toLowerCase();
    return (countries ?? [])
      .filter((c) => (q ? c.name.toLowerCase().includes(q) : !kind || (c.visaSubTypes || []).includes(kind)))
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  }, [countries, find, kind]);
  const phone = biz.phones[0] || '';
  const move = (side: number) => row.current?.scrollBy({ left: side * row.current.clientWidth * 0.8, behavior: 'smooth' });
  const pick = (value: string) => { setKind(value); setFind(''); };

  return (
    <main className="mx-auto w-full max-w-[1240px] px-4 sm:px-6">
      <section className="relative mt-5 grid min-h-[min(620px,calc(100svh-150px))] overflow-hidden rounded-[26px] bg-brand-950 text-white">
        <img src="/photos/site-1.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-brand-950/80 to-brand-950/20" />
        <div className="relative grid max-w-[760px] gap-5 self-center p-6 sm:p-12 lg:p-16">
          <h1 className="text-[clamp(48px,7.4vw,94px)] font-extrabold leading-[.94] tracking-[-.05em] [text-wrap:balance]">Where are you going?</h1>
          <p className="text-[19px]">Visitor and business visas, from papers to passport.</p>
          <form role="search" onSubmit={(e) => { e.preventDefault(); document.getElementById('countries')?.scrollIntoView(); }}
            className="flex h-[62px] max-w-[540px] items-center gap-3 rounded-full bg-white px-5 text-slate-900 focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-brand-400">
            <Search className="h-[22px] w-[22px] shrink-0" aria-hidden />
            <input type="search" enterKeyHint="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search a country" aria-label="Search a country"
              className="h-full min-w-0 flex-1 bg-transparent text-lg outline-none focus-visible:outline-none" />
          </form>
          <div className="flex flex-wrap gap-3">
            <Link href={hasSession ? '/apply' : '/register'} className="btn-key">Start my visa</Link>
            <a href={whatsappHref(phone, 'Hi, I want to apply for a visa')} target="_blank" rel="noopener noreferrer" className="btn-key btn-key-line [--lip:#BCBCC6]">
              <MessageCircle className="h-5 w-5" aria-hidden />Chat on WhatsApp
            </a>
          </div>
        </div>
      </section>

      <section id="countries" className="scroll-mt-24 pt-16 sm:pt-20">
        <div className="flex items-end justify-between gap-4">
          <h2 className={H2}>Choose your visa</h2>
          {seen.length > 3 && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="min-h-[44px] shrink-0 font-semibold underline underline-offset-4">{all ? 'See less' : 'See all'}</button>}
        </div>
        {kinds.length > 1 && (
          <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Type of visa">
            {['', ...kinds].map((k) => <button key={k || 'all'} type="button" className="chip" aria-pressed={!find.trim() && kind === k} onClick={() => pick(k)}>{k ? labelFor('visaSubType', k, k) : 'All'}</button>)}
          </div>
        )}
        {countries === null ? (
          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-80 animate-pulse rounded-[28px] bg-slate-50" />)}</div>
        ) : seen.length === 0 ? (
          <p className="mt-7 text-lg">{failed ? 'We could not load the countries. Please reload the page.' : countries.length ? 'We did not find this one. Ask us on WhatsApp and we will check.' : 'Our visa list is being updated. Please come back soon.'}</p>
        ) : all ? (
          <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">{seen.map((c) => <CountryCard key={c._id} country={c} />)}</div>
        ) : (
          <>
            <div ref={row} role="group" aria-label="Countries" className="-mx-4 mt-5 flex snap-x snap-proximity gap-4 overflow-x-auto px-4 pb-9 pt-2 [scroll-padding-left:16px] [scrollbar-width:none] sm:-mx-6 sm:px-6 sm:[scroll-padding-left:24px]">
              {seen.map((c) => <div key={c._id} className="w-[min(290px,74vw)] shrink-0 snap-start"><CountryCard country={c} /></div>)}
            </div>
            {seen.length > 3 && (
              <div className="hidden justify-end gap-2.5 lg:flex">
                <button type="button" aria-label="Move left" onClick={() => move(-1)} className="grid h-12 w-12 place-items-center rounded-full border border-slate-300 hover:bg-brand-950 hover:text-white"><ArrowLeft className="h-5 w-5" /></button>
                <button type="button" aria-label="Move right" onClick={() => move(1)} className="grid h-12 w-12 place-items-center rounded-full border border-slate-300 hover:bg-brand-950 hover:text-white"><ArrowRight className="h-5 w-5" /></button>
              </div>
            )}
          </>
        )}
      </section>

      <section className="pt-16 sm:pt-20">
        <h2 className={H2}>Visas</h2>
        <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {KINDS.map(({ icon: Icon, name, text }) => (
            <div key={name} className="rounded-[20px] bg-slate-50 p-6">
              <span className="grid h-12 w-12 place-items-center rounded-[14px] bg-brand-950 text-white"><Icon className="h-6 w-6" aria-hidden /></span>
              <h3 className="mt-4 text-[21px] font-extrabold">{name}</h3>
              <p className="mt-1 text-slate-500">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-16 flex flex-wrap items-center justify-between gap-6 rounded-[26px] bg-brand-950 p-6 text-white sm:mt-20 sm:p-11">
        <div>
          <h2 className={H2}>Going together?</h2>
          <p className="mt-3 text-lg text-white/80">One person applies for the whole family or group.</p>
        </div>
        <Link href="/group" className="btn-key">Start a group visa<ArrowRight className="h-5 w-5" aria-hidden /></Link>
      </section>

      <section className="pt-16 sm:pt-20">
        <h2 className={H2}>The rest of your trip</h2>
        <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SERVICES.map((s) => { const { name, icon: Icon } = s; return (
            <Link key={s.key} href={serviceHref(s)} className="flex items-center gap-3.5 rounded-[18px] border-2 border-slate-200 p-3.5 font-bold transition-colors hover:border-brand-600 hover:bg-brand-50">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-brand-950 text-white"><Icon className="h-5 w-5" aria-hidden /></span>{name}
            </Link>
          ); })}
        </div>
      </section>

      <section className="mt-16 rounded-[26px] bg-slate-50 p-6 sm:mt-20 sm:p-11">
        <h2 className={H2}>How it works</h2>
        <ol className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([title, text], i) => (
            <li key={title}>
              <span aria-hidden className="block text-[clamp(56px,7vw,88px)] font-extrabold leading-[.9] tracking-[-.05em]">{i + 1}</span>
              <h3 className="mt-3 text-[21px] font-extrabold">{title}</h3>
              <p className="text-slate-500">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {reviews.length > 0 && (
        <section className="pt-16 sm:pt-20">
          <div className="flex items-end justify-between gap-4">
            <h2 className={H2}>What travellers say</h2>
            <Link href="/testimonials" className="shrink-0 font-semibold underline underline-offset-4">All reviews</Link>
          </div>
          <div className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-3">
            {reviews.map((r) => (
              <figure key={r._id} className="rounded-[20px] border border-slate-200 p-6">
                <p className="text-amber-500" role="img" aria-label={`${r.rating} out of 5 stars`}>{'★'.repeat(r.rating)}</p>
                <blockquote className="mt-2">{r.text}</blockquote>
                <figcaption className="mt-3 font-bold">{r.name}{r.city ? <span className="font-medium text-slate-500">, {r.city}</span> : null}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 items-center gap-8 py-16 sm:py-20 md:grid-cols-2 md:gap-16">
        <img src="/photos/site-2.jpg" alt="" loading="lazy" className="aspect-[5/4] w-full rounded-[18px] object-cover" />
        <div>
          <h2 className={H2}>Ask us anything</h2>
          <p className="mt-4 text-lg text-slate-500">Not sure which visa you need? Message us or call, and we will tell you.</p>
          <p className="mt-1 text-slate-500">{biz.businessHours}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href={whatsappHref(phone)} target="_blank" rel="noopener noreferrer" className="btn-key"><MessageCircle className="h-5 w-5" aria-hidden />Chat with us</a>
            {phone && <a href={telHref(phone)} className="btn-key btn-key-line"><Phone className="h-5 w-5" aria-hidden />Call {phone}</a>}
          </div>
        </div>
      </section>
    </main>
  );
}
