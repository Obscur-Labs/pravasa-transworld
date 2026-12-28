'use client';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { BookingRow, useBookings } from '@/components/bookings/BookingList';
import { Card, CardContent } from '@/components/ui/card';
import { BOOKING_NAMES } from '@/lib/bookings';
import type { Application, BookingService } from '@/types';

const day = (iso?: string | null) => (iso ? String(iso).slice(0, 10) : '');

/** Flight, hotel, insurance and tour for the trip of this visa. */
export default function TripExtras({ application: app }: { application: Application }) {
  const rows = useBookings(app._id);
  const country = app.country?.name || '';
  const [from, to] = [day(app.travelDate), day(app.travelEndDate)];
  const people = { adults: String(app.adults || 1), children: String(app.children || 0) };
  // The answers we know already, by the names the request forms use.
  const known: Record<BookingService, [string, Record<string, string>]> = {
    flight: ['flight-booking', { to: country, departDate: from, returnDate: to, ...people }],
    hotel: ['hotel-booking', { destination: country, checkIn: from, checkOut: to, ...people }],
    insurance: ['travel-insurance', { destination: country, startDate: from, endDate: to, travellers: String((app.adults || 1) + (app.children || 0)) }],
    tour: ['tour-package', { region: 'International', destination: country, startDate: from, endDate: to, ...people }],
  };
  const missing = (Object.keys(known) as BookingService[]).filter((s) => !rows.some((b) => b.service === s && !b.closed));

  return (
    <Card>
      <CardContent className="space-y-3 p-5">
        <h2 className="font-bold">Also for this trip</h2>
        {rows.map((b) => <BookingRow key={b._id} booking={b} />)}
        {missing.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {missing.map((s) => {
              const [slug, answers] = known[s];
              const query = new URLSearchParams({ for: app._id, ...Object.fromEntries(Object.entries(answers).filter(([, v]) => v)) });
              return <Link key={s} href={`/services/${slug}?${query}`} className="chip"><Plus className="h-4 w-4" aria-hidden />{BOOKING_NAMES[s]}</Link>;
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
