import { Types } from 'mongoose';
import AgentLedger from '../models/AgentLedger';
import Application, { IApplication } from '../models/Application';
import Booking, { IBooking } from '../models/Booking';
import { BooksCompany, BooksCounter, BooksEntry, BooksLedger, IBooksCompany, IBooksEntry, IBooksLedger } from '../models/Books';
import Payment from '../models/Payment';
import ReceiptConfig from '../models/ReceiptConfig';
import User from '../models/User';
import type { IAdmin } from '../models/Admin';
import {
  EntryType, KindId, LEDGERS, PAPERS, RATES, byFile, goodGstin, splitPrice, withoutGst, yearOf,
} from '../config/books';
import { BOOKING_LABELS } from '../config/serviceInquiries';
import { istDay } from '../utils/ist';
import { METHOD_LABELS, Payable, isBooking, moneyOf } from './payment.service';

/** A mistake the person can correct. The controller answers with its text. */
export class BooksError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
export const duplicate = (error: unknown) => (error as { code?: number })?.code === 11000;
const ALREADY = 'This is already saved. Look for it in the day book.';
const SERIES: Record<EntryType, string> = { invoice: '', credit: 'CN', bill: 'B', billback: 'BC', receipt: 'R', payment: 'P', transfer: 'T', journal: 'J' };
type Id = Types.ObjectId;

// ── Companies ──────────────────────────────────────────────────────────────────

const seedLedgers = (company: Id) => BooksLedger.bulkWrite(LEDGERS.map(([key, name, group]) => ({
  updateOne: { filter: { company, key }, update: { $setOnInsert: { name, nameKey: name.toLowerCase(), group, gstin: '', state: '', opening: 0 } }, upsert: true },
})), { ordered: false }).catch((error) => { if (!duplicate(error)) throw error; });

export async function addCompany(data: Partial<IBooksCompany>): Promise<IBooksCompany> {
  const company = await BooksCompany.create({ ...data, state: data.gstin?.slice(0, 2) || data.state || '24' });
  await seedLedgers(company._id);
  return company;
}

/** The first company, from what is already printed on the receipts. */
async function firstCompany(): Promise<IBooksCompany> {
  const config = await ReceiptConfig.findOne().lean();
  const gstin = (config?.gstin || '').trim().toUpperCase();
  try {
    return await addCompany({
      name: config?.companyName || 'Airvac Service LLP', prefix: 'AV', main: true,
      gstin: goodGstin(gstin) ? gstin : '', state: config?.stateCode ? config.stateCode.padStart(2, '0') : '24',
      address: [config?.addressLine1, config?.addressLine2].filter(Boolean).join(', ').slice(0, 300),
    });
  } catch (error) {
    const made = duplicate(error) && await BooksCompany.findOne({ main: true });
    if (!made) throw error;
    return made;
  }
}

/** Admins work in every company, the accounts role only where an admin opened it. */
export const openTo = (admin: IAdmin) => (admin.isSuperAdmin ? {} : { team: true });

/** The company this person works in, with every payment of the portal already in it. */
export async function companyOf(admin: IAdmin): Promise<IBooksCompany> {
  const company = (admin.booksCompany && await BooksCompany.findOne({ _id: admin.booksCompany, ...openTo(admin) }))
    || await BooksCompany.findOne(openTo(admin)).sort({ main: -1, _id: 1 })
    || (admin.isSuperAdmin ? await firstCompany() : null);
  if (!company) throw new BooksError('The admin has not opened the accounts for you yet.', 403);
  if (company.main) await syncMoney(company);
  return company;
}

// ── Ledgers ────────────────────────────────────────────────────────────────────

/** The ids of the ledgers every company starts with, by key. */
export async function keyIds(company: Id): Promise<Map<string, Id>> {
  const read = async () => new Map((await BooksLedger.find({ company, key: { $exists: true } }).select('key').lean()).map((x) => [x.key!, x._id as Id]));
  const ids = await read();
  if (LEDGERS.every(([key]) => ids.has(key))) return ids;
  await seedLedgers(company);
  return read();
}

