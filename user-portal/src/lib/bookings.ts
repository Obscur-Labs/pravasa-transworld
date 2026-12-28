import { Hotel, Palmtree, Plane, ShieldCheck, type LucideIcon } from 'lucide-react';
import type { Booking, BookingService } from '@/types';

export const BOOKING_NAMES: Record<BookingService, string> = { flight: 'Flight', hotel: 'Hotel', insurance: 'Travel insurance', tour: 'Tour' };
export const BOOKING_ICONS: Record<BookingService, LucideIcon> = { flight: Plane, hotel: Hotel, insurance: ShieldCheck, tour: Palmtree };
/** What the customer gets at the end. */
export const BOOKING_FILES: Record<BookingService, string> = { flight: 'Tickets', hotel: 'Hotel voucher', insurance: 'Policy', tour: 'Tour papers' };

export const isWaiting = (b: Pick<Booking, 'status' | 'closed'>) => !b.closed && b.status === 'offer';

/** Where the booking stands, in a few words. */
export function bookingLabel(b: Pick<Booking, 'status' | 'closed' | 'change'>): string {
  if (b.closed) return 'Closed';
  if (b.status === 'asked') return b.change ? 'We change the price' : 'We look for the best price';
  if (b.status === 'offer') return 'Your price is ready';
  return b.status === 'booking' ? 'We are booking it' : 'Booked';
}

/** Days as "5 Jan to 9 Jan 2027". */
export function tripDates(from: string, to: string): string {
  const day = (iso: string, year: boolean) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
  if (!from) return '';
  return to && to !== from ? `${day(from, from.slice(0, 4) !== to.slice(0, 4))} to ${day(to, true)}` : day(from, true);
}
