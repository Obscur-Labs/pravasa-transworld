/**
 * The rules of the accounts. admin-portal/src/config/books.ts is a copy, so the forms count
 * the same way: keep the two files equal.
 * Money is in paise (whole numbers). A debit is plus, a credit is minus, an entry adds up to 0.
 */

export const TYPES = {
  bill: 'Supplier bill', billback: 'Supplier credit note', invoice: 'Sales invoice', credit: 'Credit note to customer',
  receipt: 'Money in', payment: 'Money out', transfer: 'Bank and cash transfer', journal: 'Journal',
} as const;
export type EntryType = keyof typeof TYPES;
export const PAPERS: EntryType[] = ['bill', 'billback', 'invoice', 'credit'];
export const isOurs = (type: string) => type === 'invoice' || type === 'credit';
const isBack = (type: string) => type === 'credit' || type === 'billback';

type Side = 'asset' | 'owed' | 'in' | 'cost';
/** "in" and "cost" make the profit, the others stay in the balance sheet. */
export const GROUPS = [
  { id: 'cash', name: 'Cash', side: 'asset' },
  { id: 'bank', name: 'Bank', side: 'asset' },
  { id: 'clients', name: 'Customers', side: 'asset' },
  { id: 'credits', name: 'Tax credits and advances', side: 'asset' },
  { id: 'fixed', name: 'Computers, furniture and other property', side: 'asset' },
  { id: 'suppliers', name: 'Suppliers', side: 'owed' },
  { id: 'taxes', name: 'GST, TDS and TCS to pay', side: 'owed' },
  { id: 'loans', name: 'Loans', side: 'owed' },
  { id: 'dues', name: 'Other money to pay', side: 'owed' },
  { id: 'capital', name: 'Capital of the partners', side: 'owed' },
  { id: 'sales', name: 'Sales', side: 'in' },
  { id: 'income', name: 'Other income', side: 'in' },
  { id: 'costs', name: 'Cost of trips', side: 'cost' },
  { id: 'expenses', name: 'Office expenses', side: 'cost' },
] as const satisfies readonly { id: string; name: string; side: Side }[];
export type GroupId = (typeof GROUPS)[number]['id'];
export const groupOf = (id: string) => GROUPS.find((g) => g.id === id);
export const sideOf = (id: string): Side => groupOf(id)?.side ?? 'asset';
export const isProfit = (group: string) => ['in', 'cost'].includes(sideOf(group));

/** What a line of a bill or an invoice is. A fare or a visa fee belongs to the airline or the embassy, so it has no GST of ours. */
export const KINDS = [
  { id: 'fare', name: 'Ticket fare or visa fee', sac: '' },
  { id: 'service', name: 'Service charge', sac: '998559' },
  { id: 'hotel', name: 'Hotel', sac: '998552' },
  { id: 'tour', name: 'Tour package', sac: '998555' },
  { id: 'insurance', name: 'Insurance or travel help', sac: '998559' },
  { id: 'other', name: 'Other', sac: '998559' },
] as const;
export type KindId = (typeof KINDS)[number]['id'];
export const kindOf = (id: string) => KINDS.find((k) => k.id === id);
export const RATES = [0, 5, 12, 18, 28, 40];

