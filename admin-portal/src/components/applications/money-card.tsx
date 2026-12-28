'use client';
import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { toast } from '@/components/ui/use-toast';
import { PaymentProofLink } from '@/components/shared/payment-proof-link';
import { PaymentReviewActions } from '@/components/shared/payment-review-actions';
import { cancelPayment, downloadApplicationReceipt, downloadBookingReceipt, recordMoney, setDiscount, type MoneyKind } from '@/lib/api';
import { usePermissions } from '@/lib/usePermissions';
import { PAYMENT_METHOD_LABELS, formatCurrency, formatDate } from '@/lib/utils';
import type { Application, Money, Payment, PaymentStatus } from '@/types';

const BADGE: Record<PaymentStatus, { label: string; variant: 'success' | 'destructive' | 'warning' | 'secondary' }> = {
  completed: { label: 'Received', variant: 'success' },
  awaiting_verification: { label: 'To verify', variant: 'warning' },
  pending: { label: 'Not submitted', variant: 'secondary' },
  failed: { label: 'Rejected', variant: 'destructive' },
  refunded: { label: 'Refunded', variant: 'secondary' },
  cancelled: { label: 'Cancelled', variant: 'secondary' },
};
const METHODS = ['cash', 'upi', 'bank_transfer', 'card', 'cheque'];

type Open = 'in' | 'back' | 'discount' | null;

