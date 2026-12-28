'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Loader2, Plus, X } from 'lucide-react';
import { Amount, Field, LedgerSelect, Loaded, useBooks } from '@/components/accounts/parts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { toast } from '@/components/ui/use-toast';
import { GROUPS } from '@/config/books';
import { addBooksEntry, getBooksForm } from '@/lib/api';
import { istToday, messageOf, rs, toPaise, useLoad, type BooksForm } from '@/lib/books';

const KINDS = [
  ['payment', 'Money out', 'To a supplier, or for rent, salary and other office costs.'], ['receipt', 'Money in', 'Interest, a loan, or money back from a supplier.'],
  ['transfer', 'Bank and cash', 'Cash put in the bank, or taken from it.'], ['journal', 'Journal', 'For the accountant: moves an amount between ledgers without money.'],
] as const;
type Kind = (typeof KINDS)[number][0];
const journalLine = () => ({ ledger: '', amount: '', side: '1' });

function MoneyForm({ form }: { form: BooksForm }) {
  const { reload } = useBooks();
  const { company, ledgers } = form;
  const main = ledgers.find((x) => x.key === 'bank')?.id || '';
  const empty = () => ({ form: crypto.randomUUID(), date: istToday(), money: main, other: '', amount: '', tds: '', ref: '', note: '' });
  const [kind, setKind] = useState<Kind>('payment');
  const [data, setData] = useState(empty);
  const [lines, setLines] = useState(() => [journalLine(), { ...journalLine(), side: '-1' }]);
  const [saved, setSaved] = useState<{ id: string; no: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (x: Partial<ReturnType<typeof empty>>) => setData({ ...data, ...x });
  const move = kind === 'transfer';
  const off = lines.reduce((all, x) => all + toPaise(x.amount) * Number(x.side), 0);
  const others = GROUPS.map((g) => g.id).filter((id) => !['bank', 'cash'].includes(id));
  // The payments of customers are saved in the portal and come here by themselves.
  const choices = ledgers.filter((x) => !(company.main && x.customer));
  const ready = kind === 'journal'
    ? !off && data.note.trim() && lines.every((x) => x.ledger && toPaise(x.amount) > 0)
    : data.money && data.other && data.other !== data.money && toPaise(data.amount) > 0;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await addBooksEntry({
        ...data, type: kind, amount: toPaise(data.amount), tds: toPaise(data.tds), lines: lines.map((x) => ({ ledger: x.ledger, amount: toPaise(x.amount) * Number(x.side) })),
      });
      toast({ title: r.data.message, variant: 'success' });
      setSaved(r.data.data);
      setData({ ...empty(), date: data.date, money: data.money });
      setLines([journalLine(), { ...journalLine(), side: '-1' }]);
      reload();
    } catch (err) {
      toast({ title: 'Could not save', description: messageOf(err), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-4">
      <div role="tablist" className="flex flex-wrap gap-1.5">
        {KINDS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={kind === key} onClick={() => { setKind(key); set({ other: '' }); }}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${kind === key ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:text-foreground'}`}>{label}</button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{KINDS.find(([key]) => key === kind)![2]} {company.main && !move && <>Money of customers is saved in <Link href="/payments" className="text-primary hover:underline">Payments</Link> and comes here by itself.</>}</p>
      <Card>
        <form onSubmit={save} className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Date"><Input type="date" max={istToday()} value={data.date} onChange={(e) => set({ date: e.target.value })} /></Field>
          <Field label="Reference"><Input maxLength={60} placeholder="UTR or cheque" value={data.ref} onChange={(e) => set({ ref: e.target.value })} /></Field>
          {kind === 'journal' ? (
            <div className="space-y-3 sm:col-span-2">
              {lines.map((x, i) => {
                const change = (y: Partial<typeof x>) => setLines(lines.map((z, j) => (j === i ? { ...z, ...y } : z)));
                return (
                  <div key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_9rem_8rem_auto]">
                    <LedgerSelect aria-label={`Ledger ${i + 1}`} className="col-span-2 sm:col-span-1" ledgers={ledgers} value={x.ledger} onValue={(ledger) => change({ ledger })} />
                    <NativeSelect aria-label="Side" value={x.side} onChange={(e) => change({ side: e.target.value })}><option value="1">Debit</option><option value="-1">Credit</option></NativeSelect>
                    <Amount aria-label="Amount" placeholder="₹" value={x.amount} onValue={(amount) => change({ amount })} />
                    <Button type="button" variant="ghost" size="icon" aria-label={`Remove line ${i + 1}`} disabled={lines.length < 3} onClick={() => setLines(lines.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
                  </div>
                );
              })}
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" size="sm" variant="outline" onClick={() => setLines([...lines, { ...journalLine(), side: off > 0 ? '-1' : '1' }])}><Plus className="mr-1.5 h-4 w-4" />Add a line</Button>
                {off !== 0 && <span className="text-sm text-destructive">{rs(Math.abs(off))} more on the {off > 0 ? 'debit' : 'credit'} side</span>}
              </div>
            </div>
          ) : (
            <>
              <Field label={move ? 'From' : kind === 'receipt' ? 'It came into' : 'Paid from'}><LedgerSelect ledgers={ledgers} groups={['bank', 'cash']} value={data.money} onValue={(money) => set({ money })} /></Field>
              <Field label={move ? 'To' : kind === 'receipt' ? 'From whom or for what' : 'To whom or for what'}><LedgerSelect ledgers={choices} groups={move ? ['bank', 'cash'] : others} value={data.other} onValue={(other) => set({ other })} /></Field>
              <Field label="Amount, ₹"><Amount value={data.amount} onValue={(amount) => set({ amount })} /></Field>
              {!move && <Field label={kind === 'receipt' ? 'TDS they cut, ₹' : 'TDS we cut, ₹'}><Amount value={data.tds} onValue={(tds) => set({ tds })} /></Field>}
            </>
          )}
          <Field label={kind === 'journal' ? 'What it is for' : 'Note'} className="sm:col-span-2"><Input maxLength={300} value={data.note} onChange={(e) => set({ note: e.target.value })} /></Field>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <Button type="submit" disabled={busy || !ready}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Save</Button>
            {saved && <span className="text-sm text-muted-foreground">Saved as <Link href={`/accounts/entries/${saved.id}`} className="font-mono text-primary hover:underline">{saved.no}</Link></span>}
          </div>
        </form>
      </Card>
    </div>
  );
}

export default function MoneyPage() {
  return <Loaded from={useLoad<BooksForm>(getBooksForm, [])}>{(form) => <MoneyForm form={form} />}</Loaded>;
}
