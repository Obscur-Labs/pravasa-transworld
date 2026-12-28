'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, FileText, Loader2, Mail, MessageCircle, Phone, PlaneTakeoff, Trash2, Upload } from 'lucide-react';
import { MoneyCard } from '@/components/applications/money-card';
import { ACCEPT, OfferForm } from '@/components/bookings/offer-form';
import { useSocket } from '@/components/providers/SocketProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/use-toast';
import { assignBooking, closeBooking, deleteBooking, getBooking, getBookingAssignees, getBookingFile, removeBookingFile, sendBookingFiles } from '@/lib/api';
import { BOOKING_SERVICES, BOOKING_STAGES } from '@/lib/bookings';
import { CostsCard } from '@/components/accounts/costs-card';
import { usePermissions } from '@/lib/usePermissions';
import { formatCurrency, formatDateTimeIST } from '@/lib/utils';
import type { BookingDetail, Money, Payment } from '@/types';

interface Data { booking: BookingDetail; money: Money; payments: Payment[]; start: { price: number; text: string } | null }
type Ask = { title: string; text: string; label: string; run: () => Promise<void> };

const said = (err: any, title: string) => toast({ title, description: err.response?.data?.message, variant: 'destructive' });

export default function BookingPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can, role, isSuperAdmin } = usePermissions();
  const { unreadCount, paymentsVersion } = useSocket();
  const manage = can('bookings', 'manage');
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState('');
  const [team, setTeam] = useState<{ _id: string; name: string }[]>([]);
  const [again, setAgain] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setFailed('');
    getBooking(id).then((r) => setData(r.data.data)).catch((err) => setFailed(err.response?.data?.message || 'Could not load the booking'));
  }, [id]);
  useEffect(load, [load, unreadCount, paymentsVersion]);
  useEffect(() => { getBookingAssignees().then((r) => setTeam(r.data.data)).catch(() => {}); }, []);

  if (!data) {
    return (
      <div className="mx-auto max-w-[1400px] p-4 sm:p-6 lg:p-8">
        {failed ? <EmptyState icon={PlaneTakeoff} title={failed} action={<Button onClick={load}>Try again</Button>} /> : <div className="grid gap-4"><Skeleton className="h-12 w-80" /><Skeleton className="h-64" /></div>}
      </div>
    );
  }

  const { booking: b, money, payments, start } = data;
  const { icon: Icon, label } = BOOKING_SERVICES[b.service];
  const stage = BOOKING_STAGES[b.status];
  const held = money.paid - money.returned;
  const checking = payments.some((p) => p.status === 'awaiting_verification');
  const canPrice = manage && !b.closed && (b.status !== 'delivered') && !(b.status === 'booking' && (held > 0 || checking));
  const pricing = canPrice && (b.status === 'asked' || again);

  const run = async (work: () => Promise<{ data: { message?: string } }>, after = load) => {
    setBusy(true);
    try {
      const r = await work();
      toast({ title: r.data.message || 'Saved', variant: 'success' });
      after();
    } catch (err) { said(err, 'Could not save'); } finally { setBusy(false); }
  };

  const send = async (files: File[], confirm = false) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    if (confirm) form.append('confirm', 'true');
    setBusy(true);
    try {
      const r = await sendBookingFiles(id, form);
      toast({ title: r.data.message, variant: 'success' });
      load();
    } catch (err: any) {
      const warnings: string[] | undefined = err.response?.data?.errors?.warnings;
      if (warnings) setAsk({ title: 'Send the files anyway?', text: `${warnings.join(' ')} The customer gets the tickets before paying everything.`, label: 'Send anyway', run: () => send(files, true) });
      else said(err, 'Could not send the files');
    } finally { setBusy(false); }
  };

  const open = async (file: string) => {
    const tab = window.open('', '_blank');
    try {
      const { url } = (await getBookingFile(id, file)).data.data;
      if (tab) { tab.opener = null; tab.location.href = url; }
    } catch (err) { tab?.close(); said(err, 'Could not open the file'); }
  };

  return (
    <div className="mx-auto max-w-[1400px] p-4 sm:p-6 lg:p-8">
      <Link href="/bookings" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Travel bookings</Link>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-6 w-6" /></span>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight text-foreground [overflow-wrap:anywhere]">{b.title}</h1>
          <p className="text-sm text-muted-foreground">{label} &middot; <span className="font-mono">{b.referenceId}</span> &middot; {formatDateTimeIST(b.createdAt)}</p>
        </div>
        {b.closed ? <Badge variant="secondary">Closed</Badge> : <Badge variant={stage.variant}>{stage.label}</Badge>}
      </div>

      {b.closed && <p className="mb-5 rounded-xl border border-border bg-muted p-4 text-sm">Closed by {b.closed.by}: {b.closed.reason}{held > 0 && <b className="text-warning"> We still hold {formatCurrency(held)}.</b>}</p>}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardContent className="space-y-4 p-5">
              <h2 className="font-semibold text-foreground">{b.status === 'asked' ? (b.offer ? 'Send a new price' : 'Send a price') : 'Price'}</h2>
              {b.change && b.status === 'asked' && <p className="whitespace-pre-line rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm [overflow-wrap:anywhere]"><b>They want to change:</b> {b.change}</p>}
              {pricing ? (
                <OfferForm key={b.offer?.at || 'first'} booking={b} start={start} onDone={() => { setAgain(false); load(); }} onCancel={b.status === 'asked' ? undefined : () => setAgain(false)} />
              ) : b.offer ? (
                <>
                  <p className="text-3xl font-bold tabular-nums text-foreground">{formatCurrency(b.offer.price)}</p>
                  <p className="text-sm text-muted-foreground">
                    Sent by {b.offer.by}, {formatDateTimeIST(b.offer.at)}{b.acceptedAt && <b className="text-success"> &middot; The customer said yes, {formatDateTimeIST(b.acceptedAt)}</b>}
                  </p>
                  <p className="whitespace-pre-line text-sm text-foreground [overflow-wrap:anywhere]">{b.offer.text}</p>
                  {(b.offer.taxable > 0 || b.offer.gst > 0) && <p className="text-xs text-muted-foreground">For the books: our fee {formatCurrency(b.offer.taxable)}, GST {formatCurrency(b.offer.gst)}</p>}
                  <div className="flex flex-wrap gap-2">
                    {b.offer.fileName && <Button variant="outline" size="sm" onClick={() => open('offer')}><FileText className="mr-1.5 h-4 w-4" />{b.offer.fileName}</Button>}
                    {canPrice && <Button variant="outline" size="sm" onClick={() => setAgain(true)}>Send another price</Button>}
                  </div>
                </>
              ) : <p className="text-sm text-muted-foreground">No price sent.</p>}
            </CardContent>
          </Card>

          {(b.status === 'booking' || b.files.length > 0 || b.status === 'delivered') && (
            <Card>
              <CardContent className="space-y-4 p-5">
                <div>
                  <h2 className="font-semibold text-foreground">Tickets and vouchers</h2>
                  {b.status === 'booking' && <p className="mt-1 text-sm text-muted-foreground">Book it, then send the files. The customer gets them here and by email, and the booking is done.</p>}
                </div>
                {b.files.length > 0 && (
                  <ul className="divide-y divide-border">
                    {b.files.map((f) => (
                      <li key={f._id} className="flex items-center gap-3 py-2">
                        <button type="button" onClick={() => open(f._id)} className="min-w-0 flex-1 break-all text-left text-sm font-medium text-primary hover:underline">{f.name}</button>
                        <span className="hidden text-xs text-muted-foreground sm:inline">{formatDateTimeIST(f.at)}</span>
                        {manage && <Button variant="ghost" size="icon" aria-label={`Remove ${f.name}`} onClick={() => setAsk({ title: 'Remove this file?', text: `${f.name} is deleted for good, also for the customer.`, label: 'Remove', run: () => run(() => removeBookingFile(id, f._id)) })}><Trash2 className="h-4 w-4" /></Button>}
                      </li>
                    ))}
                  </ul>
                )}
                {manage && !b.closed && b.status !== 'asked' && b.status !== 'offer' && (
                  <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}{b.files.length ? 'Send more files' : 'Send the files'}
                    <input type="file" multiple accept={ACCEPT} disabled={busy} className="sr-only" onChange={(e) => { const files = [...(e.target.files || [])]; e.target.value = ''; if (files.length) send(files); }} />
                  </label>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="p-5">
              <h2 className="font-semibold text-foreground">What they asked for</h2>
              {b.details.length ? (
                <dl className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2">
                  {b.details.map((d) => (
                    <div key={d.key} className={d.value.length > 60 ? 'sm:col-span-2' : ''}>
                      <dt className="text-xs text-muted-foreground">{d.label}</dt>
                      <dd className="mt-0.5 whitespace-pre-line text-sm font-medium text-foreground [overflow-wrap:anywhere]">{d.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : <p className="mt-2 text-sm text-muted-foreground">{b.summary}</p>}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardContent className="space-y-3 p-5 text-sm">
              <h2 className="font-semibold text-foreground">{b.contact.name || b.user?.name || 'Customer'}</h2>
              {b.contact.phone && <a href={`tel:${b.contact.phone.replace(/[^\d+]/g, '')}`} className="flex items-center gap-2 text-muted-foreground hover:text-primary"><Phone className="h-4 w-4" />{b.contact.phone}</a>}
              {(b.contact.email || b.user?.email) && <a href={`mailto:${b.contact.email || b.user?.email}`} className="flex items-center gap-2 break-all text-muted-foreground hover:text-primary"><Mail className="h-4 w-4 shrink-0" />{b.contact.email || b.user?.email}</a>}
              {b.application && <p className="text-muted-foreground">Goes with visa <Link href={`/applications/${b.application._id}`} className="font-mono text-primary hover:underline">{b.application.referenceId}</Link></p>}
              {can('chat') && b.user && <Button asChild variant="outline" size="sm"><Link href={`/chat?user=${b.user._id}`}><MessageCircle className="mr-1.5 h-4 w-4" />Open chat</Link></Button>}
              {manage && role !== 'expert' && (
                <label className="block pt-1 text-xs text-muted-foreground">Who works on it
                  <NativeSelect className="mt-1" value={b.assignedTo?._id || ''} disabled={busy} onChange={(e) => run(() => assignBooking(id, e.target.value))}>
                    <option value="">Nobody yet</option>
                    {b.assignedTo && !team.some((m) => m._id === b.assignedTo!._id) && <option value={b.assignedTo._id}>{b.assignedTo.name}</option>}
                    {team.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
                  </NativeSelect>
                </label>
              )}
            </CardContent>
          </Card>

          {(money.price > 0 || payments.length > 0) && <MoneyCard kind="bookings" application={b} money={money} payments={payments} onDone={load} />}
          {isSuperAdmin && !b.closed && money.price > 0 && <CostsCard no={b.referenceId} />}

          {manage && (
            <Card>
              <CardContent className="space-y-3 p-5">
                {reason !== null ? (
                  <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => closeBooking(id, { reason }), () => { setReason(null); load(); }); }}>
                    <label className="block text-sm font-medium">Why? The customer sees this.<Input autoFocus className="mt-1" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
                    <div className="flex gap-2"><Button size="sm" type="submit" disabled={busy || !reason.trim()}>Close booking</Button><Button size="sm" type="button" variant="outline" onClick={() => setReason(null)}>Cancel</Button></div>
                  </form>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {b.closed
                      ? <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => closeBooking(id, { reopen: true }))}>Open again</Button>
                      : <Button size="sm" variant="outline" onClick={() => setReason('')}>Close booking</Button>}
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setAsk({ title: 'Move this booking to Trash?', text: 'The customer no longer sees it. You can restore it for 30 days.', label: 'Move to Trash', run: () => run(() => deleteBooking(id), () => router.push('/bookings')) })}>
                      <Trash2 className="mr-1.5 h-4 w-4" />Move to Trash
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
      <ConfirmDialog open={!!ask} onOpenChange={(v) => !v && setAsk(null)} title={ask?.title || ''} description={ask?.text} confirmLabel={ask?.label} onConfirm={async () => { await ask?.run(); }} />
    </div>
  );
}