/** The ledger of a customer account. It is made the first time it is needed. */
export async function customerLedger(company: Id, user: unknown): Promise<IBooksLedger> {
  const find = () => BooksLedger.findOne({ company, user });
  const old = await find();
  if (old) return old;
  const person = await User.findById(user).select('name email gstNumber').lean();
  const base = (person?.name || person?.email || 'Customer').trim().slice(0, 80) || 'Customer';
  const number = (person?.gstNumber || '').trim().toUpperCase();
  const gstin = goodGstin(number) ? number : '';
  for (const name of [base, `${base} (${person?.email || String(user).slice(-6)})`, `${base} ${String(user)}`]) {
    try {
      return await BooksLedger.create({ company, user, name, nameKey: name.toLowerCase(), group: 'clients', gstin, state: gstin.slice(0, 2), opening: 0 });
    } catch (error) {
      if (!duplicate(error)) throw error;
      const made = await find(); // another request may have made it
      if (made) return made;
    }
  }
  throw new BooksError('Please try again.', 409);
}

/** The sum of the lines of every ledger, in entries that match. */
export async function balances(company: Id, match: Record<string, unknown> = {}): Promise<Map<string, number>> {
  const rows = await BooksEntry.aggregate([
    { $match: { company, cancelled: null, ...match } }, { $unwind: '$lines' },
    { $group: { _id: '$lines.ledger', sum: { $sum: '$lines.amount' } } },
  ]);
  return new Map(rows.map((x) => [String(x._id), x.sum as number]));
}

/** Every ledger with its balance at the end of a time, and how much it moved in it. */
export async function sheet(company: Id, from: string, to: string) {
  const [rows, all, before] = await Promise.all([
    BooksLedger.find({ company }).sort({ nameKey: 1 }).lean(), balances(company, { date: { $lte: to } }), balances(company, { date: { $lt: from } }),
  ]);
  return rows.map((x) => {
    const id = String(x._id);
    const sum = all.get(id) ?? 0;
    return { id, key: x.key ?? '', name: x.name, group: x.group, opening: x.opening, end: x.opening + sum, moved: sum - (before.get(id) ?? 0) };
  });
}

// ── Entries ────────────────────────────────────────────────────────────────────

const showDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export function notLocked(company: IBooksCompany, date: string) {
  if (company.lockedTill && date <= company.lockedTill) throw new BooksError(`The accounts are locked until ${showDay(company.lockedTill)}.`, 409);
}

async function nextNumber(company: IBooksCompany, type: EntryType, date: string) {
  const year = yearOf(date);
  const row = await BooksCounter.findOneAndUpdate({ _id: `${company._id}-${type}-${year}` }, { $inc: { value: 1 } }, { upsert: true, new: true });
  return [company.prefix, `${SERIES[type]}${year}`, String(row!.value).padStart(4, '0')].join('/');
}

export type NewEntry = Pick<IBooksEntry, 'type' | 'date' | 'total' | 'lines' | 'by'> & Partial<IBooksEntry>;
/** Saves an entry under the next number of its kind. The same form, bill or payment is never saved twice. */
export async function saveEntry(company: IBooksCompany, row: NewEntry): Promise<IBooksEntry> {
  // Looked up first, so a double click does not use up a number.
  const same = (['form', 'once', 'source'] as const).filter((key) => row[key]).map((key) => ({ [key]: row[key] }));
  if (same.length && await BooksEntry.exists({ company: company._id, $or: same })) throw new BooksError(ALREADY, 409);
  try {
    return await BooksEntry.create({ ...row, company: company._id, no: await nextNumber(company, row.type, row.date) });
  } catch (error) {
    if (duplicate(error)) throw new BooksError(ALREADY, 409);
    throw error;
  }
}

/** Entries that come by themselves: a second try is not a problem. */
const saveOnce = (company: IBooksCompany, row: NewEntry) => saveEntry(company, row).catch((error) => {
  if (!(error instanceof BooksError && error.status === 409)) throw error;
});

// ── Money that comes from the portal by itself ─────────────────────────────────

const paise = (rupees: number) => Math.round(rupees * 100);
const lookup = [{ path: 'application', select: 'referenceId' }, { path: 'booking', select: 'referenceId' }];
type Paid = { application?: { referenceId?: string }; booking?: { referenceId?: string } };