/** Key, name, group. Every company starts with these. */
export const LEDGERS: [string, string, GroupId][] = [
  ['cash', 'Cash', 'cash'], ['bank', 'Bank account', 'bank'],
  ['fareSold', 'Fares and visa fees from customers', 'sales'], ['serviceSold', 'Service charges', 'sales'], ['hotelSold', 'Hotels sold', 'sales'],
  ['tourSold', 'Tour packages sold', 'sales'], ['insuranceSold', 'Insurance sold', 'sales'], ['otherSold', 'Other sales', 'sales'],
  ['fareCost', 'Fares and visa fees paid', 'costs'], ['serviceCost', 'Service charges of suppliers', 'costs'], ['hotelCost', 'Hotels bought', 'costs'],
  ['tourCost', 'Tour packages bought', 'costs'], ['insuranceCost', 'Insurance bought', 'costs'], ['otherCost', 'Other trip costs', 'costs'],
  ['agentCommission', 'Commission to agents', 'costs'],
  ['commission', 'Commission from suppliers', 'income'], ['discount', 'Discount from suppliers', 'income'], ['interest', 'Interest received', 'income'],
  ['igstIn', 'IGST credit', 'credits'], ['cgstIn', 'CGST credit', 'credits'], ['sgstIn', 'SGST credit', 'credits'], ['tdsIn', 'TDS cut from us', 'credits'],
  ['igstOut', 'IGST to pay', 'taxes'], ['cgstOut', 'CGST to pay', 'taxes'], ['sgstOut', 'SGST to pay', 'taxes'], ['tdsOut', 'TDS to pay', 'taxes'], ['tcsOut', 'TCS to pay', 'taxes'],
  ['capital', 'Capital', 'capital'], ['drawings', 'Money taken by the partners', 'capital'], ['round', 'Rounding', 'expenses'],
  ...['Rent', 'Salary', 'Electricity', 'Phone and internet', 'Marketing', 'Software', 'Bank charges', 'Legal and accountant', 'Office costs', 'Staff travel', 'Printing and courier', 'Other expenses']
    .map((name): [string, string, GroupId] => [name.toLowerCase().replace(/ /g, '-'), name, 'expenses']),
];

export const STATES: Record<string, string> = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
  10: 'Bihar', 11: 'Sikkim', 12: 'Arunachal Pradesh', 13: 'Nagaland', 14: 'Manipur', 15: 'Mizoram', 16: 'Tripura', 17: 'Meghalaya', 18: 'Assam', 19: 'West Bengal', 20: 'Jharkhand',
  21: 'Odisha', 22: 'Chhattisgarh', 23: 'Madhya Pradesh', 24: 'Gujarat', 26: 'Dadra and Nagar Haveli and Daman and Diu', 27: 'Maharashtra', 29: 'Karnataka', 30: 'Goa',
  31: 'Lakshadweep', 32: 'Kerala', 33: 'Tamil Nadu', 34: 'Puducherry', 35: 'Andaman and Nicobar', 36: 'Telangana', 37: 'Andhra Pradesh', 38: 'Ladakh', 97: 'Other territory',
};

const SIGNS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** The last sign of a GSTIN is counted from the others, so a typing mistake is noticed. */
export function goodGstin(value: string): boolean {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(value) || !STATES[value.slice(0, 2)]) return false;
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const n = SIGNS.indexOf(value[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(n / 36) + (n % 36);
  }
  return SIGNS[(36 - (sum % 36)) % 36] === value[14];
}

/** 2026-06-25 is in the year "26-27". The year of the accounts starts on 1 April. */
export const yearOf = (day: string) => {
  const [y, m] = day.split('-').map(Number);
  const from = m < 4 ? y - 1 : y;
  return `${String(from).slice(2)}-${String(from + 1).slice(2)}`;
};
export const yearStart = (day: string) => `20${yearOf(day).slice(0, 2)}-04-01`;

export interface PaperLine { kind: string; amount: number; rate: number; claim?: boolean }
export interface Paper { type: string; items: PaperLine[]; discount?: number; commission?: number; tds?: number; tcsRate?: number; total?: number }
export type CountedLine<T extends PaperLine = PaperLine> = T & { igst: number; cgst: number; sgst: number; tax: number };

/** GST of one line. In our own state it is two equal halves. */
export function taxOf({ amount, rate }: { amount: number; rate: number }, inter: boolean) {
  if (inter) return { igst: Math.round((amount * rate) / 100), cgst: 0, sgst: 0 };
  const half = Math.round((amount * rate) / 200);
  return { igst: 0, cgst: half, sgst: half };
}

/**
 * Counts a bill or an invoice. `total` is what is printed on a supplier bill; an invoice of
 * ours is rounded to full rupees. `inter` means the other side is in another state.
 */
