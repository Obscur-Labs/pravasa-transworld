'use client';
import { useEffect } from 'react';
import { useParams } from 'next/navigation';
import { STATES, kindOf } from '@/config/books';
import { getBooksEntry } from '@/lib/api';
import { rs, showDay, useLoad, type BooksEntry } from '@/lib/books';

/** An invoice on white paper, for printing or saving as PDF. The colours stay the same in dark mode. */
export default function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  const { data: x, error } = useLoad<BooksEntry>(() => getBooksEntry(id), [id]);
  // The title becomes the name of the PDF.
  useEffect(() => { if (x) document.title = x.no.replaceAll('/', '-'); }, [x]);
  if (!x) return <p className="p-10 text-center text-sm">{error}</p>;

  const { company } = x;
  const credit = x.type === 'credit';
  const taxes = ([['IGST', x.igst], ['CGST', x.cgst], ['SGST', x.sgst]] as const).filter(([, v]) => v);
  const title = credit ? 'Credit note' : !company.gstin ? 'Invoice' : !taxes.length ? 'Bill of supply' : x.items.some((y) => !y.rate) ? 'Invoice cum bill of supply' : 'Tax invoice';
  return (
    <div className="min-h-screen bg-neutral-200 py-8 text-neutral-900 [color-scheme:light] print:bg-white print:py-0">
      <style>{'@page { size: A4; margin: 14mm; }'}</style>
      <div className="mx-auto mb-4 flex max-w-[800px] justify-end px-4 print:hidden"><button type="button" onClick={() => window.print()} className="rounded-lg bg-[#2446FF] px-4 py-2 text-sm font-semibold text-white">Print or save as PDF</button></div>
      <main className="mx-auto max-w-[800px] bg-white p-6 text-sm shadow sm:p-10 print:max-w-none print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-neutral-900 pb-5">
          <div className="max-w-[60%]"><p className="text-xl font-bold">{company.name}</p><p className="mt-1 text-neutral-600">{company.address}</p><p className="text-neutral-600">{STATES[company.state]} ({company.state})</p>{company.gstin && <p className="mt-1 font-mono">GSTIN {company.gstin}</p>}</div>
          <div className="text-right"><h1 className="text-lg font-bold">{title}</h1><p className="mt-1 font-mono font-semibold">{x.no}</p><p>{showDay(x.date)}</p>{credit && x.ref && <p className="text-neutral-600">For invoice {x.ref}</p>}</div>
        </header>
        {x.cancelled && <p className="mt-4 border-2 border-red-600 p-2 text-center text-lg font-bold text-red-600">CANCELLED</p>}
        <section className="flex flex-wrap justify-between gap-4 py-5">
          <div><p className="text-xs text-neutral-500">Bill to</p><p className="font-semibold">{x.party}</p>{x.gstin && <p className="font-mono">GSTIN {x.gstin}</p>}</div>
          <div className="text-right"><p className="text-xs text-neutral-500">Place of supply</p><p>{STATES[x.state]} ({x.state})</p><p className="mt-1 text-xs text-neutral-500">Tax under reverse charge: No</p></div>
        </section>
        <table className="w-full border-collapse">
          <thead><tr className="border-y border-neutral-300 text-left text-xs text-neutral-500"><th className="py-2 pr-2 font-medium">What</th><th className="px-2 font-medium">SAC</th><th className="px-2 text-right font-medium">Amount</th><th className="px-2 text-right font-medium">GST</th><th className="py-2 pl-2 text-right font-medium">Total</th></tr></thead>
          <tbody>
            {x.items.map((y, i) => (
              <tr key={i} className="border-b border-neutral-200 align-top">
                <td className="py-2.5 pr-2">{y.text}{y.file && <span className="block font-mono text-xs text-neutral-500">{y.file}</span>}</td><td className="px-2 py-2.5">{kindOf(y.kind)?.sac}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">{rs(y.amount)}</td><td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">{y.rate ? <>{rs(y.tax)}<span className="block text-xs text-neutral-500">{y.rate}%</span></> : 'None'}</td><td className="whitespace-nowrap py-2.5 pl-2 text-right tabular-nums">{rs(y.amount + y.tax)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="ml-auto mt-4 w-full max-w-[300px] space-y-1.5">
          {([['Without GST', x.base], ...taxes, ['TCS', x.tcs], ['Rounding', x.round]] as [string, number][]).filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between"><dt className="text-neutral-600">{k}</dt><dd className="tabular-nums">{rs(v)}</dd></div>)}
          <div className="flex justify-between border-t-2 border-neutral-900 pt-2 text-base font-bold"><dt>Total</dt><dd className="tabular-nums">{rs(x.total)}</dd></div>
        </dl>
        {x.note && <p className="mt-6 text-neutral-600">{x.note}</p>}
        {x.items.some((y) => y.kind === 'fare') && <p className="mt-6 text-xs text-neutral-500">Fares and visa fees are passed on to the airline, the embassy or the visa centre. We add no GST of our own to them.</p>}
        <footer className="mt-16 flex justify-end text-right"><div><p>For {company.name}</p><p className="mt-12 border-t border-neutral-400 pt-1 text-xs text-neutral-500">Authorised signatory</p></div></footer>
      </main>
    </div>
  );
}
