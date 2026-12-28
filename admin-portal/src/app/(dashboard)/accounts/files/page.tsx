'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Download, TrendingUp } from 'lucide-react';
import { Loaded, Span } from '@/components/accounts/parts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { yearStart } from '@/config/books';
import { getBooksFiles } from '@/lib/api';
import { istToday, rs, saveCsv, useLoad, type FileProfitRow } from '@/lib/books';
import { usePermissions } from '@/lib/usePermissions';

export default function FilesPage() {
  const { can } = usePermissions();
  const [span, setSpan] = useState(() => ({ from: yearStart(istToday()), to: istToday() }));
  const load = useLoad<{ rows: FileProfitRow[]; loose: number }>(() => getBooksFiles(span), [span]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Span value={span} onValue={setSpan} />
        <Button size="sm" variant="outline" disabled={!load.data?.rows.length} onClick={() => saveCsv(`profit-by-file-${span.to}`, [
          ['Number', 'Customer', 'What', 'Sold', 'Cost', 'Commission and discount', 'Profit', 'Invoice made'], ...load.data!.rows.map((x) => [x.no, x.name, x.about, x.sold / 100, x.cost / 100, x.earned / 100, x.profit / 100, x.invoiced ? 'Yes' : 'No']),
        ])}><Download className="mr-1.5 h-4 w-4" />Excel</Button>
      </div>
      <p className="text-sm text-muted-foreground">Every application and booking with an invoice or a supplier bill in this time, without GST. Office costs are not taken off.</p>
      <Loaded from={load}>
        {({ rows, loose }) => (
          <>
            {loose > 0 && <p className="text-sm text-warning">{loose} line{loose === 1 ? '' : 's'} of bills and invoices have no application or booking, so they are not in this list.</p>}
            <Card className="overflow-hidden">
              {rows.length === 0 ? <EmptyState icon={TrendingUp} title="Nothing in this time" description="Add a supplier bill or an invoice with the number of the application or booking." /> : (
                <Table>
                  <TableHeader><TableRow><TableHead>Application or booking</TableHead><TableHead className="text-right">Sold</TableHead><TableHead className="text-right">Cost</TableHead><TableHead className="text-right">Commission</TableHead><TableHead className="text-right">Profit</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {rows.map((x) => (
                      <TableRow key={x.no}>
                        <TableCell className="min-w-[14rem]">
                          {x.kind && can(x.kind) ? <Link href={`/${x.kind}/${x.id}`} className="font-mono text-xs font-semibold text-primary hover:underline">{x.no}</Link> : <span className="font-mono text-xs font-semibold">{x.no}</span>} {!x.invoiced && <Badge variant="warning">No invoice yet</Badge>}
                          <span className="block text-sm text-foreground">{x.name || 'Deleted'}</span><span className="block text-xs text-muted-foreground">{x.about}</span>
                        </TableCell>
                        {[x.sold, x.cost, x.earned].map((v, i) => <TableCell key={i} className="whitespace-nowrap text-right tabular-nums">{v ? rs(v) : ''}</TableCell>)}
                        <TableCell className={`whitespace-nowrap text-right font-semibold tabular-nums ${x.profit < 0 ? 'text-destructive' : 'text-success'}`}>{rs(x.profit)}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="font-semibold"><TableCell>Together</TableCell>{(['sold', 'cost', 'earned', 'profit'] as const).map((k) => <TableCell key={k} className="whitespace-nowrap text-right tabular-nums">{rs(rows.reduce((all, x) => all + x[k], 0))}</TableCell>)}</TableRow>
                  </TableBody>
                </Table>
              )}
            </Card>
          </>
        )}
      </Loaded>
    </div>
  );
}
