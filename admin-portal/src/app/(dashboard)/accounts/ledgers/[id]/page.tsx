'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Download, Pencil } from 'lucide-react';
import { LedgerDialog, Loaded, Span } from '@/components/accounts/parts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TYPES, groupOf, yearStart } from '@/config/books';
import { getBooksLedger } from '@/lib/api';
import { drCr, istToday, rs, saveCsv, showDay, useLoad, type BooksStatement } from '@/lib/books';

export default function LedgerPage() {
  const { id } = useParams<{ id: string }>();
  const [span, setSpan] = useState(() => ({ from: yearStart(istToday()), to: istToday() }));
  const [editing, setEditing] = useState(false);
  const load = useLoad<BooksStatement>(() => getBooksLedger(id, span), [id, span]);
  return (
    <Loaded from={load}>
      {({ ledger, start, end, rows }) => (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-xl font-bold text-foreground">{ledger.name}</h2><p className="text-sm text-muted-foreground">{[groupOf(ledger.group)?.name, ledger.gstin].filter(Boolean).join(' · ')}</p></div>
            <div className="flex flex-wrap items-center gap-2">
              <Span value={span} onValue={setSpan} />
              <Button size="sm" variant="outline" onClick={() => saveCsv(`ledger-${ledger.name.replace(/[^\w]+/g, '-')}`, [
                ['Date', 'Number', 'Kind', 'With', 'Reference', 'Note', 'Debit', 'Credit', 'Balance'], [span.from, '', 'Opening balance', '', '', '', '', '', start / 100],
                ...rows.map((x) => [x.date, x.no, TYPES[x.type], x.others, x.ref, x.note, Math.max(0, x.amount) / 100, Math.max(0, -x.amount) / 100, x.balance / 100]),
              ])}><Download className="mr-1.5 h-4 w-4" />Excel</Button>
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}><Pencil className="mr-1.5 h-4 w-4" />Edit</Button>
            </div>
          </div>
          <Card className="overflow-hidden">
            <Table>
              <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Entry</TableHead><TableHead className="text-right">Debit</TableHead><TableHead className="text-right">Credit</TableHead><TableHead className="text-right">Balance</TableHead></TableRow></TableHeader>
              <TableBody>
                <TableRow><TableCell className="text-muted-foreground">{showDay(span.from)}</TableCell><TableCell className="text-muted-foreground" colSpan={3}>Opening balance</TableCell><TableCell className="whitespace-nowrap text-right tabular-nums">{drCr(start)}</TableCell></TableRow>
                {rows.map((x) => (
                  <TableRow key={x.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{showDay(x.date)}</TableCell>
                    <TableCell className="min-w-[14rem]"><Link href={`/accounts/entries/${x.id}`} className="font-mono text-xs font-semibold text-primary hover:underline">{x.no}</Link> <span className="text-foreground">{x.others}</span><span className="block text-xs text-muted-foreground">{[TYPES[x.type], x.ref, x.note].filter(Boolean).join(' · ')}</span></TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{x.amount > 0 && rs(x.amount)}</TableCell><TableCell className="whitespace-nowrap text-right tabular-nums">{x.amount < 0 && rs(-x.amount)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{drCr(x.balance)}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="font-semibold"><TableCell>{showDay(span.to)}</TableCell><TableCell colSpan={3}>Closing balance</TableCell><TableCell className="whitespace-nowrap text-right tabular-nums">{drCr(end)}</TableCell></TableRow>
              </TableBody>
            </Table>
          </Card>
          <LedgerDialog open={editing} ledger={ledger} onClose={() => setEditing(false)} onSaved={load.reload} />
        </div>
      )}
    </Loaded>
  );
}
