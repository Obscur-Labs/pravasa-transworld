'use client';
import Link from 'next/link';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { getBooksCosts } from '@/lib/api';
import { rs, useLoad, type BooksCosts } from '@/lib/books';

/** What suppliers take for this application or booking, and what is left for us. Admins only. */
export function CostsCard({ no }: { no: string }) {
  const { data, error } = useLoad<BooksCosts>(() => getBooksCosts(no), [no]);
  const p = data?.profit;
  return (
    <Card>
      <CardContent className="p-5">
        <h2 className="font-semibold text-foreground">Costs and profit</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">Only admins see this. All without GST.</p>
        {error ? <p className="mt-3 text-sm text-muted-foreground">{error}</p> : !data || !p ? <Skeleton className="mt-3 h-20 w-full" /> : (
          <>
            {data.bills.length > 0 && (
              <ul className="mt-3 divide-y divide-border text-sm">
                {data.bills.map((b) => (
                  <li key={b.id}>
                    <Link href={`/accounts/entries/${b.id}`} className="flex justify-between gap-3 py-2 hover:underline">
                      <span className="min-w-0 truncate">{b.party} <span className="text-xs text-muted-foreground">{b.ref}</span></span><span className="shrink-0 tabular-nums">{rs(b.amount)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {p.bills ? (
              <dl className="mt-2 space-y-1.5 border-t border-border pt-3 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Our price{p.invoiced ? '' : ', no invoice yet'}</dt><dd className="tabular-nums">{rs(p.value)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Costs</dt><dd className="tabular-nums">{rs(-p.cost)}</dd></div>
                {p.earned !== 0 && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Commission and discount</dt><dd className="tabular-nums">{rs(p.earned)}</dd></div>}
                <div className="flex justify-between gap-3 border-t border-border pt-2 font-semibold"><dt>Profit</dt><dd className={p.profit < 0 ? 'tabular-nums text-destructive' : 'tabular-nums text-success'}>{rs(p.profit)}</dd></div>
              </dl>
            ) : <p className="mt-3 text-sm text-muted-foreground">No supplier bill yet, so the profit is not known.</p>}
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium text-primary">
              <Link className="hover:underline" href={`/accounts/bill?file=${no}`}>Add a supplier bill</Link>
              {data.invoices.length
                ? data.invoices.map((x) => <Link key={x.id} className="hover:underline" href={`/accounts/entries/${x.id}`}>{x.no}</Link>)
                : <Link className="hover:underline" href={`/accounts/invoice?file=${no}`}>Make the invoice</Link>}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
