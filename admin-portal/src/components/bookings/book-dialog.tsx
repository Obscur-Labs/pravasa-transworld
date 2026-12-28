'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import type { ConvertTarget } from '@/components/inquiries/convert-dialog';
import { bookingFromInquiry, createBooking } from '@/lib/api';
import { BOOKING_SERVICES } from '@/lib/bookings';
import type { BookingService, ServiceInquiry } from '@/types';

/** Turns a request from the website into a booking on the customer's account. */
export function BookDialog({ target, onClose, onDone }: { target: ConvertTarget | null; onClose: () => void; onDone: (doc: ServiceInquiry) => void }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setEmail(target?.email || ''), [target]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await bookingFromInquiry(target!.id, email);
      toast({ title: r.data.message, variant: 'success' });
      onDone(r.data.data);
      onClose();
    } catch (err: any) {
      toast({ title: 'Could not start the booking', description: err.response?.data?.message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={!!target} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Start a booking for {target?.name}</DialogTitle>
          <DialogDescription>It opens on the account with this email address. If there is none, we make one and send the link.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <label className="block text-sm font-medium">Email address
            <Input className="mt-1" type="email" required readOnly={!!target?.email} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Start a booking</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const EMPTY = { service: 'flight' as BookingService, name: '', email: '', phone: '', title: '', people: '1', startDate: '', endDate: '', text: '' };

/** Opens a booking for somebody who called or walked in. */
export function NewBookingDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setForm(EMPTY); }, [open]);
  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await createBooking({ ...form, people: Number(form.people) });
      router.push(`/bookings/${r.data.data._id}`);
    } catch (err: any) {
      toast({ title: 'Could not open the booking', description: err.response?.data?.message, variant: 'destructive' });
      setBusy(false);
    }
  };

  const field = (key: Exclude<keyof typeof EMPTY, 'service' | 'text'>, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <label className="block text-sm font-medium">{label}<Input className="mt-1" value={form[key]} onChange={set(key)} {...props} /></label>
  );

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New booking</DialogTitle>
          <DialogDescription>For somebody who called or walked in. The email address decides the account.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">What
              <NativeSelect className="mt-1" value={form.service} onChange={set('service')}>
                {Object.entries(BOOKING_SERVICES).map(([key, s]) => <option key={key} value={key}>{s.label}</option>)}
              </NativeSelect>
            </label>
            {field('title', 'Place or route', { required: true, maxLength: 100, placeholder: 'Goa, or Ahmedabad to Dubai' })}
            {field('name', 'Name', { required: true, maxLength: 100 })}
            {field('email', 'Email address', { required: true, type: 'email' })}
            {field('phone', 'Phone', { type: 'tel', maxLength: 30 })}
            {field('people', 'People', { required: true, type: 'number', min: 1, max: 60 })}
            {field('startDate', 'First day', { type: 'date' })}
            {field('endDate', 'Last day', { type: 'date', min: form.startDate })}
          </div>
          <label className="block text-sm font-medium">What they want
            <Textarea className="mt-1" rows={3} maxLength={2000} value={form.text} onChange={set('text')} />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Open booking</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
