'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, BadgeCheck, Copy, RefreshCw, Settings2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/use-toast';
import { PaymentReviewActions } from '@/components/shared/payment-review-actions';
import { PaymentBook } from '@/components/applications/payment-book';
import { getPendingPayments } from '@/lib/api';
import { useSocket } from '@/components/providers/SocketProvider';
import { PaymentProofLink } from '@/components/shared/payment-proof-link';
import { PAYMENT_METHOD_LABELS, deadlineLabel, formatCurrency, formatDateTimeIST, timeAgo } from '@/lib/utils';
import { usePermissions } from '@/lib/usePermissions';
import { paidFor } from '@/lib/bookings';
import type { PaymentQueueTab, PendingPayment } from '@/types';

const TABS: { key: PaymentQueueTab; label: string }[] = [
  { key: 'pending', label: 'To verify' },
  { key: 'mismatch', label: 'Mismatch' },
  { key: 'approved_today', label: 'Approved today' },
  { key: 'rejected', label: 'Rejected (30 days)' },
];

const BOOKS = [{ key: 'due', label: 'Left to collect' }, { key: 'month', label: 'All payments' }] as const;

const HOUR = 60 * 60 * 1000;

// verifyBy is set at submission; fall back to the current setting for anything without it.
const deadlineOf = (p: PendingPayment, hours: number) =>
  p.verifyBy || (p.submittedAt ? new Date(new Date(p.submittedAt).getTime() + hours * HOUR).toISOString() : null);

