// Fields each "More Services" request form collects. The user portal mirrors this in
// src/lib/services.ts; keep the keys, options and rules in step.

// b2b_agent is the travel-agent registration form on the B2B page, kept with the other requests.
export const SERVICE_KEYS = ['flight', 'hotel', 'transport', 'insurance', 'forex', 'b2b_agent', 'tour'] as const;
export type ServiceKey = (typeof SERVICE_KEYS)[number];

// A signed-in customer's request for one of these becomes a booking with an offer they accept.
export const BOOKING_KEYS = ['flight', 'hotel', 'insurance', 'tour'] as const;
export type BookingKey = (typeof BOOKING_KEYS)[number];
export const isBookingKey = (key: unknown): key is BookingKey => BOOKING_KEYS.includes(key as BookingKey);
export const BOOKING_LABELS: Record<BookingKey, string> = { flight: 'Flight', hotel: 'Hotel', insurance: 'Travel insurance', tour: 'Tour' };

export interface FieldSpec {
  key: string;
  label: string;
  type: 'text' | 'longtext' | 'choice' | 'number' | 'date';
  required?: boolean;
  options?: readonly string[];
  min?: number;
  max?: number;
  /** Only asked (and only required) when another field has one of these values. */
  when?: { key: string; in: readonly string[] };
  /** Any number of the options, sent as a list or as text with commas. */
  many?: boolean;
  /** Required as soon as this other field is filled. */
  with?: string;
  /** Date that must fall on or after another date field. */
  after?: string;
  /** Choice that must differ from another field. */
  differentFrom?: string;
  /** Text that must match, with the message shown when it doesn't. */
  pattern?: { re: RegExp; message: string };
}

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'CAD', 'AUD', 'THB', 'SAR', 'Other'] as const;

const REGION = ['Domestic', 'International'] as const;
const GSTIN = { re: /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, message: 'GSTIN should look like 24ABCDE1234F1Z5' };

// Flights 2 to 4 of a multi-city trip. The second is always there.
const LEGS: FieldSpec[] = [2, 3, 4].flatMap((n) => {
  const leg = { required: n === 2, when: { key: 'tripType', in: ['Multi-city'] } };
  return [
    { ...leg, key: `from${n}`, label: `Flight ${n} from`, type: 'text' as const, with: `to${n}` },
    { ...leg, key: `to${n}`, label: `Flight ${n} to`, type: 'text' as const, with: `from${n}` },
    { ...leg, key: `date${n}`, label: `Flight ${n} date`, type: 'date' as const, with: `from${n}`, after: n === 2 ? 'departDate' : `date${n - 1}` },
  ];
});

