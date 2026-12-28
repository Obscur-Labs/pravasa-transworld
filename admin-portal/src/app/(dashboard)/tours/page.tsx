'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Palmtree, Plus, Trash2 } from 'lucide-react';
import { RulesCard } from '@/components/tours/rules-card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/use-toast';
import { deleteTour, getTours, showTour } from '@/lib/api';
import { usePermissions } from '@/lib/usePermissions';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { Tour } from '@/types';

const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);

export default function ToursPage() {
  const { can } = usePermissions();
  const manage = can('tours', 'manage');
  const [tours, setTours] = useState<Tour[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<'tours' | 'rules'>('tours');
  const [search, setSearch] = useState('');
  const [remove, setRemove] = useState<Tour | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    getTours().then((r) => setTours(r.data.data.tours)).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const toggle = async (t: Tour) => {
    try {
      const r = await showTour(t._id, !t.live);
      setTours((old) => old && old.map((x) => (x._id === t._id ? r.data.data : x)));
      toast({ title: r.data.message, variant: 'success' });
    } catch (err: any) {
      toast({ title: 'Could not change it', description: err.response?.data?.message, variant: 'destructive' });
    }
  };

  const q = search.trim().toLowerCase();
  const shown = tours?.filter((t) => !q || [t.name, t.region, t.country?.name, ...t.route.map((r) => r.city)].some((x) => x?.toLowerCase().includes(q)));

  return (
    <div className="mx-auto max-w-[1400px] p-4 sm:p-6 lg:p-8">
      <PageHeader title="Tours" description="Ready tours on the website. A customer asks for one, and you send the final price under Travel Bookings."
        action={manage && <Button asChild><Link href="/tours/new"><Plus className="mr-1.5 h-4 w-4" />Add a tour</Link></Button>} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-xl bg-muted p-1" role="tablist" aria-label="Tours">
          {([['tours', 'Tours'], ['rules', 'Payment and cancellation']] as const).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => setView(key)}
              className={cn('rounded-lg px-3.5 py-2 text-sm font-medium', view === key ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{label}</button>
          ))}
        </div>
        {view === 'tours' && <Input type="search" aria-label="Search tours" placeholder="Name, place or city" className="max-w-xs" value={search} onChange={(e) => setSearch(e.target.value)} />}
      </div>

      {view === 'rules' ? <RulesCard manage={manage} />
        : !shown ? failed
          ? <EmptyState icon={Palmtree} title="Could not load the tours" action={<Button onClick={load}>Try again</Button>} />
          : <div className="grid gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>
          : shown.length === 0 ? <EmptyState icon={Palmtree} title={q ? 'Nothing found' : 'No tours yet'} description={q ? undefined : 'Until you add one, customers can only ask for a tour of their own.'} /> : (
            <Card>
              <ul className="divide-y divide-border">
                {shown.map((t) => {
                  const photo = t.photo || t.country?.images?.[0];
                  const over = !!t.valid && t.valid.to < today();
                  const off = t.type === 'international' && !t.country?.isActive;
                  return (
                    <li key={t._id} className="flex flex-wrap items-center gap-4 p-4">
                      <span className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground">
                        {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : <Palmtree className="h-6 w-6" />}
                      </span>
                      <div className="min-w-0 flex-1 basis-40">
                        {manage ? <Link href={`/tours/${t._id}`} className="font-semibold text-foreground hover:underline">{t.name}</Link> : <p className="font-semibold text-foreground">{t.name}</p>}
                        <p className="text-xs text-muted-foreground">{[t.type === 'domestic' ? t.region : t.country?.name, `${t.nights} nights`, t.route.map((r) => r.city).join(', ')].filter(Boolean).join(' · ')}</p>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {over && <Badge variant="warning">Price ended {formatDate(t.valid!.to)}</Badge>}
                          {off && <Badge variant="warning">The country is off, so customers do not see it</Badge>}
                        </div>
                      </div>
                      <p className="text-sm sm:text-right"><b className="block tabular-nums text-foreground">{formatCurrency(t.price)}</b><span className="text-xs text-muted-foreground">{t.sizes.length > 1 || t.options.length > 1 ? 'from, one person' : 'one person'}</span></p>
                      <div className="ml-auto flex items-center gap-1.5">
                        <Switch checked={t.live} disabled={!manage} onChange={() => toggle(t)} label={`Show ${t.name} to customers`} /><span className="w-12 text-xs text-muted-foreground">{t.live ? 'Shown' : 'Hidden'}</span>
                        {t.live && !off && <Button asChild variant="ghost" size="icon"><a href={`${process.env.NEXT_PUBLIC_USER_PORTAL_URL || 'https://pravasatransworld.com'}/tours/${t.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${t.name} on the website`}><ExternalLink className="h-4 w-4" /></a></Button>}
                        {manage && <Button variant="ghost" size="icon" aria-label={`Move ${t.name} to Trash`} onClick={() => setRemove(t)}><Trash2 className="h-4 w-4" /></Button>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
      <ConfirmDialog open={!!remove} onOpenChange={(v) => !v && setRemove(null)} title="Move this tour to Trash?" description="Customers no longer see it. Open bookings of this tour stay." confirmLabel="Move to Trash"
        onConfirm={async () => {
          try { await deleteTour(remove!._id); toast({ title: 'Moved to Trash', variant: 'success' }); load(); } catch { toast({ title: 'Could not move it', variant: 'destructive' }); }
        }} />
    </div>
  );
}
