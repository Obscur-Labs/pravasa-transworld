'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Globe, Loader2 } from 'lucide-react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { getPublicCountryBySlug } from '@/lib/api';
import { countryPhoto } from '@/lib/countryPhoto';
import { useVisaConfigLabels } from '@/lib/useVisaConfigLabels';
import { useHasSession } from '@/lib/useHasSession';
import VisaDownloads from '@/components/visa/VisaDownloads';
import CountryGuide from '@/components/countries/CountryGuide';
import { MAX_TRAVELLERS } from '@/lib/applyForm';
import type { Country, CountryGuide as CountryGuideData, VisaType } from '@/types';

interface PageData { country: Country; visaTypes: VisaType[]; guide?: CountryGuideData }

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

// Per-person price as charged at checkout: visa + VFS + service fee, with 18% GST on the
// service fee only. A signed-in corporate or B2B account gets its own service fee.
const priceOf = (v: VisaType, who: 'adult' | 'child') => {
  const base = who === 'adult' ? (v.adultPrice || v.price || 0) : (v.childPrice || 0);
  const vfs = (who === 'adult' ? v.adultVfsFee : v.childVfsFee) || 0;
  const fee = (who === 'adult' ? v.corporateAdultServiceFee ?? v.adultServiceFee : v.corporateChildServiceFee ?? v.childServiceFee) || 0;
  return base + vfs + fee + Math.round(fee * 0.18);
};

const isArrivalCard = (v: VisaType) => /arrival/i.test(v.visaSubType || '') || /arrival card/i.test(v.name);

