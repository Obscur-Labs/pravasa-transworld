'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BadgeCheck, Download } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/use-toast';
import { getPaymentBook } from '@/lib/api';
import { PAYMENT_METHOD_LABELS, formatCurrency, formatDate } from '@/lib/utils';
import { BOOKING_SERVICES, BOOKING_STAGES, paidFor } from '@/lib/bookings';
import { STATUS_LABELS, type ApplicationStatus, type BookingStage, type PaymentBookData } from '@/types';

const thisMonth = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 7);

/** Text a spreadsheet cannot run as a formula. */
const cell = (v: string | number) => (typeof v === 'number' ? String(v) : `"${v.replace(/^(?=[=+\-@\t\r])/, "'").replaceAll('"', '""')}"`);

/** What is left to collect, or all money in and out of one month. */
export function PaymentBook({ view, version }: { view: 'due' | 'month'; version: number }) {
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState<PaymentBookData | null>(null);

  useEffect(() => {
    let live = true;
    setData(null);
    getPaymentBook(month)
      .then((r) => { if (live) setData(r.data.data); })
      .catch(() => toast({ title: 'Could not load payments', variant: 'destructive' }));
    return () => { live = false; };
  }, [month, version]);

  const save = () => {
    const rows = [
      ['Date', 'Number', 'Customer', 'Received', 'Returned', 'How', 'Reference', 'Note', 'Saved by', 'Cancelled'],
      ...data!.rows.map((p) => [
        formatDate(p.paidAt!), paidFor(p)?.ref || 'Deleted', p.user?.name || '', Math.max(0, p.amount), Math.max(0, -p.amount),
        PAYMENT_METHOD_LABELS[p.method] || '', p.transactionId, p.adminNote, p.verifiedByName || '', p.status === 'cancelled' ? p.failureReason : '',
      ]),
    ];
    const url = URL.createObjectURL(new Blob([`\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `payments-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const figures: [string, number | undefined][] = [
    ['Received this month', data?.received], ['Returned this month', data?.returned], ['Left to collect, all', data?.left],
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {figures.map(([label, value]) => (
          <Card key={label} className="p-4">
            <p className="text-2xl font-bold tabular-nums text-foreground">{value === undefined ? <Skeleton className="h-8 w-28" /> : formatCurrency(value)}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
          </Card>
        ))}
      </div>

      {view === 'month' && (
        <div className="flex flex-wrap items-center gap-2">
          <Input type="month" aria-label="Month" className="w-44" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          <Button variant="outline" disabled={!data?.rows.length} onClick={save}><Download className="mr-2 h-4 w-4" />Download for Excel</Button>
        </div>
      )}

      <Card>
        {!data ? (
          <div className="space-y-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : view === 'due' ? (
          data.due.length === 0 ? <EmptyState icon={BadgeCheck} title="Everything is paid" description="Applications and bookings with money left to pay show here." /> : (
            <ul className="divide-y divide-border">
              {data.due.map((a) => (
                <li key={a._id}>
                  <Link href={`/${a.service ? 'bookings' : 'applications'}/${a._id}#money`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 p-4 hover:bg-muted/50">
                    <span className="min-w-0">
                      <span className="block font-semibold text-foreground">{a.user?.name || 'Customer'} <span className="font-mono text-xs font-normal text-muted-foreground">{a.referenceId}</span></span>
                      <span className="block text-xs text-muted-foreground">{a.service ? `${BOOKING_SERVICES[a.service].label}, ${a.title}` : `${a.country?.name}, ${a.visaType?.name}`} &middot; {a.service ? BOOKING_STAGES[a.status as BookingStage].label : STATUS_LABELS[a.status as ApplicationStatus]}, opened {formatDate(a.createdAt)}</span>
                    </span>
                    <span className="text-right">
                      <span className="block font-bold tabular-nums text-foreground">{formatCurrency(a.due)}</span>
                      <span className="block text-xs text-muted-foreground">{a.paid ? `${formatCurrency(a.paid)} paid` : 'Nothing paid'}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        ) : data.rows.length === 0 ? <EmptyState icon={BadgeCheck} title="No payments in this month" description="Pick another month." /> : (
          <ul className="divide-y divide-border">
            {data.rows.map((p) => {
              const off = p.status === 'cancelled';
              const on = paidFor(p);
              return (
                <li key={p._id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 p-4">
                  <span className="min-w-0">
                    <span className="block font-semibold text-foreground">{p.user?.name || 'Customer'}{' '}
                      {on
                        ? <Link href={`${on.href}#money`} className="font-mono text-xs font-normal text-muted-foreground hover:underline">{on.ref}</Link>
                        : <span className="text-xs font-normal text-muted-foreground">Deleted</span>}
                    </span>
                    <span className="block break-words text-xs text-muted-foreground">
                      {[formatDate(p.paidAt!), PAYMENT_METHOD_LABELS[p.method], p.transactionId, p.verifiedByName, p.adminNote].filter(Boolean).join(' · ')}
                    </span>
                    {off && <span className="block text-xs text-destructive">{p.failureReason}</span>}
                  </span>
                  <span className="flex items-center gap-3">
                    {off ? <Badge variant="secondary">Cancelled</Badge> : p.amount < 0 && <Badge variant="secondary">Returned</Badge>}
                    <b className={`tabular-nums ${off ? 'text-muted-foreground line-through' : 'text-foreground'}`}>{formatCurrency(p.amount)}</b>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
