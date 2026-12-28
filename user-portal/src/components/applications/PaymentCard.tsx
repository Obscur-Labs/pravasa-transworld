import { Clock, CreditCard, Download, Loader2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { formatCurrency, formatDate } from '@/lib/utils';
import type { ApplicationPayment, Money } from '@/types';

/** The price, what is left to pay or being checked, and a receipt for every payment. */
export default function PaymentCard({ money, payment, payments, verificationHours, downloading, onPay, onReceipt }: {
  money: Money; payment: ApplicationPayment | null; payments: ApplicationPayment[]; verificationHours: number;
  downloading: string; onPay: () => void; onReceipt: (paymentId: string) => void;
}) {
  const checking = payment?.status === 'awaiting_verification';
  const due = money.due > 0 && !checking;
  if (!(money.price > 0)) return null;
  const lines: [string, number][] = [
    ['Price with GST', money.price],
    ...(money.discount + money.promo > 0 ? [['Discount', -(money.discount + money.promo)] as [string, number]] : []),
  ];

  return (
    <Card className={due ? 'border-brand-600' : undefined}>
      <CardContent className="p-5">
        <h2 className="font-bold">Payment</h2>
        <p className="mt-3 flex items-baseline justify-between gap-3">
          <span className="text-slate-500">{due ? 'Left to pay' : checking ? 'Being checked' : 'All done'}</span>
          <b className="text-2xl font-extrabold tabular-nums">{due || checking ? formatCurrency(checking ? payment!.amount : money.due) : 'Paid'}</b>
        </p>

        <dl className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
          {lines.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd className="tabular-nums">{formatCurrency(v)}</dd></div>
          ))}
          {payments.map((p) => (
            <div key={p._id} className="flex items-center justify-between gap-3">
              <dt className="text-slate-500">
                {p.amount < 0 ? 'Returned' : 'Paid'} {p.paidAt && formatDate(p.paidAt)}
                <button type="button" onClick={() => onReceipt(p._id)} disabled={!!downloading}
                  className="ml-2 inline-flex min-h-[32px] items-center gap-1 font-semibold text-brand-600 hover:underline disabled:opacity-50">
                  {downloading === p._id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}Receipt
                </button>
              </dt>
              <dd className="tabular-nums">{formatCurrency(p.amount < 0 ? -p.amount : p.amount)}</dd>
            </div>
          ))}
        </dl>

        {due && payment?.status === 'failed' && payment.failureReason && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Your last payment could not be verified</p>
              <p>{payment.failureReason}</p>
              {payment.rejectedUtr && <p className="mt-1 text-xs">Reference submitted: <span className="font-mono">{payment.rejectedUtr}</span></p>}
            </div>
          </div>
        )}
        {due && (
          <>
            <p className="mt-2 text-sm text-slate-500">Pay all or a part, now or later, by UPI or bank transfer.</p>
            <Button className="mt-4 w-full" onClick={onPay}><CreditCard className="h-4 w-4" />{payment?.status === 'failed' ? 'Pay again' : 'Pay now'}</Button>
          </>
        )}
        {checking && (
          <div className="mt-3 flex items-start gap-2 text-sm text-slate-600">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p>
              We check payments within {verificationHours} hours.
              <span className="block text-xs text-slate-500">
                {payment!.method === 'bank_transfer' ? 'Bank transfer' : 'UPI'}, UTR <span className="font-mono">{payment!.utr}</span>
                {payment!.submittedAt && <>, sent {formatDate(payment!.submittedAt)}</>}
              </span>
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
