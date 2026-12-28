'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowDown, ArrowLeft, ArrowUp, ImagePlus, Palmtree, Plus, X } from 'lucide-react';
import { MEALS, bodyOf, emptyOption, formOf, type TourForm } from '@/components/tours/tour-form';
import { UnsavedBar, useUnsaved } from '@/components/shared/unsaved-bar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { getTours, saveTour, uploadTourPhoto } from '@/lib/api';
import { usePermissions } from '@/lib/usePermissions';
import { formatCurrency } from '@/lib/utils';
import type { Tour } from '@/types';

const digits = (v: string) => v.replace(/\D/g, '');
/** A copy of the list with one row changed. */
const put = <T,>(list: T[], at: number, change: Partial<T>) => list.map((x, i) => (i === at ? { ...x, ...change } : x));
const without = <T,>(list: T[], at: number) => list.filter((_, i) => i !== at);

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div><h2 className="font-semibold text-foreground">{title}</h2>{hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}</div>
        {children}
      </CardContent>
    </Card>
  );
}
function Field({ label, className = '', children }: { label: string; className?: string; children: React.ReactNode }) {
  return <label className={`block text-sm font-medium text-foreground ${className}`}>{label}<span className="mt-1 block">{children}</span></label>;
}
const Remove = ({ label, onClick }: { label: string; onClick: () => void }) => <Button type="button" variant="ghost" size="icon" aria-label={label} onClick={onClick}><X className="h-4 w-4" /></Button>;
const Add = ({ label, onClick }: { label: string; onClick: () => void }) => <Button type="button" variant="outline" size="sm" onClick={onClick}><Plus className="mr-1.5 h-4 w-4" />{label}</Button>;

