'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, MapPin, MessageCircle } from 'lucide-react';
import { CardGridSkeleton } from '@/components/ui/skeleton';
import { getPublicCountries } from '@/lib/api';
import { useVisaConfigLabels } from '@/lib/useVisaConfigLabels';
import { useBusinessInfo, whatsappHref } from '@/lib/business';
import CountryCard from './CountryCard';
import type { Country } from '@/types';

const PAGE_SIZE = 12;
type Sort = 'name' | 'price-asc' | 'price-desc';

/**
 * Every country live on the website, with search, visa-kind chips, sorting and
 * "load more". Fetched in the browser so a country switched on in the admin shows
 * up without a redeploy.
 */
export default function CountryListing() {
  const [countries, setCountries] = useState<Country[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [sort, setSort] = useState<Sort>('name');
  const [shown, setShown] = useState(PAGE_SIZE);
  const { labelFor } = useVisaConfigLabels();
  const biz = useBusinessInfo();

  const fetchCountries = () => {
    setLoading(true);
    setFailed(false);
    getPublicCountries()
      .then((r) => setCountries(r.data.data as Country[]))
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  };
  useEffect(fetchCountries, []);

  const kinds = useMemo(
    () => [...new Set(countries.flatMap((c) => c.visaSubTypes || []))].sort(),
    [countries],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = countries.filter((c) =>
      (!q || c.name.toLowerCase().includes(q)) && (!kind || (c.visaSubTypes || []).includes(kind)));
    const price = (c: Country) => c.fromPrice ?? Number.POSITIVE_INFINITY;
    return [...list].sort((a, b) =>
      sort === 'price-asc' ? price(a) - price(b)
        : sort === 'price-desc' ? (b.fromPrice ?? -1) - (a.fromPrice ?? -1)
        : a.name.localeCompare(b.name));
  }, [countries, search, kind, sort]);

  // A new filter starts the list from the top again.
  useEffect(() => setShown(PAGE_SIZE), [search, kind, sort]);

  const chip = (value: string, label: string) => (
    <button key={value || 'all'} type="button" onClick={() => setKind(value)} aria-pressed={kind === value} className="chip">
      {label}
    </button>
  );

  return (
    <>
      <section className="bg-white">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 pt-10 sm:pt-14">
          <nav className="text-sm font-semibold text-slate-500 mb-4" aria-label="Breadcrumb">
            <Link href="/" className="hover:underline">Home</Link> <span className="text-slate-300">/</span> Countries
          </nav>
          <h1 className="display text-[clamp(40px,6vw,72px)]">All destinations</h1>
          <p className="mt-3 text-slate-500 font-medium max-w-2xl text-[15px] leading-relaxed">
            Every country we process visas and arrival cards for, with the starting price per adult (service fee and GST included) and the usual processing time.
          </p>

          <div className="mt-8 flex flex-col md:flex-row md:items-center gap-3">
            <div className="relative w-full md:max-w-sm">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden />
              <input type="search" placeholder="Search a country..." value={search} aria-label="Search countries"
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-[52px] pl-11 pr-4 rounded-full bg-white border border-slate-300 placeholder:text-slate-500 text-base" />
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-500 md:ml-auto">
              Sort
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}
                className="h-[52px] rounded-full border border-slate-300 bg-white px-4 text-[15px] font-semibold text-slate-900">
                <option value="name">Name A to Z</option>
                <option value="price-asc">Price: low to high</option>
                <option value="price-desc">Price: high to low</option>
              </select>
            </label>
          </div>
          {kinds.length > 1 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {chip('', 'All')}
              {kinds.map((k) => chip(k, labelFor('visaSubType', k, k)))}
            </div>
          )}
        </div>
      </section>

      <section className="flex-1 py-10 px-4 sm:px-6 max-w-[1240px] mx-auto w-full">
        {loading ? (
          <CardGridSkeleton count={8} className="xl:grid-cols-4" />
        ) : failed ? (
          <div className="text-center py-20">
            <p className="text-slate-500 font-semibold">We could not load the destinations.</p>
            <button type="button" onClick={fetchCountries} className="mt-3 text-sm font-bold text-brand-900 underline">Retry</button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20">
            <MapPin className="w-12 h-12 text-slate-200 mx-auto mb-4" aria-hidden />
            <p className="text-slate-500 font-semibold text-lg">
              {search || kind ? 'No destinations match your filters.' : 'No destinations are live yet.'}
            </p>
            <p className="text-sm text-slate-400 mt-1">Ask us on WhatsApp, we may still be able to help.</p>
            <div className="mt-4 flex justify-center gap-3">
              {(search || kind) && (
                <button type="button" onClick={() => { setSearch(''); setKind(''); }} className="text-sm font-bold text-brand-900 underline">Clear filters</button>
              )}
              {biz.phones[0] && (
                <a href={whatsappHref(biz.phones[0])} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-bold text-green-700">
                  <MessageCircle className="w-4 h-4" /> WhatsApp us
                </a>
              )}
            </div>
          </div>
        ) : (
          <>
            <p className="text-sm text-slate-500 font-medium mb-5">
              {filtered.length} destination{filtered.length === 1 ? '' : 's'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {filtered.slice(0, shown).map((c) => <CountryCard key={c._id} country={c} />)}
            </div>
            {shown < filtered.length && (
              <div className="mt-8 text-center">
                <button type="button" onClick={() => setShown((n) => n + PAGE_SIZE)}
                  className="btn-key btn-key-line">
                  Load more ({filtered.length - shown} more)
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