export function count<T extends PaperLine>(paper: Omit<Paper, 'items'> & { items: T[] }, inter: boolean) {
  const ours = isOurs(paper.type);
  const items = paper.items.map((x): CountedLine<T> => {
    const tax = taxOf(x, inter);
    return { ...x, ...tax, tax: tax.igst + tax.cgst + tax.sgst };
  });
  const sum = (key: 'amount' | 'igst' | 'cgst' | 'sgst') => items.reduce((all, x) => all + x[key], 0);
  const base = sum('amount'); const igst = sum('igst'); const cgst = sum('cgst'); const sgst = sum('sgst');
  const { discount = 0, commission = 0, tds = 0 } = ours ? {} : paper;
  const tourBase = items.filter((x) => x.kind === 'tour').reduce((all, x) => all + x.amount, 0);
  const tcs = ours && paper.tcsRate ? Math.round((tourBase * paper.tcsRate) / 100) : 0;
  const exact = base + igst + cgst + sgst + tcs - discount - commission + tds;
  const total = ours ? Math.round(exact / 100) * 100 : paper.total ?? NaN;
  return { items, base, igst, cgst, sgst, tax: igst + cgst + sgst, discount, commission, tds, tcs, exact, total, round: total - exact };
}
type Counted = ReturnType<typeof count>;

/** A bill may be rounded by one rupee at most. A bigger difference means a line is missing or wrong. */
export const fits = (sums: { total: number; round: number }) => Number.isInteger(sums.total) && Math.abs(sums.round) <= 100;

/** The entry of a bill or an invoice. Key "party" is the customer or the supplier. */
export function entryOf(type: string, sums: Counted): { key: string; amount: number }[] {
  const rows = new Map<string, number>();
  const add = (key: string, amount: number) => { if (amount) rows.set(key, (rows.get(key) ?? 0) + amount); };
  if (isOurs(type)) {
    add('party', sums.total);
    for (const x of sums.items) add(`${x.kind}Sold`, -x.amount);
    for (const key of ['igst', 'cgst', 'sgst', 'tcs'] as const) add(`${key}Out`, -sums[key]);
    add('round', -sums.round);
  } else {
    add('party', -sums.total);
    for (const x of sums.items) {
      add(`${x.kind}Cost`, x.amount + (x.claim ? 0 : x.tax)); // GST we cannot take back is a cost
      if (x.claim) for (const key of ['igst', 'cgst', 'sgst'] as const) add(`${key}In`, x[key]);
    }
    add('discount', -sums.discount);
    add('commission', -sums.commission);
    add('tdsIn', sums.tds);
    add('round', sums.round);
  }
  const way = isBack(type) ? -1 : 1;
  return [...rows].filter(([, amount]) => amount).map(([key, amount]) => ({ key, amount: amount * way }));
}

export interface FileSums { sold: number; cost: number; earned: number; invoices: number; bills: number }
/** The sums of every application or booking in these papers. loose: lines without one. */
export function byFile(papers: { type: string; base: number; commission: number; discount: number; items: (CountedLine & { file: string })[] }[]) {
  const sums = new Map<string, FileSums>();
  let loose = 0;
  for (const x of papers) {
    const ours = isOurs(x.type);
    const sign = isBack(x.type) ? -1 : 1;
    for (const y of x.items) {
      if (!y.file) { loose += 1; continue; }
      const at = sums.get(y.file) ?? { sold: 0, cost: 0, earned: 0, invoices: 0, bills: 0 };
      if (ours) {
        at.sold += sign * y.amount;
        at.invoices += 1;
      } else {
        at.bills += 1;
        at.cost += sign * (y.amount + (y.claim ? 0 : y.tax));
        // The commission is for the whole bill, so each line gets its share.
        at.earned += sign * (x.base ? ((x.commission + x.discount) * y.amount) / x.base : 0);
      }
      sums.set(y.file, at);
    }
  }
  return { sums, loose };
}

/** One price with GST inside: what is left after the fare is our service and its GST. */
export function splitPrice(total: number, fare: number, rate: number, kind: KindId = 'service') {
  const service = Math.round(((total - fare) * 100) / (100 + rate));
  return [
    ...(fare > 0 ? [{ kind: 'fare' as KindId, amount: fare, rate: 0 }] : []),
    ...(service > 0 ? [{ kind, amount: service, rate }] : []),
  ];
}

/** What is ours from a price with GST inside, without the GST. */
export const withoutGst = (total: number, fare: number, rate: number) => {
  const free = Math.max(0, Math.min(total, fare));
  return free + Math.round(((total - free) * 100) / (100 + rate));
};
