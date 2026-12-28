import { ArrowRight } from 'lucide-react';
import { formatCurrency } from '@/lib/utils';
import { useVisaConfigLabels } from '@/lib/useVisaConfigLabels';
import type { VisaType } from '@/types';

/** One visa to choose: what it is, its facts and the price. */
export default function VisaCard({ visa, selected, adultPrice, childPrice, onClick }: {
  visa: VisaType; selected: boolean; adultPrice: number; childPrice: number; onClick: () => void;
}) {
  const { labelFor } = useVisaConfigLabels();
  const facts = [
    ['Stay', visa.stayDuration], ['Entry', visa.entry?.map((e) => labelFor('entryType', e)).join(' / ')],
    ['Valid', visa.validity], ['Ready in', visa.processingTime],
  ].filter(([, v]) => v);
  return (
    <button type="button" aria-pressed={selected} onClick={onClick}
      className={`group flex h-full flex-col rounded-[22px] border-2 bg-white p-5 text-left transition-colors hover:border-brand-600 ${selected ? 'border-brand-950' : 'border-slate-200'}`}>
      <span className="text-sm font-semibold text-slate-500">{[labelFor('visaSubType', visa.visaSubType), visa.process === 'express' ? 'Express' : ''].filter(Boolean).join(', ')}</span>
      <strong className="mt-0.5 text-[21px] font-extrabold leading-tight">{visa.name}</strong>
      <span className="mt-3 block flex-1">
        {facts.map(([name, value]) => (
          <span key={name} className="flex justify-between gap-4 border-b border-slate-200 py-1.5 text-[15px]"><span className="text-slate-500">{name}</span><b className="text-right">{value}</b></span>
        ))}
      </span>
      <span className="mt-4 flex items-center justify-between gap-3">
        <span className="leading-tight"><b className="block text-2xl font-extrabold tracking-tight">{formatCurrency(adultPrice)}</b><small className="text-sm text-slate-500">per adult{childPrice > 0 && childPrice !== adultPrice ? `, ${formatCurrency(childPrice)} per child` : ''}</small></span>
        <i className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-600 text-white transition-colors group-hover:bg-brand-950"><ArrowRight className="h-5 w-5" aria-hidden /></i>
      </span>
    </button>
  );
}
