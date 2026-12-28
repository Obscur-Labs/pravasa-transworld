'use client';
import { useState } from 'react';
import { Loader2, Paperclip, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { sendBookingOffer } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import type { BookingDetail } from '@/types';

export const ACCEPT = '.jpg,.jpeg,.png,.pdf,.doc,.docx';
const digits = (v: string) => v.replace(/\D/g, '');

/** The price for everyone. The customer sees only the price, the words and the file. */
export function OfferForm({ booking, start, onDone, onCancel }: {
  booking: BookingDetail; start: { price: number; text: string } | null; onDone: () => void; onCancel?: () => void;
}) {
  const last = booking.offer;
  const [price, setPrice] = useState(String(last?.price || start?.price || ''));
  const [text, setText] = useState(last?.text || start?.text || '');
  const [taxable, setTaxable] = useState(String(last?.taxable || ''));
  const [gst, setGst] = useState(String(last?.gst || ''));
  const [file, setFile] = useState<File | null>(null);
  const [keep, setKeep] = useState(!!last?.fileName);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const data = new FormData();
    Object.entries({ price, text, taxable: taxable || '0', gst: gst || '0', keepFile: String(keep && !file) }).forEach(([k, v]) => data.append(k, v));
    if (file) data.append('file', file);
    setBusy(true);
    try {
      const r = await sendBookingOffer(booking._id, data);
      toast({ title: r.data.message, variant: 'success' });
      onDone();
    } catch (err: any) {
      toast({ title: 'Could not send the price', description: err.response?.data?.message, variant: 'destructive' });
      if (err.response?.status === 409) onDone();
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <div>
        <Label htmlFor="offer-price">Price for everyone, ₹</Label>
        <Input id="offer-price" required inputMode="numeric" className="mt-1 max-w-[220px] text-lg font-bold" value={price} onChange={(e) => setPrice(digits(e.target.value))} />
        {booking.people > 1 && Number(price) > 0 && <p className="mt-1 text-xs text-muted-foreground">{formatCurrency(Math.round(Number(price) / booking.people))} for each of {booking.people}</p>}
      </div>
      <div>
        <Label htmlFor="offer-text">What is in it</Label>
        <Textarea id="offer-text" required rows={7} maxLength={2000} className="mt-1" placeholder="Flight times, hotel and room, meals, what is not included" value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-input px-4 text-sm font-medium hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
          <Paperclip className="h-4 w-4" />{file || keep ? 'Change the file' : 'Add a file, like a day plan'}
          <input type="file" accept={ACCEPT} className="sr-only" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
        {(file || keep) && (
          <span className="min-w-0 break-all text-sm text-muted-foreground">{file?.name || last?.fileName}
            <button type="button" className="ml-2 font-medium text-destructive hover:underline" onClick={() => { setFile(null); setKeep(false); }}>Remove</button>
          </span>
        )}
      </div>
      <details className="rounded-lg border border-border p-3" open={!!(taxable || gst)}>
        <summary className="cursor-pointer text-sm font-medium">GST in this price, for the receipt</summary>
        <p className="mt-2 text-xs text-muted-foreground">Only our team sees this. Ask the accountant what to write. Left empty, the receipt and the GST register show no tax for this booking.</p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div><Label htmlFor="offer-taxable">Our fee before GST, ₹</Label><Input id="offer-taxable" inputMode="numeric" className="mt-1" value={taxable} onChange={(e) => setTaxable(digits(e.target.value))} /></div>
          <div><Label htmlFor="offer-gst">GST, ₹</Label><Input id="offer-gst" inputMode="numeric" className="mt-1" value={gst} onChange={(e) => setGst(digits(e.target.value))} /></div>
        </div>
      </details>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || !Number(price) || !text.trim()}>
          {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Send this price
        </Button>
        {onCancel && <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}