/** Dark opening with the country's photos behind its name. */
function Cover({ country, arrivalOnly }: { country: Country; arrivalOnly: boolean }) {
  const stock = countryPhoto(country);
  const images = country.images?.length ? country.images : stock ? [stock] : [];
  const [cur, setCur] = useState(0);
  const step = (by: number) => setCur((c) => (c + by + images.length) % images.length);
  const arrow = 'grid h-11 w-11 place-items-center rounded-full bg-white/90 text-slate-900 hover:bg-white';
  return (
    <header className="relative grid min-h-[320px] overflow-hidden rounded-[32px] bg-brand-950 text-white sm:aspect-[16/8.6] sm:min-h-0">
      {images.map((src, i) => (
        <img key={src} src={src} alt="" className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${i === cur ? 'opacity-100' : 'opacity-0'}`} />
      ))}
      <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-brand-950/90 via-brand-950/40 to-transparent" />
      <div className="relative self-end p-6 sm:p-10">
        <img src={`https://flagcdn.com/w80/${country.flag}.png`} alt="" className="mb-3 h-7 rounded shadow" />
        <h1 className="text-[clamp(36px,5vw,64px)] font-extrabold leading-[1.02] tracking-[-.035em]">{country.name} {arrivalOnly ? 'arrival card' : 'visa'}</h1>
        {country.description && <p className="mt-2 max-w-[46ch] text-lg">{country.description}</p>}
      </div>
      {images.length > 1 && (
        <div className="absolute right-4 top-4 flex gap-2">
          <button type="button" aria-label="Previous photo" onClick={() => step(-1)} className={arrow}><ChevronLeft className="h-5 w-5" /></button>
          <button type="button" aria-label="Next photo" onClick={() => step(1)} className={arrow}><ChevronRight className="h-5 w-5" /></button>
        </div>
      )}
    </header>
  );
}

/** The black visa file: pick a visa and the people, see one total, start. */
function VisaFile({ visaTypes, vt, onPick, applyHref }: {
  visaTypes: VisaType[]; vt: VisaType; onPick: (id: string) => void; applyHref: (visaId: string, people: number) => string;
}) {
  const { labelFor } = useVisaConfigLabels();
  const [people, setPeople] = useState(1);
  // The group page sends the number of people along.
  useEffect(() => {
    const n = Number(new URLSearchParams(window.location.search).get('people'));
    if (Number.isInteger(n) && n > 1) setPeople(Math.min(n, MAX_TRAVELLERS));
  }, []);
  const facts = [
    ['Stay', vt.stayDuration], ['Entry', vt.entry?.map((e) => labelFor('entryType', e)).join(' / ')],
    ['Validity', vt.validity], ['Ready in', vt.processingTime],
  ].filter(([, v]) => v);
  const adult = priceOf(vt, 'adult');
  const child = priceOf(vt, 'child');
  const round = 'grid h-11 w-11 place-items-center rounded-full bg-white/15 text-xl font-bold hover:bg-white/25 disabled:opacity-40';
  return (
    <section aria-label="Visa file" className="grid gap-4 rounded-[28px] bg-brand-950 p-5 text-white">
      <div className="flex justify-between border-b border-dashed border-white/30 pb-2.5 text-sm font-semibold text-white/70">
        <span>Visa file</span><span>{people} {people === 1 ? 'person' : 'people'}</span>
      </div>
      <div role="radiogroup" aria-label="Visa" className="grid max-h-[340px] gap-1.5 overflow-y-auto">
        {visaTypes.map((v) => {
          const on = v._id === vt._id;
          return (
            <label key={v._id} className={`relative flex min-h-[62px] cursor-pointer items-center gap-3 rounded-2xl px-4 py-2 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-brand-400 ${on ? 'bg-white text-slate-900' : 'bg-white/10 hover:bg-white/15'}`}>
              <input type="radio" name="visa" checked={on} onChange={() => onPick(v._id)} className="absolute inset-0 cursor-pointer opacity-0" />
              <span className="min-w-0 flex-1 leading-tight">
                <b className="block">{v.name}</b>
                <small className={`text-[13px] ${on ? 'text-slate-500' : 'text-white/65'}`}>{[v.process === 'express' ? 'Express' : '', labelFor('visaCategory', v.visaCategory, v.visaCategory), v.processingTime].filter(Boolean).join(', ')}</small>
              </span>
              <b className="shrink-0">{rupees(priceOf(v, 'adult'))}</b>
            </label>
          );
        })}
      </div>
      <dl aria-live="polite">
        {facts.map(([name, value]) => <div key={name} className="flex justify-between gap-4 border-b border-white/10 py-1.5"><dt className="text-white/65">{name}</dt><dd className="text-right font-bold">{value}</dd></div>)}
      </dl>
      <div className="flex items-center justify-between gap-3">
        <span aria-live="polite"><b className="block text-[32px] font-extrabold leading-tight tracking-tight">{rupees(adult * people)}</b><small className="text-[13px] text-white/65">All included{child > 0 && child !== adult ? `. Child ${rupees(child)}` : ''}</small></span>
        <div role="group" aria-label="Travellers" className="flex items-center gap-1.5 rounded-full bg-white/10 p-1">
          <button type="button" aria-label="One traveller less" disabled={people === 1} onClick={() => setPeople(people - 1)} className={round}>−</button>
          <b className="min-w-[22px] text-center text-xl">{people}</b>
          <button type="button" aria-label="One traveller more" disabled={people === MAX_TRAVELLERS} onClick={() => setPeople(people + 1)} className={round}>+</button>
        </div>
      </div>
      <Link href={applyHref(vt._id, people)} className="group flex min-h-[64px] items-center justify-between gap-4 rounded-full bg-brand-600 pl-6 pr-2.5 transition-colors hover:bg-brand-500">
        <span className="leading-tight"><b className="block text-[17px]">{isArrivalCard(vt) ? 'Start my arrival card' : 'Start my visa'}</b><small className="text-sm">{vt.name}</small></span>
        <i className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-brand-600 transition-transform group-hover:-rotate-45"><ArrowRight className="h-5 w-5" aria-hidden /></i>
      </Link>
    </section>
  );
}

const H2 = 'display text-[clamp(28px,3.6vw,44px)]';

/** Papers the visa asks for, as numbered slips: everyone, then adults or children only. */
function Papers({ vt }: { vt: VisaType }) {
  const docs = [...(vt.documentRequirements ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const lists = ([['both', 'Everyone sends'], ['adult', 'Adults send'], ['child', 'Children send']] as const)
    .map(([who, title]) => ({ title, items: docs.filter((d) => (d.applicantType ?? 'adult') === who) }))
    .filter((l) => l.items.length);
  if (!lists.length) return null;
  return (
    <section className="grid gap-4">
      <h2 className={H2}>What you send</h2>
      <p className="text-slate-500">For {vt.name}. Photos from your phone are fine, we check each one.</p>
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-[repeat(auto-fit,minmax(300px,1fr))]">
        {lists.map(({ title, items }) => (
          <div key={title} className="rounded-[22px] bg-slate-50 px-6 pb-2 pt-5">
            <h3 className="text-lg font-bold">{title}</h3>
            <ol className="divide-y divide-slate-200">
              {items.map((d, i) => (
                <li key={d._id ?? d.name} className="flex gap-4 py-3">
                  <b className="w-4 shrink-0">{i + 1}</b>
                  <span><b>{d.name}</b>{!d.required && <span className="text-slate-500"> (if you have it)</span>}{d.shared && <span className="text-slate-500"> (one for the whole group)</span>}{d.description && <span className="block text-[15px] leading-snug text-slate-500">{d.description}</span>}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}

function TextBlock({ title, text }: { title: string; text?: string }) {
  if (!text) return null;
  return <section className="grid gap-3"><h2 className={H2}>{title}</h2><p className="max-w-[70ch] whitespace-pre-line text-[17px] leading-relaxed text-slate-600">{text}</p></section>;
}

export default function CountryDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const hasSession = useHasSession();
  const [data, setData] = useState<PageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState('');

  useEffect(() => {
    if (!slug) return;
    getPublicCountryBySlug(slug).then((r) => setData(r.data.data)).catch(() => {}).finally(() => setLoading(false));
  }, [slug]);

  useEffect(() => {
    if (data) document.title = `${data.country.name} Visa | Pravasa Transworld`;
  }, [data]);

  if (loading || !data) {
    return (
      <div className="flex min-h-screen flex-col">
        <Navbar />
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
          {loading ? <Loader2 className="h-8 w-8 animate-spin text-brand-600" aria-label="Loading" /> : (
            <>
              <Globe className="h-12 w-12 text-slate-300" aria-hidden />
              <h1 className="text-2xl font-extrabold">Destination not found</h1>
              <p className="text-slate-500">This country is not on our website yet.</p>
              <Link href="/countries" className="btn-key btn-key-line btn-key-sm"><ArrowLeft className="h-4 w-4" aria-hidden />All countries</Link>
            </>
          )}
        </div>
        {!loading && <Footer />}
      </div>
    );
  }

  const { country, visaTypes } = data;
  const wc = country.webContent;
  const vt = visaTypes.find((v) => v._id === picked) ?? visaTypes[0];
  // Our own questions first, then the ready ones that are not asked already.
  const own = wc?.faqs ?? [];
  const faqs = [...own, ...(data.guide?.faqs ?? []).filter((f) => !own.some((x) => x.question.trim().toLowerCase() === f.question.toLowerCase()))];
  // Arrival-card destinations (Thailand, Malaysia...) are not visas; the page says so.
  const arrivalOnly = visaTypes.length > 0 && visaTypes.every(isArrivalCard);
  const applyHref = (visaId: string, people: number) =>
    hasSession ? `/apply?country=${country._id}&visa=${visaId}&adults=${people}` : '/register';

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <Navbar />
      <main className="mx-auto grid w-full max-w-[1240px] grid-cols-1 items-start gap-10 px-4 pb-20 pt-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_1fr] lg:gap-x-14">
        <Cover country={country} arrivalOnly={arrivalOnly} />
        <aside className="lg:sticky lg:top-[92px] lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {vt
            ? <VisaFile visaTypes={visaTypes} vt={vt} onPick={setPicked} applyHref={applyHref} />
            : <p className="rounded-[28px] bg-slate-50 p-6">Visas for this country are being updated. Please ask us on WhatsApp.</p>}
          {!hasSession && <p className="mt-4 text-center text-slate-500">Already have an account? <Link href="/login" className="font-semibold text-brand-600 underline underline-offset-4">Log in</Link></p>}
        </aside>
        <div className="grid min-w-0 gap-12">
          {vt && <Papers vt={vt} />}
          {!!vt?.downloads?.length && <VisaDownloads downloads={vt.downloads} />}
          {data.guide && <CountryGuide guide={data.guide} />}
          <TextBlock title={`About ${country.name}`} text={wc?.overview} />
          <TextBlock title="What the embassy asks for" text={wc?.requirements} />
          <TextBlock title="How long it takes" text={wc?.processingInfo} />
          <TextBlock title="Good to know" text={wc?.tips} />
          {faqs.length > 0 && (
            <section className="grid gap-4">
              <h2 className={H2}>Questions</h2>
              <div className="border-t-2 border-brand-950">
                {faqs.map((f) => (
                  <details key={f.question} className="group border-b border-slate-200">
                    <summary className="flex min-h-[62px] cursor-pointer list-none items-center justify-between gap-4 py-2 text-lg font-bold [&::-webkit-details-marker]:hidden">
                      {f.question}<span aria-hidden className="text-2xl font-medium group-open:rotate-45">+</span>
                    </summary>
                    <p className="max-w-[64ch] pb-5 text-slate-500">{f.answer}</p>
                  </details>
                ))}
              </div>
            </section>
          )}
          <Link href="/countries" className="inline-flex items-center gap-2 font-semibold underline underline-offset-4"><ArrowLeft className="h-4 w-4" aria-hidden />All countries</Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
