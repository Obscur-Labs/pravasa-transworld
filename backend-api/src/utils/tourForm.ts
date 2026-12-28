import { ITour, MEALS, TOUR_TYPES, TourCost } from '../models/Tour';

/** Thrown for anything staff have to correct. */
export class TourError extends Error {}
const fail = (message: string): never => { throw new TourError(message); };

type Raw = Record<string, any>;
const text = (v: unknown, label: string, max: number, min = 1): string => {
  const s = String(v ?? '').trim();
  if (s.length < min) fail(`${label} is missing`);
  return s.length > max ? fail(`${label} is too long, up to ${max} letters`) : s;
};
const whole = (v: unknown, label: string, min = 0, max = 100_000_000): number => {
  const n = Number(v ?? 0);
  return Number.isInteger(n) && n >= min && n <= max ? n : fail(`${label}: enter a whole number from ${min}`);
};
const list = <T>(v: unknown, label: string, most: number, read: (x: Raw, i: number) => T): T[] => {
  const rows = Array.isArray(v) ? v : [];
  return rows.length > most ? fail(`${label}: up to ${most}`) : rows.map((x, i) => read(x ?? {}, i));
};
const words = (v: unknown, label: string, max = 200) => [...new Set(list(v, label, 30, (x) => text(x, label, max)))];
const day = (v: unknown, label: string) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) && !Number.isNaN(Date.parse(String(v))) ? String(v) : fail(`${label} is missing`));
const span = (x: Raw) => {
  const [from, to] = [day(x?.from, 'First date'), day(x?.to, 'Last date')];
  return to < from ? fail('Please check the dates of the price') : { from, to };
};

function readCost(cost: Raw, sizes: ITour['sizes'], options: number): TourCost {
  if (!Array.isArray(cost.options) || cost.options.length !== options) fail('Write the net price for every hotel option');
  return {
    supplier: text(cost.supplier, 'Supplier', 80, 0), code: text(cost.code, 'Supplier code', 40, 0),
    profit: whole(cost.profit, 'Profit for one person', 0, 1_000_000), notes: text(cost.notes, 'Notes about the cost', 2000, 0),
    options: list(cost.options, 'Hotel options', 6, (x) => ({
      per: sizes.map((s, i) => whole(x.per?.[i], `Net price for ${s.people} people`, 1)),
      bed: whole(x.bed, 'Extra bed'), child: whole(x.child, 'Child without bed'), small: whole(x.small, 'Small child'), meals: whole(x.meals, 'Dinner'),
    })),
  };
}

/** Checks the tour form. With net prices the price of the customer is counted, not typed: net + profit. */
export function readTourForm(body: Raw): Partial<ITour> {
  const type = TOUR_TYPES.includes(body.type) ? (body.type as ITour['type']) : fail('Choose domestic or international');
  const route = list(body.route, 'Cities', 15, (x) => ({ city: text(x.city, 'City', 60), nights: whole(x.nights, 'Nights', 1, 60) }));
  if (!route.length) fail('Add the first city');
  const nights = route.reduce((n, x) => n + x.nights, 0);
  if (nights > 60) fail('A tour can have up to 60 nights');

  const sizes = body.cost ? list(body.sizes, 'Group sizes', 8, (x) => ({ people: whole(x.people, 'People in the group', 1, 60), car: text(x.car, 'Car', 60, 0) })) : [];
  if (body.cost && (!sizes.length || sizes.some((x, i) => i > 0 && x.people <= sizes[i - 1].people))) fail('Write the group sizes from small to big');
  const cost = body.cost ? readCost(body.cost, sizes, body.options?.length) : null;
  const plus = (net: number) => (net && cost ? net + cost.profit : 0);

  const options = list(body.options, 'Hotel options', 6, (x, i) => {
    const net = cost?.options[i];
    return {
      name: text(x.name || `Option ${i + 1}`, 'Option name', 40),
      price: net ? plus(net.per[0]) : whole(x.price, 'Price for one person', 1),
      rates: net ? net.per.map(plus) : [], bed: plus(net?.bed ?? 0), child: plus(net?.child ?? 0), small: plus(net?.small ?? 0),
      // One place for every city, also when the hotel is not decided yet.
      hotels: route.map(({ city }, at) => ({ city, hotel: text(x.hotels?.[at]?.hotel, 'Hotel', 300, 0), room: text(x.hotels?.[at]?.room, 'Room', 60, 0) })),
    };
  });
  if (!options.length) fail('Add a price');
  if (new Set(options.map((x) => x.name.toLowerCase())).size < options.length) fail('Two options have the same name');

  const plan = list(body.plan, 'Day plan', 61, (x, i) => ({
    title: text(x.title, `Title of day ${i + 1}`, 160), text: text(x.text, `Day ${i + 1}`, 1200, 0),
    places: list(x.places, `Places of day ${i + 1}`, 20, (y) => ({ name: text(y.name, 'Place', 100), text: text(y.text, 'About the place', 500, 0) })),
  }));
  if (plan.length > nights + 1) fail(`The day plan has ${plan.length} days, but the tour has ${nights + 1}`);

  return {
    name: text(body.name, 'Name of the tour', 80), type, region: type === 'domestic' ? text(body.region, 'State or area', 60) : '',
    route, nights, options, sizes, cost, price: Math.min(...options.map((x) => x.price)),
    valid: body.valid ? { ...span(body.valid), closed: list(body.valid.closed, 'Busy days', 12, span) } : null,
    people: cost ? 0 : whole(body.people, 'How many together', 0, 60),
    meals: MEALS.includes(body.meals ?? '') ? body.meals ?? '' : fail('Choose the meals'), vehicle: text(body.vehicle, 'Car', 80, 0),
    includes: words(body.includes, 'Included'), excludes: words(body.excludes, 'Not included'), highlights: words(body.highlights, 'Best of the tour'),
    notes: words(body.notes, 'Important notes', 400), plan,
  };
}
