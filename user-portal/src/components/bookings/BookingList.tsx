'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useSocket } from '@/components/providers/SocketProvider';
import { getBookings } from '@/lib/api';
import { BOOKING_ICONS, BOOKING_NAMES, bookingLabel, isWaiting, tripDates } from '@/lib/bookings';
import { cn, formatCurrency } from '@/lib/utils';
import type { Booking } from '@/types';

/** The customer's travel bookings, kept fresh by notifications. */
export function useBookings(application?: string) {
  const { socket } = useSocket();
  const [rows, setRows] = useState<Booking[]>([]);
  useEffect(() => {
    const load = () => { getBookings(application).then((r) => setRows(r.data.data)).catch(() => {}); };
    load();
    socket?.on('notification', load);
    return () => { socket?.off('notification', load); };
  }, [socket, application]);
  return rows;
}

export function BookingRow({ booking: b }: { booking: Booking }) {
  const Icon = BOOKING_ICONS[b.service];
  const waiting = isWaiting(b);
  return (
    <Link href={`/bookings/${b._id}`} className={cn('flex items-center gap-3.5 rounded-[18px] border bg-white p-3.5 transition-colors hover:border-brand-600', waiting ? 'border-2 border-brand-600' : 'border-slate-200')}>
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-brand-950 text-white"><Icon className="h-5 w-5" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <b className="block truncate">{b.title}</b>
        <span className="block truncate text-sm text-slate-500">{[BOOKING_NAMES[b.service], tripDates(b.startDate, b.endDate)].filter(Boolean).join(', ')}</span>
        <span className={cn('block text-sm font-semibold', waiting ? 'text-brand-700' : b.status === 'delivered' && !b.closed ? 'text-green-700' : 'text-slate-700')}>
          {bookingLabel(b)}{waiting && b.offer ? `, ${formatCurrency(b.offer.price)}` : ''}{b.due ? `, ${formatCurrency(b.due)} to pay` : ''}
        </span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
    </Link>
  );
}

/** Open bookings on My trips, or all of them. Shows nothing when there are none. */
export default function BookingList({ all = false, className }: { all?: boolean; className?: string }) {
  const found = useBookings();
  const today = new Date().toISOString().slice(0, 10);
  const rows = all ? found : found.filter((b) => !b.closed && (b.status !== 'delivered' || !!b.due || (b.endDate || b.startDate) >= today));
  if (!rows.length) return null;
  return (
    <section aria-labelledby="bookings" className={cn('mb-8', className)}>
      <h2 id="bookings" className="mb-3 text-lg font-extrabold">Flights, hotels and tours</h2>
      <div className="grid gap-3 md:grid-cols-2">{rows.map((b) => <BookingRow key={b._id} booking={b} />)}</div>
    </section>
  );
}
