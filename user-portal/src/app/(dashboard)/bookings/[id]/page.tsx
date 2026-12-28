'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Check, Download, FileText, HandCoins, Loader2, MessageCircle, PartyPopper, Search, Ticket } from 'lucide-react';
import PaymentCard from '@/components/applications/PaymentCard';
import { Road } from '@/components/applications/StepRoad';
import PaymentDialog from '@/components/payment/PaymentDialog';
import { useSocket } from '@/components/providers/SocketProvider';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/use-toast';
import { answerOffer, downloadReceipt, getBooking, getBookingFile } from '@/lib/api';
import { BOOKING_FILES, BOOKING_ICONS, BOOKING_NAMES, tripDates } from '@/lib/bookings';
import { formatCurrency } from '@/lib/utils';
import type { ApplicationPayment, Booking, Money } from '@/types';

interface Data { booking: Booking; money: Money; payment: ApplicationPayment | null; payments: ApplicationPayment[]; verificationHours: number }
const STAGES = ['asked', 'offer', 'booking', 'delivered'];

function headline(b: Booking): [string, string] {
  if (b.closed) return ['This booking is closed', b.closed.reason];
  if (b.status === 'asked') {
    return b.change ? ['We change it for you', 'Our team changes it and sends you a new price.']
      : ['We look for the best price', 'We send it to you here and by email. Nothing to pay now.'];
  }
  if (b.status === 'offer') return ['Your price is ready', 'Say yes and we book it, or tell us what to change.'];
  if (b.status === 'booking') return ['You said yes. We book it now.', `${BOOKING_FILES[b.service]} come to you here and by email.`];
  return ['All booked. Have a good trip!', `${BOOKING_FILES[b.service]}: open or download them below.`];
}

