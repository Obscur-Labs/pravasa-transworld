'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BellRing, BookUser, Loader2, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/use-toast';
import { getPassports, remindPassport } from '@/lib/api';
import { usePermissions } from '@/lib/usePermissions';
import { formatDate } from '@/lib/utils';
import type { EndingPassport } from '@/types';

const GROUPS: { state: EndingPassport['state']; title: string; text: string }[] = [
  { state: 'short', title: 'Too short for the open trip', text: 'Less than 6 months left after the trip, or 3 for Schengen countries.' },
  { state: 'ended', title: 'Already ended', text: '' },
  { state: 'soon', title: 'Ending in the next 9 months', text: '' },
];
const WEEK = 7 * 86400000;

export default function PassportsPage() {
  const { can } = usePermissions();
  const [rows, setRows] = useState<EndingPassport[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    setFailed(false);
    getPassports().then((r) => setRows(r.data.data)).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const remind = async (p: EndingPassport) => {
    setBusy(p.id);
    try {
      const { remindedAt } = (await remindPassport(p.customer._id, p.id)).data.data;
      setRows((old) => old && old.map((x) => (x.id === p.id ? { ...x, remindedAt } : x)));
      toast({ title: 'Reminder sent', description: `${p.customer.name} has it in the chat and by email.`, variant: 'success' });
    } catch (err) {
      toast({ title: (err as { response?: { data?: { message?: string } } }).response?.data?.message || 'Could not send the reminder', variant: 'destructive' });
    } finally { setBusy(''); }
  };

  const q = search.trim().toLowerCase();
  const shown = rows?.filter((p) => !q || [p.name, p.customer.name, p.customer.phone, p.trip?.country, p.trip?.referenceId].some((x) => x?.toLowerCase().includes(q)));

  return (
    <div className="mx-auto max-w-[1400px] p-4 sm:p-6 lg:p-8">
      <PageHeader title="Passports" description="Passports that end soon, read from applications and the customers' own papers." />
      <Input type="search" aria-label="Search passports" placeholder="Name, phone, country or application" value={search} onChange={(e) => setSearch(e.target.value)} className="mb-6 max-w-sm" />
      {!shown && failed && <EmptyState icon={BookUser} title="Could not load the passports" action={<Button onClick={load}>Try again</Button>} />}
      {!shown && !failed && <div className="grid gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>}
      {shown?.length === 0 && <EmptyState icon={BookUser} title={q ? 'Nobody found' : 'No passport ends soon'} description={q ? undefined : 'Passports with less than 9 months left appear here.'} />}
      <div className="grid gap-8">
        {shown && GROUPS.map(({ state, title, text }) => {
          const list = shown.filter((p) => p.state === state);
          if (!list.length) return null;
          return (
            <section key={state} aria-label={title}>
              <h2 className="text-lg font-bold text-foreground">{title} <span className="text-sm font-normal text-muted-foreground">({list.length})</span></h2>
              {text && <p className="text-sm text-muted-foreground">{text}</p>}
              <Card className="mt-3 divide-y divide-border">
                {list.map((p) => {
                  const again = p.remindedAt && Date.now() - +new Date(p.remindedAt) < WEEK;
                  return (
                    <div key={p.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
                      <div className="min-w-[180px] flex-1">
                        <p className="font-semibold text-foreground">{p.name}</p>
                        <p className="text-xs text-muted-foreground"><Link href={`/users/${p.customer._id}`} className="hover:underline">{p.customer.name}</Link>, {p.customer.phone}</p>
                      </div>
                      <div className="min-w-[150px]">
                        <p className={`text-sm font-semibold ${state === 'soon' ? 'text-foreground' : 'text-destructive'}`}>{formatDate(p.expires)}</p>
                        <p className="text-xs text-muted-foreground">{state === 'short' && p.trip ? `Needed until ${formatDate(p.trip.needed)}` : 'Passport end date'}</p>
                      </div>
                      <div className="min-w-[180px] flex-1 text-sm">
                        {p.trip ? (
                          <Link href={`/applications/${p.trip._id}`} className="hover:underline">
                            <span className="text-foreground">{p.trip.country}{p.trip.travelDate && `, ${formatDate(p.trip.travelDate)}`}</span>
                            <span className="block font-mono text-xs text-muted-foreground">{p.trip.referenceId}</span>
                          </Link>
                        ) : <span className="text-muted-foreground">No open trip</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        {can('chat') && <Button asChild size="icon" variant="ghost"><Link href={`/chat?user=${p.customer._id}`} aria-label={`Chat with ${p.customer.name}`}><MessageCircle className="h-4 w-4" /></Link></Button>}
                        {can('applications', 'manage') && (
                          <Button size="sm" variant="outline" disabled={!!again || !!busy} onClick={() => remind(p)}>
                            {busy === p.id ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <BellRing className="mr-1.5 h-4 w-4" />}
                            {again ? `Reminded ${formatDate(p.remindedAt!)}` : 'Remind'}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </Card>
            </section>
          );
        })}
      </div>
    </div>
  );
}