async function sync(company: IBooksCompany): Promise<void> {
  const today = istDay();
  /** A closed month stays closed, so late money is written today. */
  const dayFor = (at: Date) => {
    const day = istDay(new Date(at));
    const open = !(company.lockedTill && day <= company.lockedTill) && day <= today;
    return open ? { date: day, late: '' } : { date: today, late: `paid on ${showDay(day)}` };
  };

  // Agent credit is an invoice on their account, not money.
  const payments = await Payment.find({ status: 'completed', method: { $ne: 'credit' }, booked: { $ne: true } }).populate(lookup).sort({ paidAt: 1 }).limit(2000).lean();
  const agentRows = await AgentLedger.find({ kind: { $in: ['payment', 'payout', 'commission'] }, booked: { $ne: true } }).sort({ date: 1 }).limit(2000).lean();
  const keys = payments.length || agentRows.length ? await keyIds(company._id) : new Map<string, Id>();

  for (const x of payments) {
    const amount = paise(x.amount);
    if (amount) {
      const party = await customerLedger(company._id, x.user);
      const { date, late } = dayFor(x.paidAt || x.createdAt);
      const about = x as unknown as Paid;
      await saveOnce(company, {
        type: amount > 0 ? 'receipt' : 'payment', date, total: Math.abs(amount), source: `payment:${x._id}`,
        ref: (about.booking || about.application)?.referenceId || '', note: [METHOD_LABELS[x.method] || x.method, x.transactionId, late].filter(Boolean).join(', '),
        party: { ledger: party._id, name: party.name, gstin: party.gstin }, by: x.verifiedByName || 'Portal',
        lines: [{ ledger: keys.get(x.method === 'cash' ? 'cash' : 'bank')!, amount }, { ledger: party._id, amount: -amount }],
      });
    }
    await Payment.updateOne({ _id: x._id }, { $set: { booked: true } });
  }

  for (const x of agentRows) {
    const amount = paise(x.credit - x.debit);
    if (amount) {
      const party = await customerLedger(company._id, x.agent);
      const { date, late } = dayFor(x.date);
      const other = x.kind === 'commission' ? 'agentCommission' : / - Cash\b/.test(x.description) ? 'cash' : 'bank';
      await saveOnce(company, {
        type: x.kind === 'commission' ? 'journal' : amount > 0 ? 'receipt' : 'payment', date, total: Math.abs(amount), source: `agent:${x._id}`,
        ref: x.reference, note: [x.description, late].filter(Boolean).join(', '), party: { ledger: party._id, name: party.name, gstin: party.gstin }, by: x.by || 'Portal',
        lines: [{ ledger: keys.get(other)!, amount }, { ledger: party._id, amount: -amount }],
      });
    }
    await AgentLedger.updateOne({ _id: x._id }, { $set: { booked: true } });
  }

  for (const x of await Payment.find({ status: 'cancelled', booked: true, unbooked: { $ne: true } }).lean()) {
    const old = await BooksEntry.findOne({ company: company._id, source: `payment:${x._id}` }).lean();
    const cancelled = { at: x.failedAt || new Date(), by: x.cancelledByName || 'Portal', reason: x.failureReason || 'Cancelled in Payments' };
    if (old && company.lockedTill && old.date <= company.lockedTill) {
      // The month of the payment is closed, so it is taken back today.
      await saveOnce(company, {
        type: 'journal', date: today, total: old.total, ref: old.ref, party: old.party, note: `${old.no} was cancelled: ${cancelled.reason}`, by: cancelled.by,
        source: `undo:${x._id}`, lines: old.lines.map((y) => ({ ledger: y.ledger, amount: -y.amount })),
      });
    } else if (old) await BooksEntry.updateOne({ _id: old._id }, { $set: { cancelled } });
    await Payment.updateOne({ _id: x._id }, { $set: { unbooked: true } });
  }
}

let running: Promise<void> | null = null;
/** Brings payments of customers and agents into the accounts, each one once. One run at a time. */
export const syncMoney = (company: IBooksCompany): Promise<void> => {
  running ??= sync(company).finally(() => { running = null; });
  return running;
};

// ── Applications and bookings ──────────────────────────────────────────────────

const named = [{ path: 'country', select: 'name' }, { path: 'visaType', select: 'name' }];
const aboutOf = (x: Payable) => (isBooking(x)
  ? [BOOKING_LABELS[x.service], x.title].filter(Boolean).join(', ')
  : [(x.visaType as unknown as { name?: string })?.name, (x.country as unknown as { name?: string })?.name].filter(Boolean).join(', '));

export async function findFile(no: string): Promise<Payable> {
  const row = await Application.findOne({ referenceId: no }).populate(named) || await Booking.findOne({ referenceId: no });
  if (!row) throw new BooksError(`There is no application or booking ${no}.`, 404);
  return row;
}

/** Every number that is asked for must exist. */
export async function checkFiles(numbers: string[]): Promise<void> {
  const wanted = [...new Set(numbers.filter(Boolean))];
  if (!wanted.length) return;
  const known = new Set([...await Application.distinct('referenceId', { referenceId: { $in: wanted } }), ...await Booking.distinct('referenceId', { referenceId: { $in: wanted } })]);
  const lost = wanted.find((x) => !known.has(x));
  if (lost) throw new BooksError(`There is no application or booking ${lost}.`);
}

