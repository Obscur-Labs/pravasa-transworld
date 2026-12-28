'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { Loaded } from '@/components/accounts/parts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { STATES, TYPES } from '@/config/books';
import { getBooksGst } from '@/lib/api';
import { istToday, rs, saveCsv, showDay, useLoad, type BooksCompany, type GstRow } from '@/lib/books';

const TAXES = ['igst', 'cgst', 'sgst'] as const;
const sum = (rows: GstRow[], value: (x: GstRow) => number) => rows.reduce((all, x) => all + value(x), 0);

function Papers({ title, note, rows, ours, month }: { title: string; note: string; rows: GstRow[]; ours: boolean; month: string }) {
  const save = () => saveCsv(`gst-${ours ? 'sales' : 'bills'}-${month}`, [
    ['Date', 'Our number', 'Their number', 'Their date', 'Kind', 'Name', 'GSTIN', 'State', 'GST %', 'Taxable', 'Without GST of its own', 'IGST', 'CGST', 'SGST', 'Total', ...(ours ? [] : ['IGST taken back', 'CGST taken back', 'SGST taken back'])],
    ...rows.map((x) => [
      x.date, x.no, x.ref, x.refDate, TYPES[x.type], x.party, x.gstin, STATES[x.state] || '', x.rates.map((y) => y.rate).join(' + '), x.base / 100, x.free / 100, x.igst / 100, x.cgst / 100, x.sgst / 100, x.total / 100,
      ...(ours ? [] : TAXES.map((t) => x.claim[t] / 100)),
    ]),
  ]);
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-5">
        <div><h2 className="font-semibold text-foreground">{title}</h2><p className="text-xs text-muted-foreground">{note}</p></div>
        <Button size="sm" variant="outline" disabled={!rows.length} onClick={save}><Download className="mr-1.5 h-4 w-4" />Excel</Button>
      </div>
      {rows.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Nothing in this month</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>Paper</TableHead><TableHead className="text-right">Taxable</TableHead><TableHead className="text-right">No GST</TableHead><TableHead className="text-right">IGST</TableHead><TableHead className="text-right">CGST</TableHead><TableHead className="text-right">SGST</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.map((x) => (
              <TableRow key={x.id}>
                <TableCell className="min-w-[14rem]"><Link href={`/accounts/entries/${x.id}`} className="font-mono text-xs font-semibold text-primary hover:underline">{ours ? x.no : x.ref}</Link> {x.party}<span className="block text-xs text-muted-foreground">{[showDay(ours ? x.date : x.refDate), x.gstin || 'No GSTIN', STATES[x.state], x.total < 0 && 'credit note'].filter(Boolean).join(' · ')}</span></TableCell>
                {[x.base, x.free, x.igst, x.cgst, x.sgst, x.total].map((v, i) => <TableCell key={i} className="whitespace-nowrap text-right tabular-nums">{v ? rs(v) : ''}</TableCell>)}
              </TableRow>
            ))}
            <TableRow className="font-semibold"><TableCell>Together</TableCell>{(['base', 'free', 'igst', 'cgst', 'sgst', 'total'] as const).map((k) => <TableCell key={k} className="whitespace-nowrap text-right tabular-nums">{rs(sum(rows, (x) => x[k]))}</TableCell>)}</TableRow>
          </TableBody>
        </Table>
      )}
    </Card>
  );
}

export default function GstPage() {
  const [month, setMonth] = useState(() => istToday().slice(0, 7));
  const load = useLoad<{ company: BooksCompany; out: GstRow[]; in: GstRow[] }>(() => getBooksGst(month), [month]);
  return (
    <div className="space-y-4">
      <Input type="month" aria-label="Month" className="w-44" max={istToday().slice(0, 7)} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
      <p className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
        This counts the invoices made here. The GST register in Reports counts payments. File only one of the two, and let the accountant choose which.
      </p>
      <Loaded from={load}>
        {(d) => (
          <div className="space-y-5">
            <Card className="overflow-hidden">
              <Table>
                <TableHeader><TableRow><TableHead>{d.company.name}{d.company.gstin && `, ${d.company.gstin}`}</TableHead>{TAXES.map((t) => <TableHead key={t} className="text-right uppercase">{t}</TableHead>)}</TableRow></TableHeader>
                <TableBody>
                  {([['On our invoices', (t) => sum(d.out, (x) => x[t])], ['Taken back from supplier bills', (t) => -sum(d.in, (x) => x.claim[t])], ['Difference', (t) => sum(d.out, (x) => x[t]) - sum(d.in, (x) => x.claim[t])]] as [string, (t: (typeof TAXES)[number]) => number][]).map(([label, of], i) => (
                    <TableRow key={label} className={i === 2 ? 'font-semibold' : ''}><TableCell>{label}</TableCell>{TAXES.map((t) => <TableCell key={t} className="text-right tabular-nums">{rs(of(t))}</TableCell>)}</TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
            <Papers ours title="Our invoices" note="For GSTR-1" rows={d.out} month={month} />
            <Papers ours={false} title="Supplier bills" note="Compare them with GSTR-2B before you take the GST back" rows={d.in} month={month} />
          </div>
        )}
      </Loaded>
    </div>
  );
}