export default function TourPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = usePermissions();
  const [tour, setTour] = useState<Tour | null>(null);
  const [countries, setCountries] = useState<{ _id: string; name: string; isActive: boolean }[]>([]);
  const [form, setForm] = useState<TourForm | null>(null);
  const [state, setState] = useState<'loading' | 'failed' | 'missing' | 'ready'>('loading');
  const [saving, setSaving] = useState(false);
  const { dirty, markSaved, saved } = useUnsaved(form);

  const take = useCallback((t: Tour | null) => { const next = formOf(t); setTour(t); setForm(next); markSaved(next); }, [markSaved]);
  const load = useCallback(() => {
    setState('loading');
    getTours().then((r) => {
      const found = (r.data.data.tours as Tour[]).find((t) => t._id === id) || null;
      setCountries(r.data.data.countries);
      if (id !== 'new' && !found) { setState('missing'); return; }
      take(found);
      setState('ready');
    }).catch(() => setState('failed'));
  }, [id, take]);
  useEffect(load, [load]);

  const back = <Link href="/tours" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Tours</Link>;
  if (!can('tours', 'manage')) return <div className="p-8">{back}<EmptyState icon={Palmtree} title="You can look at tours, not change them" /></div>;
  if (state !== 'ready' || !form) {
    return <div className="mx-auto max-w-[1100px] p-4 sm:p-6 lg:p-8">{back}{state === 'loading' ? <Skeleton className="h-96" />
      : <EmptyState icon={Palmtree} title={state === 'missing' ? 'This tour is gone' : 'Could not load the tour'} action={state === 'failed' ? <Button onClick={load}>Try again</Button> : undefined} />}</div>;
  }

  const set = (change: Partial<TourForm>) => setForm({ ...form, ...change });
  const nights = form.route.reduce((n, r) => n + (Number(r.nights) || 0), 0);
  const net = form.pricing === 'net';

  const save = async () => {
    setSaving(true);
    try {
      const r = await saveTour(tour?._id || null, bodyOf(form));
      toast({ title: r.data.message, variant: 'success' });
      take(r.data.data);
      if (!tour) router.replace(`/tours/${r.data.data._id}`);
    } catch (err: any) {
      toast({ title: 'Not saved', description: err.response?.data?.message || 'Please try again.', variant: 'destructive' });
    } finally { setSaving(false); }
  };

  const photo = async (file?: File) => {
    if (!file || !tour) return;
    try {
      const r = await uploadTourPhoto(tour._id, file);
      setTour(r.data.data);
      toast({ title: r.data.message, variant: 'success' });
    } catch (err: any) {
      toast({ title: 'Could not save the photo', description: err.response?.data?.message, variant: 'destructive' });
    }
  };

  const setOption = (at: number, change: Partial<TourForm['options'][number]>) => set({ options: put(form.options, at, change) });
  // Hotels and day titles stay beside their own city and day when one is added or removed.
  const removeCity = (at: number) => set({ route: without(form.route, at), options: form.options.map((o) => ({ ...o, hotels: without(form.route.map((_, i) => o.hotels[i] || { hotel: '', room: '' }), at) })) });
  const removeSize = (at: number) => set({ sizes: without(form.sizes, at), options: form.options.map((o) => ({ ...o, per: without(form.sizes.map((_, i) => o.per[i] || ''), at) })) });
  const moveDay = (at: number, by: number) => { const plan = [...form.plan]; [plan[at], plan[at + by]] = [plan[at + by], plan[at]]; set({ plan }); };
  const money = (value: string, onChange: (v: string) => void, label: string) => <Input aria-label={label} inputMode="numeric" className="min-w-[96px]" value={value} onChange={(e) => onChange(digits(e.target.value))} />;

  return (
    <div className="mx-auto max-w-[1100px] p-4 sm:p-6 lg:p-8">
      {back}
      <h1 className="mb-6 text-2xl font-bold tracking-tight text-foreground">{tour ? tour.name : 'New tour'}</h1>
      <div className="space-y-5">
        <Section title="Where">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name of the tour" className="sm:col-span-2"><Input maxLength={80} value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
            <Field label="In India or abroad">
              <NativeSelect value={form.type} onChange={(e) => set({ type: e.target.value as Tour['type'] })}><option value="domestic">In India</option><option value="international">Abroad</option></NativeSelect>
            </Field>
            {form.type === 'domestic'
              ? <Field label="State or area"><Input maxLength={60} placeholder="Kerala" value={form.region} onChange={(e) => set({ region: e.target.value })} /></Field>
              : <Field label="Country"><NativeSelect value={form.country} onChange={(e) => set({ country: e.target.value })}><option value="">Choose a country</option>{countries.map((c) => <option key={c._id} value={c._id}>{c.name}{c.isActive ? '' : ' (off)'}</option>)}</NativeSelect></Field>}
          </div>
          {tour ? (
            <div className="flex flex-wrap items-center gap-4">
              {tour.photo && <img src={tour.photo} alt="" className="h-24 w-40 rounded-lg object-cover" />}
              <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-input px-4 text-sm font-medium hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
                <ImagePlus className="h-4 w-4" />{tour.photo ? 'Change the photo' : 'Add a photo'}<input type="file" accept=".jpg,.jpeg,.png" className="sr-only" onChange={(e) => { photo(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
            </div>
          ) : <p className="text-sm text-muted-foreground">You can add a photo after the first save.</p>}
        </Section>

        <Section title="Cities" hint={`${nights} nights, ${nights + 1} days`}>
          {form.route.map((r, i) => (
            <div key={i} className="flex items-end gap-2">
              <Field label={`City ${i + 1}`} className="flex-1"><Input maxLength={60} value={r.city} onChange={(e) => set({ route: put(form.route, i, { city: e.target.value }) })} /></Field>
              <Field label="Nights" className="w-20"><Input inputMode="numeric" value={r.nights} onChange={(e) => set({ route: put(form.route, i, { nights: digits(e.target.value) }) })} /></Field>
              {form.route.length > 1 && <Remove label={`Remove city ${i + 1}`} onClick={() => removeCity(i)} />}
            </div>
          ))}
          {form.route.length < 15 && <Add label="Add a city" onClick={() => set({ route: [...form.route, { city: '', nights: '1' }] })} />}
        </Section>

        <Section title="Hotels and price" hint="All prices are for one person, with everything. The customer sees only the final price.">
          <div className="flex w-fit gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Kind of price">
            {([['one', 'One price'], ['net', 'Net price and our profit']] as const).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={form.pricing === key} onClick={() => set({ pricing: key })} className={`rounded-lg px-3.5 py-2 text-sm font-medium ${form.pricing === key ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground'}`}>{label}</button>
            ))}
          </div>
          {net && (
            <div className="space-y-4 rounded-lg border border-border p-4">
              <p className="text-sm text-muted-foreground">Only members with full access to tours see this part.</p>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Our profit for one person, ₹"><Input inputMode="numeric" value={form.profit} onChange={(e) => set({ profit: digits(e.target.value) })} /></Field>
                <Field label="Supplier"><Input maxLength={80} value={form.supplier} onChange={(e) => set({ supplier: e.target.value })} /></Field>
                <Field label="Supplier code"><Input maxLength={40} value={form.code} onChange={(e) => set({ code: e.target.value })} /></Field>
              </div>
              <Field label="Notes about the cost"><Textarea rows={2} maxLength={2000} value={form.costNotes} onChange={(e) => set({ costNotes: e.target.value })} /></Field>
              <div className="space-y-2">
                <p className="text-sm font-medium">Group sizes, from small to big</p>
                {form.sizes.map((s, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input aria-label={`People in group ${i + 1}`} inputMode="numeric" className="w-20" value={s.people} onChange={(e) => set({ sizes: put(form.sizes, i, { people: digits(e.target.value) }) })} />
                    <span className="text-sm text-muted-foreground">people in</span>
                    <Input aria-label={`Car of group ${i + 1}`} placeholder="Car, like Innova" maxLength={60} className="max-w-[240px]" value={s.car} onChange={(e) => set({ sizes: put(form.sizes, i, { car: e.target.value }) })} />
                    {form.sizes.length > 1 && <Remove label={`Remove group ${i + 1}`} onClick={() => removeSize(i)} />}
                  </div>
                ))}
                {form.sizes.length < 8 && <Add label="Add a group size" onClick={() => set({ sizes: [...form.sizes, { people: '', car: '' }] })} />}
              </div>
            </div>
          )}
          {form.options.map((o, i) => (
            <fieldset key={i} className="min-w-0 space-y-4 rounded-lg border border-border p-4">
              <legend className="sr-only">Hotel option {i + 1}</legend>
              <div className="flex items-end gap-2">
                <Field label="Name of these hotels" className="flex-1"><Input maxLength={40} placeholder="Standard, or 4 star" value={o.name} onChange={(e) => setOption(i, { name: e.target.value })} /></Field>
                {!net && <Field label="Price, ₹" className="w-36"><Input inputMode="numeric" value={o.price} onChange={(e) => setOption(i, { price: digits(e.target.value) })} /></Field>}
                {form.options.length > 1 && <Remove label={`Remove ${o.name || `option ${i + 1}`}`} onClick={() => set({ options: without(form.options, i) })} />}
              </div>
              {net && (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-muted-foreground">
                      {form.sizes.map((s, at) => <th key={at} className="px-1 pb-1 font-medium">{s.people || '?'} people</th>)}
                      <th className="px-1 pb-1 font-medium">Extra bed</th><th className="px-1 pb-1 font-medium">Child, no bed</th><th className="px-1 pb-1 font-medium">Small child</th><th className="px-1 pb-1 font-medium">Dinner</th>
                    </tr></thead>
                    <tbody>
                      <tr>
                        {form.sizes.map((s, at) => <td key={at} className="p-1">{money(o.per[at] || '', (v) => setOption(i, { per: form.sizes.map((_, x) => (x === at ? v : o.per[x] || '')) }), `Net price for ${s.people} people, ${o.name}`)}</td>)}
                        {(['bed', 'child', 'small', 'meals'] as const).map((k) => <td key={k} className="p-1">{money(o[k], (v) => setOption(i, { [k]: v }), `Net price ${k}, ${o.name}`)}</td>)}
                      </tr>
                      <tr className="text-xs text-muted-foreground">
                        {form.sizes.map((_, at) => <td key={at} className="px-1">{Number(o.per[at]) ? <>Sells for <b className="text-foreground">{formatCurrency(Number(o.per[at]) + Number(form.profit))}</b></> : ''}</td>)}<td colSpan={4} />
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
              {form.route.map((r, at) => {
                const hotel = o.hotels[at] || { hotel: '', room: '' };
                const change = (part: Partial<typeof hotel>) => setOption(i, { hotels: form.route.map((_, x) => (x === at ? { ...hotel, ...part } : o.hotels[x] || { hotel: '', room: '' })) });
                return (
                  <div key={at} className="grid gap-2 sm:grid-cols-[120px_1fr_200px] sm:items-center">
                    <span className="truncate text-sm text-muted-foreground">{r.city || `City ${at + 1}`}</span>
                    <Input aria-label={`Hotel in ${r.city}, ${o.name}`} placeholder="Hotel, or similar" maxLength={300} value={hotel.hotel} onChange={(e) => change({ hotel: e.target.value })} />
                    <Input aria-label={`Room in ${r.city}, ${o.name}`} placeholder="Room" maxLength={60} value={hotel.room} onChange={(e) => change({ room: e.target.value })} />
                  </div>
                );
              })}
            </fieldset>
          ))}
          {form.options.length < 6 && <Add label="Add other hotels" onClick={() => set({ options: [...form.options, emptyOption()] })} />}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Meals"><NativeSelect value={form.meals} onChange={(e) => set({ meals: e.target.value })}><option value="">Not decided</option>{MEALS.map((m) => <option key={m}>{m}</option>)}</NativeSelect></Field>
            <Field label="Car"><Input maxLength={80} placeholder="Private car with driver" value={form.vehicle} onChange={(e) => set({ vehicle: e.target.value })} /></Field>
            {!net && <Field label="Price is for how many together"><Input inputMode="numeric" value={form.people} onChange={(e) => set({ people: digits(e.target.value) })} /></Field>}
          </div>
        </Section>

        <Section title="Travel dates" hint="The price is good for these dates. Outside them, customers read that you send a price. Leave empty for all year.">
          <div className="grid max-w-md grid-cols-2 gap-4">
            <Field label="From"><Input type="date" value={form.from} onChange={(e) => set({ from: e.target.value })} /></Field>
            <Field label="To"><Input type="date" min={form.from} value={form.to} onChange={(e) => set({ to: e.target.value })} /></Field>
          </div>
          {form.closed.map((c, i) => (
            <div key={i} className="flex max-w-lg items-end gap-2">
              <Field label="Not from" className="flex-1"><Input type="date" value={c.from} onChange={(e) => set({ closed: put(form.closed, i, { from: e.target.value }) })} /></Field>
              <Field label="to" className="flex-1"><Input type="date" min={c.from} value={c.to} onChange={(e) => set({ closed: put(form.closed, i, { to: e.target.value }) })} /></Field>
              <Remove label="Remove these days" onClick={() => set({ closed: without(form.closed, i) })} />
            </div>
          ))}
          {(form.from || form.to) && form.closed.length < 12 && <Add label="Add busy days with another price" onClick={() => set({ closed: [...form.closed, { from: '', to: '' }] })} />}
        </Section>

        <Section title="Words for the customer" hint="One point on each line.">
          <div className="grid gap-4 sm:grid-cols-2">
            {([['highlights', 'Best of this tour'], ['notes', 'Important notes'], ['includes', 'Included'], ['excludes', 'Not included']] as const).map(([key, label]) => (
              <Field key={key} label={label}><Textarea rows={6} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} /></Field>
            ))}
          </div>
        </Section>

        <Section title="Day by day" hint="Places: one on each line, like Tea museum: how tea is made.">
          {form.plan.map((d, i) => (
            <fieldset key={i} className="space-y-3 rounded-lg border border-border p-4">
              <legend className="sr-only">Day {i + 1}</legend>
              <div className="flex items-end gap-1">
                <Field label={`Day ${i + 1}`} className="flex-1"><Input maxLength={160} placeholder="Arrive and rest" value={d.title} onChange={(e) => set({ plan: put(form.plan, i, { title: e.target.value }) })} /></Field>
                <Button type="button" variant="ghost" size="icon" disabled={i === 0} aria-label={`Move day ${i + 1} up`} onClick={() => moveDay(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
                <Button type="button" variant="ghost" size="icon" disabled={i === form.plan.length - 1} aria-label={`Move day ${i + 1} down`} onClick={() => moveDay(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
                <Remove label={`Remove day ${i + 1}`} onClick={() => set({ plan: without(form.plan, i) })} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="What happens"><Textarea rows={4} maxLength={1200} value={d.text} onChange={(e) => set({ plan: put(form.plan, i, { text: e.target.value }) })} /></Field>
                <Field label="Places"><Textarea rows={4} value={d.places} onChange={(e) => set({ plan: put(form.plan, i, { places: e.target.value }) })} /></Field>
              </div>
            </fieldset>
          ))}
          {form.plan.length < nights + 1 && <Add label={`Add day ${form.plan.length + 1}`} onClick={() => set({ plan: [...form.plan, { title: '', text: '', places: '' }] })} />}
        </Section>
      </div>
      <UnsavedBar dirty={dirty} saving={saving} onSave={save} onDiscard={() => setForm(saved())} label={tour ? 'You have unsaved changes' : 'This tour is not saved yet'} />
    </div>
  );
}