/** Names for a list of application and booking numbers. */
export async function describeFiles(filter: Record<string, unknown>, limit = 5000) {
  const [apps, bookings] = await Promise.all([
    Application.find(filter).select('referenceId user visaType country createdAt').populate(named).populate('user', 'name').sort({ createdAt: -1 }).limit(limit),
    Booking.find(filter).select('referenceId user service title createdAt').populate('user', 'name').sort({ createdAt: -1 }).limit(limit),
  ]);
  return [...apps, ...bookings].sort((a, b) => +b.createdAt - +a.createdAt).map((x) => ({
    no: x.referenceId, id: String(x._id), kind: isBooking(x) ? 'bookings' : 'applications', name: (x.user as unknown as { name?: string })?.name || '', about: aboutOf(x),
  }));
}

/** How the price of an application or a booking splits: what goes to the embassy or the airline, and what is ours. */
function splitOf(x: Payable, company: IBooksCompany): { fare: number | null; kind: KindId; rate: number } {
  if (!isBooking(x)) {
    const a = x as IApplication;
    const fare = a.adults * ((a.adultBase || 0) + (a.adultVfs || 0)) + a.children * ((a.childBase || 0) + (a.childVfs || 0));
    return { fare: fare || a.adultFee ? paise(fare) : null, kind: 'service', rate: company.rates.service };
  }
  const b = x as IBooking;
  const kind: KindId = b.service === 'flight' ? 'service' : b.service;
  const usual = b.service === 'tour' ? company.rates.tour : company.rates.service;
  if (!b.taxable) return { fare: b.service === 'tour' ? 0 : null, kind, rate: usual };
  const rate = Math.round((b.gstAmount / b.taxable) * 100);
  return { fare: paise(b.paymentAmount - b.taxable - b.gstAmount), kind, rate: RATES.includes(rate) ? rate : usual };
}

const sumsFor = async (company: Id, files: string[]) => {
  const papers = await BooksEntry.find({ company, cancelled: null, type: { $in: PAPERS }, 'items.file': { $in: files } }).lean();
  return { papers, ...byFile(papers) };
};

/** What an invoice for this application or booking could look like. The person checks it before saving. */
export async function invoiceDraft(company: IBooksCompany, no: string) {
  const file = await findFile(no);
  const [party, money, { papers }] = await Promise.all([customerLedger(company._id, file.user), moneyOf(file), sumsFor(company._id, [no])]);
  const price = paise(money.total);
  const billed = papers.filter((x) => x.type === 'bill' || x.type === 'billback')
    .reduce((all, x) => all + (x.type === 'bill' ? 1 : -1) * x.items.filter((y) => y.file === no && y.kind === 'fare').reduce((sum, y) => sum + y.amount, 0), 0);
  const { fare, kind, rate } = splitOf(file, company);
  const free = Math.max(0, Math.min(price, fare ?? billed));
  const about = aboutOf(file);
  return {
    no, about, customer: party.name, ledger: String(party._id), state: party.state, price,
    items: splitPrice(price, free, rate, kind).map((x) => ({ ...x, text: (x.kind === 'fare' || x.kind === 'service' ? `${x.kind === 'fare' ? 'Fare and visa fee' : 'Service charge'}, ${about}` : about).slice(0, 200) })),
    invoices: papers.filter((x) => x.type === 'invoice').map((x) => x.no),
  };
}

export interface FileProfit { no: string; value: number; cost: number; earned: number; profit: number; invoiced: boolean; bills: number }
/** Profit of some applications and bookings, without GST. One without a bill has no known cost yet. */
export async function profitOf(company: IBooksCompany, files: Payable[], billedOnly = false): Promise<FileProfit[]> {
  const { sums } = await sumsFor(company._id, files.map((x) => x.referenceId));
  return Promise.all(files.filter((x) => !billedOnly || sums.get(x.referenceId)?.bills).map(async (file) => {
    const at = sums.get(file.referenceId) ?? { sold: 0, cost: 0, earned: 0, invoices: 0, bills: 0 };
    const { fare, rate } = splitOf(file, company);
    const value = at.invoices ? at.sold : withoutGst(paise((await moneyOf(file)).total), fare ?? 0, rate);
    const earned = Math.round(at.earned);
    return { no: file.referenceId, value, cost: at.cost, earned, profit: value - at.cost + earned, invoiced: at.invoices > 0, bills: at.bills };
  }));
}

export const mainCompany = () => BooksCompany.findOne({ main: true });