export const SERVICE_SPECS: Record<ServiceKey, { label: string; fields: FieldSpec[]; summary: (v: Record<string, string>) => string }> = {
  flight: {
    label: 'Flight booking',
    fields: [
      { key: 'tripType', label: 'Trip type', type: 'choice', required: true, options: ['One way', 'Round trip', 'Multi-city'] },
      { key: 'region', label: 'Travel region', type: 'choice', required: true, options: REGION },
      { key: 'from', label: 'From', type: 'text', required: true },
      { key: 'to', label: 'To', type: 'text', required: true },
      { key: 'departDate', label: 'Departure date', type: 'date', required: true },
      { key: 'returnDate', label: 'Return date', type: 'date', required: true, when: { key: 'tripType', in: ['Round trip'] }, after: 'departDate' },
      ...LEGS,
      { key: 'travelClass', label: 'Class', type: 'choice', required: true, options: ['Economy', 'Premium economy', 'Business', 'First'] },
      { key: 'stops', label: 'Stops', type: 'choice', required: true, options: ['Any', 'Non-stop', '1 stop', '2+ stops'] },
      { key: 'adults', label: 'Adults (12+)', type: 'number', required: true, min: 1, max: 9 },
      { key: 'children', label: 'Children (2-12)', type: 'number', min: 0, max: 9 },
      { key: 'infants', label: 'Infants (under 2)', type: 'number', min: 0, max: 9 },
      { key: 'airline', label: 'Preferred airline', type: 'text' },
      { key: 'fare', label: 'Special fare', type: 'choice', options: ['Regular', 'Student', 'Senior citizen'] },
      { key: 'gstin', label: 'GSTIN for the ticket', type: 'text', pattern: GSTIN },
      { key: 'budget', label: 'Budget per person', type: 'text' },
      { key: 'notes', label: 'Other details', type: 'longtext' },
    ],
    summary: (v) => [[`${v.from} → ${v.to}`, ...[2, 3, 4].filter((n) => v[`to${n}`]).map((n) => `${v[`from${n}`]} → ${v[`to${n}`]}`)].join(', '), v.tripType, v.departDate, travellers(v)].filter(Boolean).join(' · '),
  },
  hotel: {
    label: 'Hotel booking',
    fields: [
      { key: 'region', label: 'Region', type: 'choice', required: true, options: REGION },
      { key: 'destination', label: 'Destination / hotel', type: 'text', required: true },
      { key: 'category', label: 'Hotel category', type: 'choice', required: true, options: ['3 star', '4 star', '5 star', 'Luxury', 'Villa / apartment'] },
      { key: 'checkIn', label: 'Check-in', type: 'date', required: true },
      { key: 'checkOut', label: 'Check-out', type: 'date', required: true, after: 'checkIn' },
      { key: 'rooms', label: 'Rooms', type: 'number', required: true, min: 1, max: 20 },
      { key: 'adults', label: 'Adults', type: 'number', required: true, min: 1, max: 50 },
      { key: 'children', label: 'Children', type: 'number', min: 0, max: 20 },
      { key: 'ages', label: 'Ages of the children', type: 'text' },
      { key: 'meals', label: 'Meals', type: 'choice', options: ['Room only', 'Breakfast', 'Breakfast and dinner', 'All meals'] },
      { key: 'pets', label: 'Travelling with a pet', type: 'choice', options: ['No', 'Yes'] },
      { key: 'budget', label: 'Budget per night', type: 'text' },
      { key: 'notes', label: 'Other details', type: 'longtext' },
    ],
    summary: (v) => [v.destination, v.category, v.checkIn && v.checkOut ? `${v.checkIn} to ${v.checkOut}` : '', `${v.rooms} room${v.rooms === '1' ? '' : 's'}`].filter(Boolean).join(' · '),
  },
  transport: {
    label: 'Transport',
    fields: [
      { key: 'tripType', label: 'Trip type', type: 'choice', required: true, options: ['One way', 'Round trip', 'Local rental'] },
      { key: 'vehicle', label: 'Vehicle', type: 'choice', required: true, options: ['Car', 'Tempo traveller', 'Bus', 'Train'] },
      { key: 'from', label: 'Pickup location', type: 'text', required: true },
      { key: 'to', label: 'Drop location', type: 'text', required: true, when: { key: 'tripType', in: ['One way', 'Round trip'] } },
      { key: 'date', label: 'Pickup date', type: 'date', required: true },
      { key: 'returnDate', label: 'Return date', type: 'date', required: true, when: { key: 'tripType', in: ['Round trip'] }, after: 'date' },
      { key: 'travellers', label: 'Travellers', type: 'number', required: true, min: 1, max: 100 },
      { key: 'budget', label: 'Budget', type: 'text' },
      { key: 'notes', label: 'Other details', type: 'longtext' },
    ],
    summary: (v) => [v.vehicle, v.to ? `${v.from} → ${v.to}` : v.from, v.date, `${v.travellers} traveller${v.travellers === '1' ? '' : 's'}`].filter(Boolean).join(' · '),
  },
  insurance: {
    label: 'Travel insurance',
    fields: [
      { key: 'destination', label: 'Destination country / region', type: 'text', required: true },
      { key: 'purpose', label: 'Purpose of travel', type: 'choice', required: true, options: ['Tourism', 'Business', 'Study', 'Visiting family', 'Other'] },
      { key: 'cover', label: 'Cover', type: 'choice', options: ['Basic', 'High', 'Help me choose'] },
      { key: 'startDate', label: 'Trip starts', type: 'date', required: true },
      { key: 'endDate', label: 'Trip ends', type: 'date', required: true, after: 'startDate' },
      { key: 'travellers', label: 'Travellers', type: 'number', required: true, min: 1, max: 20 },
      { key: 'ages', label: 'Traveller ages', type: 'text', required: true },
      { key: 'notes', label: 'Other details', type: 'longtext' },
    ],
    summary: (v) => [v.destination, v.purpose, v.startDate && v.endDate ? `${v.startDate} to ${v.endDate}` : '', `${v.travellers} traveller${v.travellers === '1' ? '' : 's'}`].filter(Boolean).join(' · '),
  },
  forex: {
    label: 'Currency exchange',
    fields: [
      { key: 'have', label: 'I have', type: 'choice', required: true, options: CURRENCIES },
      { key: 'want', label: 'I want', type: 'choice', required: true, options: CURRENCIES, differentFrom: 'have' },
      { key: 'amount', label: 'Amount', type: 'number', required: true, min: 1, max: 100000000 },
      { key: 'mode', label: 'Delivered as', type: 'choice', required: true, options: ['Cash', 'Forex card', 'Wire transfer'] },
      { key: 'neededBy', label: 'Needed by', type: 'date' },
      { key: 'notes', label: 'Other details', type: 'longtext' },
    ],
    summary: (v) => [`${Number(v.amount).toLocaleString('en-IN')} ${v.have} → ${v.want}`, v.mode, v.neededBy].filter(Boolean).join(' · '),
  },
  b2b_agent: {
    label: 'B2B agent registration',
    fields: [
      { key: 'agency', label: 'Agency name', type: 'text', required: true },
      { key: 'gstin', label: 'GSTIN', type: 'text', pattern: GSTIN },
      { key: 'volume', label: 'Visa applications per month', type: 'choice', required: true, options: ['1 to 10', '11 to 50', '51 to 200', 'More than 200'] },
      { key: 'destinations', label: 'Main destinations', type: 'text' },
      { key: 'notes', label: 'Anything else', type: 'longtext' },
    ],
    summary: (v) => [v.agency, v.volume ? `${v.volume} a month` : '', v.gstin].filter(Boolean).join(' · '),
  },
  tour: {
    label: 'Tour package',
    fields: [
      { key: 'region', label: 'Region', type: 'choice', required: true, options: REGION },
      { key: 'destination', label: 'Where to', type: 'text', required: true },
      { key: 'startDate', label: 'First day', type: 'date', required: true },
      { key: 'endDate', label: 'Last day', type: 'date', required: true, after: 'startDate' },
      { key: 'adults', label: 'Adults', type: 'number', required: true, min: 1, max: 60 },
      { key: 'children', label: 'Children', type: 'number', min: 0, max: 30 },
      { key: 'style', label: 'Kind of trip', type: 'choice', many: true, options: ['Beach', 'Mountains', 'City', 'Culture', 'Adventure', 'Family', 'Honeymoon', 'Pilgrimage'] },
      { key: 'category', label: 'Hotels', type: 'choice', required: true, options: ['3 star', '4 star', '5 star'] },
      { key: 'add', label: 'Should be included', type: 'choice', many: true, options: ['Flights', 'Visa', 'All meals', 'Private car', 'Guide'] },
      { key: 'budget', label: 'Budget per person', type: 'text' },
      { key: 'notes', label: 'Other details', type: 'longtext' },
    ],
    summary: (v) => [v.destination, `${v.startDate} to ${v.endDate}`, travellers(v)].filter(Boolean).join(' · '),
  },
};

function travellers(v: Record<string, string>) {
  const parts = [
    [v.adults, 'adult'], [v.children, 'child'], [v.infants, 'infant'],
  ].filter(([n]) => n && n !== '0').map(([n, w]) => `${n} ${w === 'child' && n !== '1' ? 'children' : w + (n === '1' ? '' : 's')}`);
  return parts.join(', ');
}
