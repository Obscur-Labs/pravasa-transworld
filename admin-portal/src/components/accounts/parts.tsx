'use client';
import { createContext, useContext, useState } from 'react';
import Link from 'next/link';
import { BookOpenText, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from '@/components/ui/use-toast';
import { GROUPS, STATES, TYPES, isProfit, type GroupId } from '@/config/books';
import { saveBooksLedger } from '@/lib/api';
import { amountText, istToday, messageOf, rs, showDay, toPaise, toRupees, type BooksLedger, type BooksOverview, type BooksRow } from '@/lib/books';

const Books = createContext<{ overview: BooksOverview; reload: () => void } | null>(null);
export const BooksProvider = Books.Provider;
export const useBooks = () => useContext(Books)!;

export const Field = ({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) => (
  <label className={`block text-sm font-medium text-foreground ${className}`}>{label}<span className="mt-1 block font-normal">{children}</span></label>
);

export const Amount = ({ value, onValue, ...props }: Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange'> & { value: string; onValue: (v: string) => void }) => (
  <Input inputMode="decimal" className="text-right tabular-nums" value={value} onChange={(e) => onValue(amountText(e.target.value))} {...props} />
);

/** The ledgers of some groups, sorted into those groups. */
export function LedgerSelect({ ledgers, groups, value, onValue, empty = 'Choose', ...props }: Omit<React.ComponentProps<typeof NativeSelect>, 'value' | 'onChange'> & {
  ledgers: BooksLedger[]; groups?: GroupId[]; value: string; onValue: (id: string) => void; empty?: string;
}) {
  return (
    <NativeSelect value={value} onChange={(e) => onValue(e.target.value)} {...props}>
      <option value="">{empty}</option>
      {GROUPS.filter((g) => !groups || groups.includes(g.id)).map((g) => {
        const rows = ledgers.filter((x) => x.group === g.id);
        return rows.length > 0 && <optgroup key={g.id} label={g.name}>{rows.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>;
      })}
    </NativeSelect>
  );
}

export const StateSelect = ({ value, onValue, empty }: { value: string; onValue: (v: string) => void; empty?: string }) => (
  <NativeSelect value={value} onChange={(e) => onValue(e.target.value)}>
    {empty !== undefined && <option value="">{empty}</option>}
    {Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
  </NativeSelect>
);

/** The first and the last day of a report. */
export function Span({ value, onValue }: { value: { from: string; to: string }; onValue: (v: { from: string; to: string }) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input type="date" aria-label="From" className="h-9 w-40" value={value.from} max={value.to} onChange={(e) => e.target.value && onValue({ ...value, from: e.target.value })} />
      <span className="text-sm text-muted-foreground">to</span>
      <Input type="date" aria-label="To" className="h-9 w-40" value={value.to} min={value.from} max={istToday()} onChange={(e) => e.target.value && onValue({ ...value, to: e.target.value })} />
    </div>
  );
}

/** Loading and mistakes look the same on every page of the accounts. */
export function Loaded<T>({ from, children }: { from: { data: T | null; error: string }; children: (data: T) => React.ReactNode }) {
  if (from.error) return <EmptyState icon={BookOpenText} title={from.error} />;
  if (!from.data) return <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</div>;
  return <>{children(from.data)}</>;
}

export function EntryTable({ rows }: { rows: BooksRow[] }) {
  return (
    <Table>
      <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Number</TableHead><TableHead>What</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
      <TableBody>
        {rows.map((x) => (
          <TableRow key={x.id} className={x.cancelled ? 'opacity-60' : ''}>
            <TableCell className="whitespace-nowrap text-muted-foreground">{showDay(x.date)}</TableCell>
            <TableCell className="whitespace-nowrap"><Link href={`/accounts/entries/${x.id}`} className="font-mono text-xs font-semibold text-primary hover:underline">{x.no}</Link></TableCell>
            <TableCell className="min-w-[14rem]">
              <span className="font-medium text-foreground">{x.party || x.note}</span> {x.cancelled && <Badge variant="destructive">Cancelled</Badge>}
              <span className="block text-xs text-muted-foreground">{[TYPES[x.type], x.ref, x.party && x.note].filter(Boolean).join(' · ')}</span>
            </TableCell>
            <TableCell className={`whitespace-nowrap text-right font-semibold tabular-nums ${x.cancelled ? 'line-through' : ''}`}>{rs(x.total)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

const EMPTY = { name: '', group: 'suppliers' as GroupId, gstin: '', state: '', opening: '', side: '1' };

/** Adds a ledger, or changes one. */
export function LedgerDialog({ open, ledger, group, onClose, onSaved }: {
  open: boolean; ledger?: BooksLedger; group?: GroupId; onClose: () => void; onSaved: (ledger: BooksLedger) => void;
}) {
  const start = () => (ledger
    ? { name: ledger.name, group: ledger.group, gstin: ledger.gstin, state: ledger.state, opening: toRupees(Math.abs(ledger.opening)), side: ledger.opening < 0 ? '-1' : '1' }
    : { ...EMPTY, group: group || EMPTY.group, side: '-1' });
  const [form, setForm] = useState(start);
  const [busy, setBusy] = useState(false);
  const [was, setWas] = useState(open);
  if (was !== open) { setWas(open); if (open) setForm(start()); }

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    // This can stand inside another form, which must not be sent with it.
    e.stopPropagation();
    setBusy(true);
    try {
      const r = await saveBooksLedger(ledger?.id || '', { ...form, opening: isProfit(form.group) ? 0 : toPaise(form.opening) * Number(form.side) });
      toast({ title: r.data.message, variant: 'success' });
      onSaved(r.data.data);
      onClose();
    } catch (err) {
      toast({ title: 'Could not save', description: messageOf(err), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{ledger ? `Edit ${ledger.name}` : group === 'suppliers' ? 'Add a supplier' : 'Add a ledger'}</DialogTitle></DialogHeader>
        <form onSubmit={save} className="grid gap-4 px-6 pb-6 sm:grid-cols-2">
          <Field label="Name" className="sm:col-span-2"><Input autoFocus maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Group" className="sm:col-span-2">
            <NativeSelect value={form.group} disabled={!!ledger && (!!ledger.key || ledger.customer)} onChange={(e) => setForm({ ...form, group: e.target.value as GroupId })}>
              {GROUPS.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </NativeSelect>
          </Field>
          {['clients', 'suppliers'].includes(form.group) && (
            <>
              <Field label="GSTIN, if they have one"><Input className="font-mono uppercase" maxLength={15} value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} /></Field>
              <Field label="State"><StateSelect value={form.gstin ? form.gstin.slice(0, 2) : form.state} onValue={(state) => setForm({ ...form, state })} empty="Same as ours" /></Field>
            </>
          )}
          {!isProfit(form.group) && (
            <>
              <Field label="Opening balance, ₹"><Amount value={form.opening} onValue={(opening) => setForm({ ...form, opening })} /></Field>
              <Field label="On the first day">
                <NativeSelect value={form.side} onChange={(e) => setForm({ ...form, side: e.target.value })}><option value="1">We have or get it (Dr)</option><option value="-1">We owe it (Cr)</option></NativeSelect>
              </Field>
            </>
          )}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !form.name.trim()}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Save</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