export default function PaymentVerificationPage() {
  const { can } = usePermissions();
  const [payments, setPayments] = useState<PendingPayment[]>([]);
  const [hours, setHours] = useState(24);
  const [upiId, setUpiId] = useState('');
  const [methods, setMethods] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<PaymentQueueTab>('pending');
  const [book, setBook] = useState<'due' | 'month' | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [, setTick] = useState(0);
  const { paymentsVersion } = useSocket();

  const load = useCallback(() => {
    setLoading(true);
    getPendingPayments(tab)
      .then((r) => {
        setPayments(r.data.data.payments || []);
        setCounts(r.data.data.counts || {});
        setHours(r.data.data.verificationHours || 24);
        setUpiId(r.data.data.upiId || '');
        setMethods(r.data.data.methods || []);
      })
      .catch(() => toast({ title: 'Could not load payments', variant: 'destructive' }))
      .finally(() => setLoading(false));
  }, [tab]);

  // Refetch when a payment arrives or another admin handles one.
  useEffect(() => { load(); }, [load, paymentsVersion]);

  // Keep the countdowns moving without refetching.
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60 * 1000);
    return () => clearInterval(id);
  }, []);

  const copy = (value: string) => {
    navigator.clipboard.writeText(value).then(
      () => toast({ title: 'Reference copied' }),
      () => toast({ title: value }),
    );
  };

  const open = tab === 'pending' || tab === 'mismatch';
  const overdueCount = open ? payments.filter((p) => { const d = deadlineOf(p, hours); return d && deadlineLabel(d).overdue; }).length : 0;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1400px] mx-auto">
      <PageHeader
        title="Payments"
        description={`Match each payment customers sent with the bank statement${upiId ? ` (UPI ${upiId})` : ''} within ${hours} hours. See what is left to collect, and every payment by month.`}
        action={
          <div className="flex gap-2">
            {can('paymentSettings') && <Button variant="outline" asChild>
              <Link href="/payment-config"><Settings2 className="w-4 h-4 mr-2" />Payment Settings</Link>
            </Button>}
            <Button variant="outline" onClick={load} disabled={loading}>
              <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />Refresh
            </Button>
          </div>
        }
      />

      {methods?.length === 0 && !loading && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <p>Neither UPI nor a bank account is set up, so customers cannot pay yet. Add one in <Link href="/payment-config" className="font-semibold underline">Payment Settings</Link>.</p>
        </div>
      )}

      {overdueCount > 0 && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <p>{overdueCount} payment{overdueCount === 1 ? ' is' : 's are'} past the verification deadline promised to the customer.</p>
        </div>
      )}

      <div className="flex gap-1 mb-3 overflow-x-auto" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={!book && tab === t.key} onClick={() => { setBook(null); setTab(t.key); }}
            className={`px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${!book && tab === t.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>
            {t.label}
            <span className={`ml-1.5 text-xs tabular-nums ${!book && tab === t.key ? 'opacity-80' : ''}`}>{counts[t.key] ?? 0}</span>
          </button>
        ))}
        {BOOKS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={book === t.key} onClick={() => setBook(t.key)}
            className={`px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${book === t.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {book ? <PaymentBook view={book} version={paymentsVersion} /> : <Card>
        {loading ? (
          <div className="divide-y divide-border">
            {Array.from({ length: 3 }).map((_, i) => <div key={i} className="p-4"><Skeleton className="h-14 w-full" /></div>)}
          </div>
        ) : payments.length === 0 ? (
          <EmptyState icon={BadgeCheck}
            title={tab === 'pending' ? 'Nothing to verify' : tab === 'mismatch' ? 'No mismatches' : tab === 'approved_today' ? 'Nothing approved today yet' : 'No rejected payments'}
            description={tab === 'pending' ? 'Submitted payments will appear here, oldest first.' : 'Payments move here from the Pending tab.'} />
        ) : (
          <ul className="divide-y divide-border">
            {payments.map((p) => {
              const due = deadlineOf(p, hours);
              const deadline = due ? deadlineLabel(due) : null;
              const utr = p.utr || '';
              const on = paidFor(p);
              return (
                <li key={p._id} className="p-4 flex flex-col lg:flex-row lg:items-center gap-4">
                  <div className="flex-1 min-w-0 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2">
                    <div className="col-span-2 sm:col-span-1 min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{p.booking ? 'Booking' : 'Application'}</p>
                      {on ? (
                        <Link href={can(on.kind) ? on.href : `/payments/${on.kind}/${on.id}`} className="font-semibold text-foreground hover:underline font-mono">
                          {on.ref}
                        </Link>
                      ) : <p className="text-muted-foreground">Deleted</p>}
                      <p className="text-xs text-muted-foreground truncate">{p.user?.name} &middot; {p.booking?.title || p.application?.visaType?.name}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Expected / received</p>
                      <p className="font-bold text-foreground tabular-nums">{formatCurrency(p.amount)}</p>
                      {p.receivedAmount != null && (
                        <p className={`text-xs font-semibold tabular-nums ${p.receivedAmount === p.amount ? 'text-success' : 'text-destructive'}`}>
                          Received {formatCurrency(p.receivedAmount)}{p.receivedAmount !== p.amount && ` (${formatCurrency(p.receivedAmount - p.amount)})`}
                        </p>
                      )}
                      {p.promoCode?.code && <p className="text-xs text-muted-foreground">Promo {p.promoCode.code}</p>}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{PAYMENT_METHOD_LABELS[p.method] || 'UPI'} &middot; UTR</p>
                      <button type="button" onClick={() => copy(utr)} className="flex items-center gap-1 font-mono text-sm text-foreground hover:text-primary break-all text-left" title="Copy reference">
                        {utr} <Copy className="w-3 h-3 shrink-0" />
                      </button>
                      {p.utrReused
                        ? <Badge variant="destructive" className="mt-0.5">UTR seen on another payment</Badge>
                        : utr && <span className="mt-0.5 block text-[11px] text-success">UTR not used before</span>}
                      <PaymentProofLink url={p.proofUrl} className="mt-0.5" />
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {tab === 'approved_today' ? 'Verified' : tab === 'rejected' ? 'Rejected' : 'Submitted'}
                      </p>
                      <p className="text-sm text-foreground" title={p.submittedAt ? formatDateTimeIST(p.submittedAt) : undefined}>
                        {tab === 'approved_today' && p.verifiedAt ? `${timeAgo(p.verifiedAt)} by ${p.verifiedByName || 'admin'}`
                          : p.submittedAt ? timeAgo(p.submittedAt) : 'n/a'}
                      </p>
                      {tab === 'rejected' && p.failureReason && <p className="text-xs text-destructive">{p.failureReason}</p>}
                      {tab === 'mismatch' && p.mismatchNote && <p className="text-xs text-warning">{p.mismatchNote}</p>}
                      {open && deadline && (
                        <Badge variant={deadline.overdue ? 'destructive' : deadline.urgent ? 'warning' : 'secondary'} className="mt-0.5">
                          {deadline.label}
                        </Badge>
                      )}
                    </div>
                  </div>
                  {open && <PaymentReviewActions paymentId={p._id} amount={p.amount} utr={utr} receivedAmount={p.receivedAmount} onDone={load} />}
                </li>
              );
            })}
          </ul>
        )}
      </Card>}
    </div>
  );
}
