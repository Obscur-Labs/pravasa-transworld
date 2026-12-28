import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { countryPhoto } from '@/lib/countryPhoto';
import { formatCurrency } from '@/lib/utils';
import type { Country } from '@/types';

/** Photo card for one country. The photo melts into the white part that holds the facts. */
export default function CountryCard({ country }: { country: Country }) {
  const photo = countryPhoto(country);
  const count = country.visaTypeCount ?? 0;
  return (
    <Link href={`/countries/${country.slug || country._id}`}
      className="relative flex h-full flex-col overflow-hidden rounded-[28px] bg-white shadow-[0_8px_24px_rgb(11_11_13/.13)] transition-transform duration-200 hover:-translate-y-1 motion-reduce:transform-none">
      <div className="aspect-[1/.78] bg-slate-100">
        {photo
          ? <img src={photo} alt="" loading="lazy" className="h-full w-full object-cover" />
          : <span className="flex h-full items-center justify-center pb-8"><img src={`https://flagcdn.com/w160/${country.flag}.png`} alt="" loading="lazy" className="w-24 rounded-lg shadow-md" /></span>}
      </div>
      {count > 0 && <b className="absolute left-3 top-3 rounded-full bg-white px-3.5 py-1 text-[15px]">{count} {count === 1 ? 'option' : 'options'}</b>}
      <i className="absolute right-3 top-3 grid h-[34px] w-[34px] place-items-center rounded-full bg-brand-600 text-white"><ArrowRight className="h-[18px] w-[18px]" aria-hidden /></i>
      <div className="relative -mt-10 flex-1 px-5 pb-5">
        <div aria-hidden className="absolute inset-x-0 bottom-[calc(100%-44px)] h-[126px] bg-gradient-to-b from-white/0 via-white/80 to-white" />
        <div className="relative">
          <strong className="block truncate text-[23px] font-bold leading-tight">{country.name}</strong>
          <span className="flex items-center gap-1.5 text-[15px] font-bold text-brand-600">
            <Check className="h-4 w-4" aria-hidden />{country.arrivalCard && count <= 1 ? 'Arrival card' : 'Apply online'}
          </span>
          <span className="mt-3.5 flex justify-between gap-3 text-sm text-slate-500">
            <span><b className="block text-xl text-slate-900">{country.fromPrice != null ? formatCurrency(country.fromPrice) : 'Ask us'}</b>{country.fromPrice != null ? 'from, per adult' : 'for the price'}</span>
            {country.processingTime && <span className="text-right"><b className="block text-xl text-slate-900">{country.processingTime}</b>to get it</span>}
          </span>
        </div>
      </div>
    </Link>
  );
}
