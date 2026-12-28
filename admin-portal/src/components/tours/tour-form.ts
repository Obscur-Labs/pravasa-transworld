import type { DateSpan, Tour } from '@/types';

export const MEALS = ['No meals', 'Breakfast', 'Breakfast and dinner', 'All meals'];

/** The tour as the form holds it: numbers as text, lists as lines. */
export interface TourForm {
  name: string;
  type: Tour['type'];
  country: string;
  region: string;
  route: { city: string; nights: string }[];
  /** one: a typed price. net: the supplier's price plus our profit, for every group size. */
  pricing: 'one' | 'net';
  sizes: { people: string; car: string }[];
  options: { name: string; price: string; per: string[]; bed: string; child: string; small: string; meals: string; hotels: { hotel: string; room: string }[] }[];
  supplier: string;
  code: string;
  profit: string;
  costNotes: string;
  from: string;
  to: string;
  closed: DateSpan[];
  people: string;
  meals: string;
  vehicle: string;
  highlights: string;
  includes: string;
  excludes: string;
  notes: string;
  plan: { title: string; text: string; places: string }[];
}

const num = (n?: number) => (n ? String(n) : '');
const lines = (v: string) => v.split('\n').map((x) => x.replace(/^[\s\-*\u2022]+/, '').trim()).filter(Boolean);
export const emptyOption = (name = ''): TourForm['options'][number] => ({ name, price: '', per: [], bed: '', child: '', small: '', meals: '', hotels: [] });

export function formOf(t: Tour | null): TourForm {
  return {
    name: t?.name || '', type: t?.type || 'domestic', country: t?.country?._id || '', region: t?.region || '',
    route: t?.route.map((r) => ({ city: r.city, nights: String(r.nights) })) || [{ city: '', nights: '1' }],
    pricing: t?.cost ? 'net' : 'one',
    sizes: t?.sizes.length ? t.sizes.map((s) => ({ people: String(s.people), car: s.car })) : [{ people: '2', car: '' }],
    options: t?.options.map((o, i) => {
      const cost = t.cost?.options[i];
      return { name: o.name, price: num(o.price), per: cost?.per.map(String) || [], bed: num(cost?.bed), child: num(cost?.child), small: num(cost?.small), meals: num(cost?.meals), hotels: o.hotels.map(({ hotel, room }) => ({ hotel, room })) };
    }) || [emptyOption('Standard')],
    supplier: t?.cost?.supplier || '', code: t?.cost?.code || '', profit: num(t?.cost?.profit), costNotes: t?.cost?.notes || '',
    from: t?.valid?.from || '', to: t?.valid?.to || '', closed: t?.valid?.closed || [],
    people: num(t?.people), meals: t?.meals || '', vehicle: t?.vehicle || '',
    highlights: t?.highlights.join('\n') || '', includes: t?.includes.join('\n') || '', excludes: t?.excludes.join('\n') || '', notes: t?.notes.join('\n') || '',
    plan: t?.plan.map((d) => ({ title: d.title, text: d.text, places: d.places.map((p) => (p.text ? `${p.name}: ${p.text}` : p.name)).join('\n') })) || [],
  };
}

/** What the server reads. It checks everything again and counts the customer's price itself. */
export function bodyOf(f: TourForm) {
  const net = f.pricing === 'net';
  return {
    name: f.name, type: f.type, country: f.country, region: f.region,
    route: f.route.map((r) => ({ city: r.city, nights: Number(r.nights) })),
    sizes: net ? f.sizes.map((s) => ({ people: Number(s.people), car: s.car })) : [],
    options: f.options.map((o) => ({ name: o.name, price: Number(o.price), hotels: o.hotels })),
    cost: net ? {
      supplier: f.supplier, code: f.code, profit: Number(f.profit), notes: f.costNotes,
      options: f.options.map((o) => ({ per: f.sizes.map((_, i) => Number(o.per[i])), bed: Number(o.bed), child: Number(o.child), small: Number(o.small), meals: Number(o.meals) })),
    } : null,
    valid: f.from || f.to ? { from: f.from, to: f.to, closed: f.closed } : null,
    people: net ? 0 : Number(f.people), meals: f.meals, vehicle: f.vehicle,
    highlights: lines(f.highlights), includes: lines(f.includes), excludes: lines(f.excludes), notes: lines(f.notes),
    plan: f.plan.map((d) => ({
      title: d.title, text: d.text,
      places: lines(d.places).map((line) => { const at = line.indexOf(': '); return at < 0 ? { name: line, text: '' } : { name: line.slice(0, at), text: line.slice(at + 2) }; }),
    })),
  };
}