export default function BookingPage() {
  const { id } = useParams<{ id: string }>();
  const { socket } = useSocket();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState('');
  const [changing, setChanging] = useState(false);
  const [change, setChange] = useState('');
  const [busy, setBusy] = useState('');
  const [payOpen, setPayOpen] = useState(false);

  const load = useCallback(() => {
    setFailed('');
    return getBooking(id).then((r) => setData(r.data.data)).catch((err) => setFailed(err.response?.data?.message || 'Could not load your booking'));
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!socket) return;
    socket.on('notification', load);
    return () => { socket.off('notification', load); };
  }, [socket, load]);

  const top = (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6">
      <Link href="/applications" className="inline-flex min-h-[44px] items-center gap-2 font-semibold"><ArrowLeft className="h-4 w-4" aria-hidden />My applications</Link>
      <Link href="/chat" className="inline-flex min-h-[44px] items-center gap-2 font-semibold underline underline-offset-4"><MessageCircle className="h-4 w-4" aria-hidden />Ask us in the chat</Link>
    </div>
  );
  if (!data) {
    return (
      <div className="page-container">{top}
        {failed ? <div role="alert" className="py-16 text-center"><p className="mb-4 font-semibold">{failed}</p><button type="button" className="btn-key btn-key-sm" onClick={load}>Try again</button></div>
          : <div className="grid gap-5"><Skeleton className="h-64 rounded-[26px]" /><Skeleton className="h-40 rounded-2xl" /></div>}
      </div>
    );
  }

  const { booking: b, money, payment, payments, verificationHours } = data;
  const [title, say] = headline(b);
  const Icon = BOOKING_ICONS[b.service];
  const at = b.status === 'delivered' ? 4 : STAGES.indexOf(b.status);

  const answer = async (ok: boolean) => {
    setBusy(ok ? 'yes' : 'change');
    try {
      const r = await answerOffer(id, { ok, offerId: b.offer!.offerId, change });
      toast({ title: r.data.message });
      setChanging(false);
      setChange('');
      await load();
    } catch (err: any) {
      toast({ title: err.response?.data?.message || 'Could not send your answer. Please try again.', variant: 'destructive' });
      if (err.response?.status === 409) load();
    } finally { setBusy(''); }
  };

  const open = async (file: string) => {
    // Opened before the request, or the browser blocks the new tab.
    const tab = window.open('', '_blank');
    try {
      const { url } = (await getBookingFile(id, file)).data.data;
      if (tab) { tab.opener = null; tab.location.href = url; } else window.location.href = url;
    } catch { tab?.close(); toast({ title: 'Could not open the file. Please try again.', variant: 'destructive' }); }
  };

  const receipt = async (paymentId: string) => {
    setBusy(paymentId);
    try {
      const url = URL.createObjectURL(new Blob([(await downloadReceipt(paymentId)).data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `receipt-${b.referenceId}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch { toast({ title: 'Could not make the receipt', variant: 'destructive' }); } finally { setBusy(''); }
  };

  return (
    <div className="page-container">
      {top}
      <section className="rounded-[26px] bg-brand-950 bg-cover bg-center px-6 pb-24 pt-8 text-white sm:px-10 sm:pt-10"
        style={{ backgroundImage: "linear-gradient(90deg, rgb(11 11 13 / .92), rgb(11 11 13 / .45)), url('/photos/site-2.jpg')" }}>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-white/85">
          <Icon className="h-5 w-5" aria-hidden /><span>{BOOKING_NAMES[b.service]}, {b.title}</span>
          <span className="rounded-full bg-white/15 px-3 py-1 font-mono text-sm text-white">{b.referenceId}</span>
        </p>
        <h1 className="display mt-5 text-[clamp(34px,5vw,60px)]">{title}</h1>
        <p className="mt-3 max-w-xl whitespace-pre-line text-lg text-white/85">{say}</p>
      </section>
      <Road className="relative mx-3 -mt-14 mb-8 sm:mx-8" at={at} refused={!!b.closed}
        steps={[
          { id: 'asked', name: 'We look for it', icon: Search, time: b.createdAt },
          { id: 'offer', name: 'You see the price', icon: HandCoins, time: b.offer?.at },
          { id: 'booking', name: 'We book it', icon: Ticket, time: b.acceptedAt || undefined },
          { id: 'delivered', name: BOOKING_FILES[b.service], icon: PartyPopper, time: b.deliveredAt || undefined },
        ]} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          {b.files.length > 0 && (
            <Card className="border-green-600">
              <CardContent className="p-5">
                <h2 className="font-bold">{BOOKING_FILES[b.service]}</h2>
                <ul className="mt-3 grid gap-2">
                  {b.files.map((f) => (
                    <li key={f._id}><button type="button" onClick={() => open(f._id)} className="flex min-h-[52px] w-full items-center gap-3 rounded-[14px] border border-slate-200 px-4 text-left font-semibold hover:border-brand-600">
                      <Download className="h-5 w-5 shrink-0 text-green-700" aria-hidden /><span className="min-w-0 break-all">{f.name}</span>
                    </button></li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {b.offer && !(b.status === 'asked') && (
            <Card className={b.status === 'offer' && !b.closed ? 'border-2 border-brand-600' : undefined}>
              <CardContent className="p-5 sm:p-7">
                <p className="text-slate-500">{b.people > 1 ? `Price for all ${b.people} people` : 'Price'}</p>
                <p className="display mt-1 text-[clamp(38px,6vw,56px)] tabular-nums">{formatCurrency(b.offer.price)}</p>
                <p className="mt-4 whitespace-pre-line [overflow-wrap:anywhere]">{b.offer.text}</p>
                {b.offer.fileName && <button type="button" className="chip mt-4 max-w-full" onClick={() => open('offer')}><FileText className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">{b.offer.fileName}</span></button>}
                {b.status === 'offer' && !b.closed && (changing ? (
                  <form className="mt-6 grid gap-3" onSubmit={(e) => { e.preventDefault(); answer(false); }}>
                    <label className="font-semibold">What should we change?
                      <textarea autoFocus rows={3} maxLength={500} value={change} onChange={(e) => setChange(e.target.value)} placeholder="Another time, hotel or date"
                        className="mt-2 w-full rounded-[14px] border border-slate-300 p-3 font-normal focus:outline-none focus:ring-2 focus:ring-brand-600" />
                    </label>
                    <div className="flex flex-wrap gap-3">
                      <button type="submit" className="btn-key btn-key-sm" disabled={!!busy || !change.trim()}>{busy === 'change' && <Loader2 className="h-4 w-4 animate-spin" />}Send</button>
                      <button type="button" className="btn-key btn-key-line btn-key-sm" disabled={!!busy} onClick={() => setChanging(false)}>Back</button>
                    </div>
                  </form>
                ) : (
                  <div className="mt-6 flex flex-wrap gap-3">
                    <button type="button" className="btn-key btn-key-green" disabled={!!busy} onClick={() => answer(true)}>{busy === 'yes' ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" aria-hidden />}Yes, book it</button>
                    <button type="button" className="btn-key btn-key-line" disabled={!!busy} onClick={() => setChanging(true)}>Change something</button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
          {b.status === 'asked' && b.change && !b.closed && <Card><CardContent className="p-5"><h2 className="font-bold">You asked us to change</h2><p className="mt-2 whitespace-pre-line text-slate-600 [overflow-wrap:anywhere]">{b.change}</p></CardContent></Card>}

          <Card>
            <CardContent className="p-5">
              <h2 className="font-bold">What you asked for</h2>
              <p className="mt-1 text-slate-500">{[tripDates(b.startDate, b.endDate), `${b.people} ${b.people === 1 ? 'person' : 'people'}`].filter(Boolean).join(', ')}</p>
              {b.details.length > 0 && (
                <dl className="mt-4 grid gap-x-6 gap-y-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
                  {b.details.map((d) => (
                    <div key={d.key} className={d.value.length > 60 ? 'sm:col-span-2' : ''}>
                      <dt className="text-sm text-slate-500">{d.label}</dt><dd className="whitespace-pre-line font-semibold [overflow-wrap:anywhere]">{d.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <PaymentCard money={money} payment={payment} payments={payments} verificationHours={verificationHours} downloading={busy} onPay={() => setPayOpen(true)} onReceipt={receipt} />
          {b.application && typeof b.application === 'object' && (
            <Card><CardContent className="p-5"><h2 className="font-bold">Your visa for this trip</h2><Link href={`/applications/${b.application._id}`} className="mt-2 inline-flex min-h-[44px] items-center font-mono font-semibold text-brand-600 hover:underline">{b.application.referenceId}</Link></CardContent></Card>
          )}
        </div>
      </div>
      <PaymentDialog kind="bookings" paidId={id} open={payOpen} onOpenChange={setPayOpen} onSubmitted={load} />
    </div>
  );
}
