import { CheckCircle2, Clock, CreditCard, Download, Loader2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { formatCurrency, formatDate } from '@/lib/utils';
import type { ApplicationPayment } from '@/types';

/** What is left to pay, what is being checked, or the receipt. */
export default function PaymentCard({ amount, unpaid, payment, verificationHours, hasReceipt, downloading, onPay, onReceipt }: {
  amount: number; unpaid: boolean; payment: ApplicationPayment | null; verificationHours: number;
  hasReceipt: boolean; downloading: boolean; onPay: () => void; onReceipt: () => void;
}) {
  const checking = payment?.status === 'awaiting_verification';
  const due = unpaid && !checking;
  if (!(amount > 0)) return null;

  return (
    <Card className={due ? 'border-brand-600' : undefined}>
      <CardContent className="p-5">
        <h2 className="font-bold">Payment</h2>
        <p className="mt-3 flex items-baseline justify-between gap-3">
          <span className="text-slate-500">{due ? 'Left to pay' : checking ? 'Being checked' : 'All done'}</span>
          <b className="text-2xl font-extrabold tabular-nums">{due || checking ? formatCurrency(checking ? payment!.amount : amount) : 'Paid'}</b>
        </p>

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
            <p className="mt-2 text-sm text-slate-500">Pay now or later, by UPI or bank transfer.</p>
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
        {!due && !checking && (hasReceipt ? (
          <Button variant="outline" className="mt-4 w-full" onClick={onReceipt} disabled={downloading}>
            {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}Receipt
          </Button>
        ) : <p className="mt-2 flex items-center gap-1.5 text-sm text-green-700"><CheckCircle2 className="h-4 w-4" />Nothing to pay</p>)}
      </CardContent>
    </Card>
  );
}
