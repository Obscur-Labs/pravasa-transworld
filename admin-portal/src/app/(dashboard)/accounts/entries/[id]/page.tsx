'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FileText, Loader2, Printer, Upload } from 'lucide-react';
import { Loaded, useBooks } from '@/components/accounts/parts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from '@/components/ui/use-toast';
import { STATES, TYPES, isOurs, kindOf } from '@/config/books';
import { addBooksPaper, cancelBooksEntry, getBooksEntry, getBooksPaper } from '@/lib/api';
import { messageOf, rs, showDay, useLoad, type BooksEntry } from '@/lib/books';
import { usePermissions } from '@/lib/usePermissions';

export default function EntryPage() {
  const { id } = useParams<{ id: string }>();
  const { reload: reloadAll } = useBooks();
  const { isSuperAdmin } = usePermissions();
  const load = useLoad<BooksEntry>(() => getBooksEntry(id), [id]);
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<{ data: { message?: string } }>) => {
    setBusy(true);
    try {
      toast({ title: (await work()).data.message, variant: 'success' });
      setReason(null);
      load.reload();
      reloadAll();
    } catch (err) {
      toast({ title: 'Could not save', description: messageOf(err), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };
  const showPaper = async () => {
    // Opened first, so the browser does not block it as a pop-up.
    const tab = window.open('', '_blank');
    try {
      const { url } = (await getBooksPaper(id)).data.data;
      if (tab) tab.location.href = url;
    } catch (err) {
      tab?.close();
      toast({ title: 'Could not open the file', description: messageOf(err), variant: 'destructive' });
    }
  };

  return (
    <Loaded from={load}>
      {(x) => {
        const facts: [string, React.ReactNode][] = [
          ['Date', showDay(x.date)], ['Name', x.party && <>{x.party}{x.gstin && <span className="block font-mono text-xs text-muted-foreground">{x.gstin}</span>}</>], ['Reference', x.ref],
          ['Date on the bill', x.type.startsWith('bill') && showDay(x.refDate)], ['Place of supply', x.state && STATES[x.state]], ['Note', x.note], ['Saved by', x.by],
        ];
        return (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex flex-wrap items-center gap-2 font-mono text-xl font-bold text-foreground">{x.no}{x.cancelled && <Badge variant="destructive">Cancelled</Badge>}</h2>
                <p className="text-sm text-muted-foreground">{TYPES[x.type]}{x.auto && ', came from the portal by itself'}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {isOurs(x.type) && <Button asChild variant="outline"><a href={`/print/invoice/${x.id}`} target="_blank" rel="noreferrer"><Printer className="mr-1.5 h-4 w-4" />Print or save as PDF</a></Button>}
                {x.paper ? <Button variant="outline" onClick={showPaper}><FileText className="mr-1.5 h-4 w-4" />Open the paper</Button> : !x.auto && !isOurs(x.type) && (
                  <Button asChild variant="outline"><label className="cursor-pointer"><Upload className="mr-1.5 h-4 w-4" />Add the paper<input type="file" className="sr-only" accept=".pdf,image/*" disabled={busy} onChange={(e) => { const file = e.target.files?.[0]; if (file) run(() => addBooksPaper(id, file)); }} /></label></Button>
                )}
              </div>
            </div>
            {x.cancelled && <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{x.cancelled}, {x.cancelledBy}. It no longer counts.</p>}
            <div className="grid items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
              <Card className="p-5"><dl className="space-y-3 text-sm">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="break-words font-medium text-foreground">{v}</dd></div>)}</dl></Card>
              <div className="space-y-5">
                {x.items.length > 0 && (
                  <Card className="overflow-hidden">
                    <Table>
                      <TableHeader><TableRow><TableHead>Line</TableHead><TableHead className="text-right">Without GST</TableHead><TableHead className="text-right">GST</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {x.items.map((y, i) => (
                          <TableRow key={i}>
                            <TableCell><span className="font-medium text-foreground">{y.text}</span><span className="block text-xs text-muted-foreground">{[kindOf(y.kind)?.name, y.file, !isOurs(x.type) && y.rate > 0 && (y.claim ? 'GST taken back' : 'GST is a cost')].filter(Boolean).join(' · ')}</span></TableCell>
                            <TableCell className="text-right tabular-nums">{rs(y.amount)}</TableCell><TableCell className="whitespace-nowrap text-right tabular-nums">{y.rate ? `${rs(y.tax)} (${y.rate}%)` : ''}</TableCell>
                          </TableRow>
                        ))}
                        {([['Discount', -x.discount], ['Commission', -x.commission], ['TDS', x.tds], ['TCS', x.tcs], ['Rounding', x.round]] as const).filter(([, v]) => v).map(([k, v]) => (
                          <TableRow key={k}><TableCell className="text-muted-foreground">{k}</TableCell><TableCell className="text-right tabular-nums">{rs(v)}</TableCell><TableCell /></TableRow>
                        ))}
                        <TableRow className="font-semibold"><TableCell>Total</TableCell><TableCell colSpan={2} className="text-right tabular-nums">{rs(x.total)}</TableCell></TableRow>
                      </TableBody>
                    </Table>
                  </Card>
                )}
                <Card className="overflow-hidden">
                  <Table>
                    <TableHeader><TableRow><TableHead>Ledger</TableHead><TableHead className="text-right">Debit</TableHead><TableHead className="text-right">Credit</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {x.lines.map((y, i) => (
                        <TableRow key={i}><TableCell><Link href={`/accounts/ledgers/${y.id}`} className="hover:underline">{y.name}</Link></TableCell><TableCell className="text-right tabular-nums">{y.amount > 0 && rs(y.amount)}</TableCell><TableCell className="text-right tabular-nums">{y.amount < 0 && rs(-y.amount)}</TableCell></TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Card>
                {isSuperAdmin && !x.auto && !x.cancelled && (reason === null
                  ? <Button variant="outline" onClick={() => setReason('')}>Cancel this entry</Button>
                  : (
                    <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(() => cancelBooksEntry(id, reason)); }}>
                      <Input autoFocus aria-label="Why is it wrong?" placeholder="Why is it wrong?" className="max-w-sm" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
                      <Button type="submit" variant="destructive" disabled={busy || !reason.trim()}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Cancel the entry</Button><Button type="button" variant="outline" onClick={() => setReason(null)}>Keep it</Button>
                    </form>
                  ))}
                {x.auto && !x.cancelled && <p className="text-sm text-muted-foreground">If it is wrong, correct it in <Link href="/payments" className="text-primary hover:underline">Payments</Link> or on the B2B Agents page. The change comes here by itself.</p>}
              </div>
            </div>
          </div>
        );
      }}
    </Loaded>
  );
}
