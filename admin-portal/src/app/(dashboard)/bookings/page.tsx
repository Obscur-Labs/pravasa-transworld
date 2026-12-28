'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PlaneTakeoff, Plus } from 'lucide-react';
import { NewBookingDialog } from '@/components/bookings/book-dialog';
import { useSocket } from '@/components/providers/SocketProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination, usePagination } from '@/components/ui/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { getBookings } from '@/lib/api';
import { BOOKING_SERVICES, BOOKING_STAGES, tripDates } from '@/lib/bookings';
import { usePermissions } from '@/lib/usePermissions';
import { cn, formatCurrency, timeAgo } from '@/lib/utils';
import type { BookingRow, BookingService, BookingStage } from '@/types';

type Filter = 'open' | BookingStage | 'closed';
const FILTERS: [Filter, string][] = [['open', 'All open'], ['asked', 'Price to send'], ['offer', 'Customer decides'], ['booking', 'To book'], ['delivered', 'Done'], ['closed', 'Closed']];
const matches = (b: BookingRow, f: Filter) => (f === 'closed' ? !!b.closed : !b.closed && (f === 'open' ? b.status !== 'delivered' : b.status === f));

export default function BookingsPage() {
  const { can } = usePermissions();
  const { unreadCount } = useSocket();
  const [rows, setRows] = useState<BookingRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>('open');
  const [service, setService] = useState<BookingService | ''>('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    getBookings().then((r) => setRows(r.data.data)).catch(() => setFailed(true));
  }, []);
  // A new alert can mean a new request or an answer.
  useEffect(load, [load, unreadCount]);

  const q = search.trim().toLowerCase();
  const found = (rows || []).filter((b) => (!service || b.service === service)
    && (!q || [b.referenceId, b.title, b.user?.name, b.user?.phone, b.application?.referenceId].some((x) => x?.toLowerCase().includes(q))));
  const shown = found.filter((b) => matches(b, filter));
  const { pageItems, paginationProps } = usePagination(shown, 'bookings', `${filter}|${service}|${q}`);

  return (
    <div className="mx-auto max-w-[1400px] p-4 sm:p-6 lg:p-8">
      <PageHeader title="Travel Bookings" description="Flights, hotels, insurance and tours. Send a price, book after the customer says yes, then send the tickets."
        action={can('bookings', 'manage') && <Button onClick={() => setAdding(true)}><Plus className="mr-1.5 h-4 w-4" />New booking</Button>} />

      <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Stage">
        {FILTERS.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
            className={cn('rounded-full border px-3 py-1.5 text-xs font-medium transition-colors', filter === key ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:text-foreground')}>
            {label} <span className="tabular-nums opacity-80">{found.filter((b) => matches(b, key)).length}</span>
          </button>
        ))}
      </div>
      <div className="mb-5 flex flex-wrap gap-2">
        <Input type="search" aria-label="Search bookings" placeholder="Name, phone, place or number" className="max-w-sm" value={search} onChange={(e) => setSearch(e.target.value)} />
        <NativeSelect aria-label="Service" className="w-auto" value={service} onChange={(e) => setService(e.target.value as BookingService | '')}>
          <option value="">All services</option>
          {Object.entries(BOOKING_SERVICES).map(([key, s]) => <option key={key} value={key}>{s.label}</option>)}
        </NativeSelect>
      </div>

      {!rows ? failed
        ? <EmptyState icon={PlaneTakeoff} title="Could not load the bookings" action={<Button onClick={load}>Try again</Button>} />
        : <div className="grid gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>
        : shown.length === 0 ? <EmptyState icon={PlaneTakeoff} title={rows.length ? 'Nothing here' : 'No bookings yet'} description={rows.length ? undefined : 'Requests from signed-in customers appear here.'} /> : (
          <Card>
            <ul className="divide-y divide-border">
              {pageItems.map((b) => {
                const { icon: Icon, label } = BOOKING_SERVICES[b.service];
                return (
                  <li key={b._id}>
                    <Link href={`/bookings/${b._id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 hover:bg-muted/50">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-5 w-5" aria-label={label} /></span>
                      <span className="min-w-0 flex-1 basis-52">
                        <span className="block truncate font-semibold text-foreground">{b.title} <span className="font-mono text-xs font-normal text-muted-foreground">{b.referenceId}</span></span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[b.user?.name || 'Customer', tripDates(b.startDate, b.endDate), `${b.people} ${b.people === 1 ? 'person' : 'people'}`, b.assignedTo?.name].filter(Boolean).join(' · ')}
                        </span>
                        {b.change && !b.closed && b.status === 'asked' && <span className="mt-0.5 block truncate text-xs text-warning">Change: {b.change}</span>}
                      </span>
                      <span className="ml-auto flex items-center gap-3 text-right">
                        {b.due > 0 && <span className="text-xs text-muted-foreground"><b className="tabular-nums text-foreground">{formatCurrency(b.due)}</b> to pay</span>}
                        <span className="grid justify-items-end gap-1">
                          {b.closed ? <Badge variant="secondary">Closed</Badge> : <Badge variant={BOOKING_STAGES[b.status].variant}>{BOOKING_STAGES[b.status].label}</Badge>}
                          <span className="text-[11px] text-muted-foreground">{timeAgo(b.updatedAt)}</span>
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <Pagination {...paginationProps} />
          </Card>
        )}
      <NewBookingDialog open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}
