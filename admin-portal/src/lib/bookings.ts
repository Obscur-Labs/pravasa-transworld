import { Hotel, Palmtree, Plane, ShieldCheck, type LucideIcon } from 'lucide-react';
import type { BookingService, BookingStage } from '@/types';

export const BOOKING_SERVICES: Record<BookingService, { label: string; icon: LucideIcon }> = {
  flight: { label: 'Flight', icon: Plane },
  hotel: { label: 'Hotel', icon: Hotel },
  insurance: { label: 'Insurance', icon: ShieldCheck },
  tour: { label: 'Tour', icon: Palmtree },
};

/** Stages by whose turn it is. */
export const BOOKING_STAGES: Record<BookingStage, { label: string; variant: 'default' | 'warning' | 'info' | 'success' }> = {
  asked: { label: 'Price to send', variant: 'warning' },
  offer: { label: 'Customer decides', variant: 'info' },
  booking: { label: 'To book', variant: 'default' },
  delivered: { label: 'Done', variant: 'success' },
};

/** The page and number of what a payment is for. */
export const paidFor = (p: { application?: { _id: string; referenceId: string } | null; booking?: { _id: string; referenceId: string } | null }) =>
  (p.booking ? { kind: 'bookings' as const, id: p.booking._id, href: `/bookings/${p.booking._id}`, ref: p.booking.referenceId }
    : p.application ? { kind: 'applications' as const, id: p.application._id, href: `/applications/${p.application._id}`, ref: p.application.referenceId } : null);

/** Days as "5 Jan to 9 Jan 2027". */
export const tripDates = (from: string, to: string) => {
  const day = (iso: string, year: boolean) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
  if (!from) return '';
  return to && to !== from ? `${day(from, from.slice(0, 4) !== to.slice(0, 4))} to ${day(to, true)}` : day(from, true);
};