/** Price, discount, paid and left of one application or booking, with every payment under it. */
export function MoneyCard({ kind = 'applications', application, money, payments, onDone }: {
  kind?: MoneyKind; application: Pick<Application, '_id' | 'referenceId' | 'moneyVersion' | 'discountNote' | 'staffPromo'>; money: Money; payments: Payment[]; onDone: () => void;
}) {
  const { can } = usePermissions();
  const manage = can('payments', 'manage');
  const [open, setOpen] = useState<Open>(null);
  const [amount, setAmount] = useState('');
  const [code, setCode] = useState('');
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [wrong, setWrong] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const held = money.paid - money.returned;
  const onCredit = payments.some((p) => p.method === 'credit' && p.status === 'completed');
  const checking = payments.some((p) => p.status === 'awaiting_verification');
  const lines: [string, number][] = [
    ['Price with GST', money.price],
    ...(money.discount ? [[application.staffPromo ? `Discount, code ${application.staffPromo}` : 'Discount', -money.discount] as [string, number]] : []),
    ...(money.promo ? [['Promo code', -money.promo] as [string, number]] : []),
    ...(money.paid ? [['Paid', money.paid] as [string, number]] : []),
    ...(money.returned ? [['Returned', money.returned] as [string, number]] : []),
  ];

  const start = (next: Exclude<Open, null>) => {
    setOpen(next);
    setAmount(String(next === 'in' ? money.due : next === 'back' ? money.extra || held : money.discount || ''));
    setReference('');
    setCode('');
    setNote(next === 'discount' ? application.discountNote || '' : '');
  };

  const run = async (work: () => Promise<{ data: { message?: string } }>, close: () => void) => {
    setBusy(true);
    try {
      const r = await work();
      toast({ title: r.data.message || 'Saved', variant: 'success' });
      close();
      onDone();
    } catch (err: any) {
      toast({ title: 'Could not save', description: err.response?.data?.message, variant: 'destructive' });
      if (err.response?.status === 409) onDone();
    } finally {
      setBusy(false);
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const version = application.moneyVersion || 0;
    run(() => open === 'discount'
      ? setDiscount(kind, application._id, { ...(code.trim() ? { code: code.trim() } : { discount: Number(amount || 0) }), note, version })
      : recordMoney(kind, application._id, { kind: open as 'in' | 'back', amount: Number(amount), method, reference, note, version }),
    () => setOpen(null));
  };

  const receipt = async (p: Payment) => {
    try {
      const r = await (kind === 'bookings' ? downloadBookingReceipt : downloadApplicationReceipt)(application._id, p._id);
      const url = URL.createObjectURL(r.data as Blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `receipt-${application.referenceId}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast({ title: 'Could not make the receipt', variant: 'destructive' });
    }
  };

  return (
    <Card id="money">
      <CardContent className="space-y-4 p-5">
        <div>
          <h2 className="font-semibold text-foreground">Money</h2>
          <dl className="mt-3 space-y-1.5 text-sm">
            {lines.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3"><dt className="text-muted-foreground">{k}</dt><dd className="tabular-nums">{formatCurrency(v)}</dd></div>
            ))}
            <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2 font-semibold">
              <dt>{money.due > 0 ? 'Left to pay' : money.extra > 0 ? 'Paid too much' : 'Left to pay'}</dt>
              <dd className={`text-xl tabular-nums ${money.due > 0 || money.extra > 0 ? 'text-warning' : 'text-success'}`}>{formatCurrency(money.due || money.extra)}</dd>
            </div>
          </dl>
        </div>

        {manage && !open && (money.due > 0 || held > 0 || money.discount > 0) && (
          <div className="flex flex-wrap gap-2">
            {money.due > 0 && !checking && <Button size="sm" onClick={() => start('in')}>Take payment</Button>}
            {(money.due > 0 || money.discount > 0) && <Button size="sm" variant="outline" onClick={() => start('discount')}>Discount</Button>}
            {held > 0 && <Button size="sm" variant="outline" onClick={() => start('back')}>Return money</Button>}
          </div>
        )}

        {open && (
          <form onSubmit={save} className="space-y-3 rounded-lg border border-border p-3">
            <div>
              <Label htmlFor="money-amount">{open === 'in' ? 'Received, ₹' : open === 'back' ? 'Returned, ₹' : 'Discount on the whole price, ₹'}</Label>
              <Input id="money-amount" autoFocus className="mt-1" inputMode="decimal" value={amount} disabled={open === 'discount' && !!code.trim()}
                onChange={(e) => setAmount(e.target.value.replace(open === 'discount' ? /\D/g : /[^\d.]/g, ''))} />
            </div>
            {open === 'discount' && (
              <div>
                <Label htmlFor="money-code">Or a promo code</Label>
                <Input id="money-code" className="mt-1 uppercase" maxLength={30} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
              </div>
            )}
            {open !== 'discount' && (open === 'back' && onCredit ? (
              <p className="text-sm text-muted-foreground">This was billed on credit, so it goes back to the agent account.</p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="money-method">How</Label>
                  <NativeSelect id="money-method" className="mt-1" value={method} onChange={(e) => setMethod(e.target.value)}>
                    {METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
                  </NativeSelect>
                </div>
                <div>
                  <Label htmlFor="money-ref">Reference</Label>
                  <Input id="money-ref" className="mt-1" placeholder="UTR or cheque" value={reference} onChange={(e) => setReference(e.target.value)} />
                </div>
              </div>
            ))}
            <div>
              <Label htmlFor="money-note">Note, only for the team</Label>
              <Input id="money-note" className="mt-1" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={busy || (open !== 'discount' && !(Number(amount) > 0))}>
                {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                {open === 'discount' ? 'Save discount' : `Save ${formatCurrency(Number(amount) || 0)} ${open === 'in' ? 'received' : 'returned'}`}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setOpen(null)}>Cancel</Button>
            </div>
          </form>
        )}

        {payments.length > 0 && (
          <ul className="divide-y divide-border border-t border-border">
            {payments.map((p) => {
              const counts = p.status === 'completed';
              return (
                <li key={p._id} className="py-3 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className={`font-bold tabular-nums ${p.status === 'cancelled' ? 'text-muted-foreground line-through' : 'text-foreground'}`}>{formatCurrency(Math.abs(p.amount))}</p>
                    {counts && p.amount < 0 ? <Badge variant="secondary">Returned</Badge> : <Badge variant={BADGE[p.status].variant}>{BADGE[p.status].label}</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {PAYMENT_METHOD_LABELS[p.method] || 'Online'} &middot; {formatDate(p.paidAt || p.failedAt || p.submittedAt || p.createdAt)}
                    {p.verifiedByName && <> &middot; {p.verifiedByName}</>}
                  </p>
                  {(p.status === 'failed' || p.status === 'cancelled') && p.failureReason && <p className="mt-1.5 text-xs text-destructive">{p.failureReason}</p>}
                  {(p.utr || p.rejectedUtr || p.transactionId) && <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">{p.utr || p.rejectedUtr || p.transactionId}</p>}
                  {p.adminNote && <p className="mt-1 text-xs text-muted-foreground">{p.adminNote}</p>}
                  <PaymentProofLink url={p.proofUrl} className="mt-1.5" />
                  {p.status === 'awaiting_verification' && manage && (
                    <div className="mt-3"><PaymentReviewActions paymentId={p._id} amount={p.amount} utr={p.utr} onDone={onDone} /></div>
                  )}
                  {counts && (wrong === p._id ? (
                    <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); run(() => cancelPayment(p._id, reason.trim()), () => { setWrong(''); setReason(''); }); }}>
                      <Input autoFocus aria-label="Why is this entry wrong?" placeholder="Why is it wrong?" className="h-9" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
                      <Button type="submit" size="sm" variant="destructive" disabled={busy || !reason.trim()}>Cancel entry</Button>
                    </form>
                  ) : (
                    <div className="mt-1.5 flex gap-4 text-xs font-medium">
                      <button type="button" className="inline-flex items-center gap-1 text-primary hover:underline" onClick={() => receipt(p)}><Download className="h-3.5 w-3.5" />Receipt</button>
                      {manage && p.method !== 'credit' && <button type="button" className="text-muted-foreground hover:text-destructive" onClick={() => { setWrong(p._id); setReason(''); }}>Wrong entry?</button>}
                    </div>
                  ))}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
