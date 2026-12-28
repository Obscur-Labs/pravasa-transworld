import { Response } from 'express';
import { isValidObjectId, Types } from 'mongoose';
import { AdminRequest } from '../../middleware/adminAuth.middleware';
import Admin from '../../models/Admin';
import { BooksCompany, BooksEntry, BooksLedger, IBooksCompany, IBooksEntry, IBooksLedger } from '../../models/Books';
import {
  EntryType, GROUPS, GroupId, KINDS, PAPERS, RATES, STATES, TYPES, byFile, count, entryOf, fits, goodGstin, groupOf, isOurs, isProfit, sideOf, yearStart,
} from '../../config/books';
import {
  BooksError, NewEntry, addCompany, balances, checkFiles, companyOf, customerLedger, describeFiles, duplicate, findFile, invoiceDraft, keyIds, mainCompany, notLocked, openTo, profitOf, saveEntry, sheet,
} from '../../services/books.service';
import { deleteFromCloudinary, deliveryUrl, uploadToCloudinary } from '../../services/cloudinary.service';
import { logActivity } from '../../utils/activityLog';
import { istDay } from '../../utils/ist';
import { sendSuccess } from '../../utils/response';

// Supplier prices and the profit are in here, so it is for admins. In Setup an admin can open
// a company for the accounts role ("team").

type Body = Record<string, any>;
type Handler = (req: AdminRequest, res: Response, company: IBooksCompany) => Promise<unknown>;

/** Loads the company first, and answers mistakes with their own text. */
const inBooks = (run: Handler, adminOnly = false) => async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    if (adminOnly && !req.admin!.isSuperAdmin) throw new BooksError('Only an admin can do this', 403);
    await run(req, res, await companyOf(req.admin!));
  } catch (error) {
    if (!(error instanceof BooksError)) throw error;
    res.status(error.status).json({ success: false, message: error.message });
  }
};
const bad = (message: string, status = 400) => new BooksError(message, status);

// ── Reading what was sent ──────────────────────────────────────────────────────

const MAX = 1e12; // a thousand crore rupees, in paise
function text(value: unknown, label: string, max: number, needed = false) {
  const clean = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (needed && !clean) throw bad(`${label}: this is empty.`);
  if (clean.length > max) throw bad(`${label}: use up to ${max} characters.`);
  return clean;
}
function whole(value: unknown, label: string, min = -MAX, max = MAX) {
  const n = Number(value ?? 0);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw bad(`${label}: this number is not correct.`);
  return n;
}
function oneOf<T extends string>(value: unknown, list: readonly T[], label: string): T {
  if (!list.includes(value as T)) throw bad(`${label}: choose from the list.`);
  return value as T;
}
const rate = (value: unknown) => { if (!RATES.includes(Number(value))) throw bad('GST rate: choose from the list.'); return Number(value); };
function day(value: unknown, label: string): string {
  const clean = String(value ?? '');
  if (!clean) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean) || Number.isNaN(Date.parse(clean)) || new Date(clean).toISOString().slice(0, 10) !== clean) throw bad(`${label}: this date is not correct.`);
  return clean;
}
function gstin(value: unknown) {
  const clean = String(value ?? '').toUpperCase().replace(/\s/g, '');
  if (clean && !goodGstin(clean)) throw bad('This GSTIN is not correct. Please check every letter and number.');
  return clean;
}
function dateIn(company: IBooksCompany, value: unknown) {
  const date = day(value, 'Date');
  if (!date) throw bad('Choose the date.');
  if (date > istDay()) throw bad('The date is in the future.');
  if (date < '2017-07-01') throw bad('The date is too old.');
  notLocked(company, date);
  return date;
}
function span(query: Body) {
  const to = day(query.to, 'Date') || istDay();
  const from = day(query.from, 'Date') || yearStart(to);
  if (from > to) throw bad('The first day is after the last day.');
  return { from, to };
}
const inMonth = (month: unknown) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month))) throw bad('Choose a month.');
  return { $gte: `${month}-01`, $lte: `${month}-31` };
};

// ── Companies ──────────────────────────────────────────────────────────────────

const showCompany = (x: IBooksCompany) => ({
  id: String(x._id), name: x.name, gstin: x.gstin, address: x.address, prefix: x.prefix, state: x.state,
  rates: { service: x.rates.service, tour: x.rates.tour, tcs: x.rates.tcs }, lockedTill: x.lockedTill, main: x.main, team: x.team,
});

function readCompany(x: Body) {
  const prefix = text(x.prefix, 'Letters before the number', 3).toUpperCase();
  // GST allows 16 signs in an invoice number.
  if (!/^[A-Z]{1,3}$/.test(prefix)) throw bad('Use 1 to 3 letters before the invoice number.');
  return { name: text(x.name, 'Company name', 100, true), gstin: gstin(x.gstin), address: text(x.address, 'Address', 300), prefix };
}

export const createCompany = inBooks(async (req, res) => {
  const row = await addCompany(readCompany(req.body || {}));
  await Admin.updateOne({ _id: req.admin!._id }, { $set: { booksCompany: row._id } });
  logActivity(req, 'create', 'Accounts', `Company ${row.name}`);
  sendSuccess(res, showCompany(row), 'Company added', 201);
}, true);

export const pickCompany = inBooks(async (req, res) => {
  const row = isValidObjectId(req.body?.id) && await BooksCompany.findOne({ _id: req.body.id, ...openTo(req.admin!) });
  if (!row) throw bad('Company not found', 404);
  await Admin.updateOne({ _id: req.admin!._id }, { $set: { booksCompany: row._id } });
  sendSuccess(res, showCompany(row));
});

export const updateCompany = inBooks(async (req, res, company) => {
  const x: Body = req.body || {};
  const set = readCompany(x);
  company.set({
    ...set, ...(set.gstin ? { state: set.gstin.slice(0, 2) } : {}),
    rates: { service: rate(x.rates?.service), tour: rate(x.rates?.tour), tcs: whole(x.rates?.tcs, 'TCS', 0, 30) },
    lockedTill: day(x.lockedTill, 'Locked until'), team: x.team === true,
  });
  await company.save();
  logActivity(req, 'update', 'Accounts', `Setup of ${company.name}${company.lockedTill ? `, locked until ${company.lockedTill}` : ''}`);
  sendSuccess(res, showCompany(company), 'Saved');
}, true);

// ── Ledgers ────────────────────────────────────────────────────────────────────

const showLedger = (x: IBooksLedger, balance?: number) => ({
  id: String(x._id), key: x.key ?? '', name: x.name, group: x.group, gstin: x.gstin, state: x.state, opening: x.opening, customer: !!x.user, ...(balance === undefined ? {} : { balance }),
});

function readLedger(x: Body) {
  const group = oneOf(x.group, GROUPS.map((g) => g.id), 'Group') as GroupId;
  const number = gstin(x.gstin);
  const opening = whole(x.opening, 'Opening balance');
  if (opening && isProfit(group)) throw bad('Sales, income and costs start at zero.');
  const name = text(x.name, 'Name', 100, true);
  return { name, nameKey: name.toLowerCase(), group, gstin: number, state: number.slice(0, 2) || (x.state ? oneOf(x.state, Object.keys(STATES), 'State') : ''), opening };
}
const sameName = (error: unknown): never => { throw duplicate(error) ? bad('There is already a ledger with this name.', 409) : error; };

export const getLedgers = inBooks(async (_req, res, company) => {
  const [rows, sums] = await Promise.all([BooksLedger.find({ company: company._id }).sort({ nameKey: 1 }), balances(company._id)]);
  sendSuccess(res, rows.map((x) => showLedger(x, x.opening + (sums.get(String(x._id)) ?? 0))));
});

export const createLedger = inBooks(async (req, res, company) => {
  const input = readLedger(req.body || {});
  // Opening balances belong to the first day, so they close with the first lock.
  if (input.opening) notLocked(company, '');
  const row = await BooksLedger.create({ ...input, company: company._id }).catch(sameName);
  logActivity(req, 'create', 'Accounts', `Ledger ${row.name}`);
  sendSuccess(res, showLedger(row), 'Ledger added', 201);
});

const findLedger = async (company: IBooksCompany, id: unknown, label = 'Ledger', groups?: string[]) => {
  const row = isValidObjectId(id) ? await BooksLedger.findOne({ _id: id, company: company._id }) : null;
  if (!row) throw bad(`${label}: choose from the list.`);
  if (groups && !groups.includes(row.group)) throw bad(`${label}: this ledger does not fit here.`);
  return row;
};

export const updateLedger = inBooks(async (req, res, company) => {
  const row = await findLedger(company, req.params.id);
  const set = readLedger(req.body || {});
  if (row.key && set.group !== row.group) throw bad('The group of this ledger cannot be changed.');
  // A customer keeps its place, or its payments would land somewhere else.
  if (row.user && set.group !== 'clients') throw bad('This is a customer. The group stays "Customers".');
  if (isProfit(set.group) !== isProfit(row.group) && await BooksEntry.exists({ company: company._id, 'lines.ledger': row._id })) throw bad('This ledger has entries, so it cannot move between the profit and the balance sheet.');
  if (set.opening !== row.opening) notLocked(company, '');
  row.set(set);
  await row.save().catch(sameName);
  logActivity(req, 'update', 'Accounts', `Ledger ${row.name}`);
  sendSuccess(res, showLedger(row), 'Ledger saved');
});

const namesOf = async (rows: { lines: { ledger: Types.ObjectId }[] }[]) => {
  const ids = [...new Set(rows.flatMap((x) => x.lines.map((y) => String(y.ledger))))];
  return new Map((await BooksLedger.find({ _id: { $in: ids } }).select('name').lean()).map((x) => [String(x._id), x.name]));
};

export const getLedger = inBooks(async (req, res, company) => {
  const row = await findLedger(company, req.params.id);
  const { from, to } = span(req.query);
  const id = String(row._id);
  const [before, rows] = await Promise.all([
    balances(company._id, { date: { $lt: from }, 'lines.ledger': row._id }),
    BooksEntry.find({ company: company._id, cancelled: null, 'lines.ledger': row._id, date: { $gte: from, $lte: to } }).sort({ date: 1, _id: 1 }).limit(5000).lean(),
  ]);
  const names = await namesOf(rows);
  const start = row.opening + (before.get(id) ?? 0);
  let balance = start;
  const list = rows.map((x) => {
    const amount = x.lines.reduce((all, y) => all + (String(y.ledger) === id ? y.amount : 0), 0);
    balance += amount;
    const others = [...new Set(x.lines.filter((y) => String(y.ledger) !== id).map((y) => names.get(String(y.ledger))))];
    return { id: String(x._id), no: x.no, type: x.type, date: x.date, ref: x.ref, note: x.note, others: others.slice(0, 3).join(', '), amount, balance };
  });
  sendSuccess(res, { ledger: showLedger(row), from, to, start, rows: list, end: balance });
});

// ── Entries ────────────────────────────────────────────────────────────────────

async function readItems(rows: unknown, ours: boolean) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 100) throw bad('Write at least one line.');
  const items = rows.map((x: Body) => {
    const kind = oneOf(x?.kind, KINDS.map((k) => k.id), 'Kind of line');
    const percent = rate(x.rate);
    if (kind === 'fare' && percent) throw bad('A fare or a visa fee has no GST of its own. Write the service charge on another line.');
    return {
      kind, text: text(x.text, 'Text of the line', 200, true), amount: whole(x.amount, 'Amount', 1), rate: percent, claim: !ours && x.claim === true,
      file: text(x.file, 'Application or booking', 30).toUpperCase(),
    };
  });
  await checkFiles(items.map((x) => x.file));
  return items;
}

/** A supplier bill, an invoice, or a credit note of one of them. */
async function readPaper(req: AdminRequest, company: IBooksCompany, type: EntryType): Promise<NewEntry> {
  const x: Body = req.body;
  const ours = isOurs(type);
  const date = dateIn(company, x.date);
  const items = await readItems(x.items, ours);
  const party = ours && x.file
    ? await customerLedger(company._id, (await findFile(text(x.file, 'Application or booking', 30).toUpperCase())).user)
    : await findLedger(company, x.party, ours ? 'Customer' : 'Supplier', [ours ? 'clients' : 'suppliers']);

  const taxed = items.some((y) => y.rate);
  if (taxed && ours && !company.gstin) throw bad('Write your own GSTIN in Setup first. Without it an invoice cannot have GST.');
  if (taxed && !ours && !party.gstin) throw bad('This supplier has no GSTIN, so the bill cannot have GST. Add the GSTIN to the supplier first.');
  const state = (ours && x.state ? oneOf(x.state, Object.keys(STATES), 'State') : party.state) || company.state;
  const part = (key: string, label: string) => (ours ? 0 : whole(x[key], label, 0));
  const sums = count({
    type, items, discount: part('discount', 'Discount'), commission: part('commission', 'Commission'), tds: part('tds', 'TDS'),
    total: ours ? 0 : whole(x.total, 'Total on the bill', 1), tcsRate: ours && x.tcs === true ? company.rates.tcs : 0,
  }, state !== company.state);
  if (!ours && !fits(sums)) throw bad('The lines do not add up to the total on the bill.');
  if (sums.total <= 0) throw bad('The total must be more than zero.');
  if (ours && x.seen !== sums.total) throw bad('The total has changed. Please check it again.', 409);

  const ref = text(x.ref, ours ? 'Number' : 'Number on the bill', 40, !ours);
  const refDate = day(x.refDate, 'Date on the bill') || date;
  if (refDate > date) throw bad('The date on the bill is after the date of the entry.');
  const keys = await keyIds(company._id);
  const { exact: _exact, ...totals } = sums;
  return {
    ...totals, type, date, ref, refDate, state, inter: state !== company.state, note: text(x.note, 'Note', 300), by: req.admin!.name,
    party: { ledger: party._id, name: party.name, gstin: party.gstin },
    lines: entryOf(type, sums).map(({ key, amount }) => ({ ledger: key === 'party' ? party._id : keys.get(key)!, amount })),
    ...(ours ? {} : { once: `${type}|${party._id}|${ref.toUpperCase().replace(/[^A-Z0-9]/g, '')}` }),
  };
}

/** Money in, money out, a transfer, or a journal. */
async function readMoney(req: AdminRequest, company: IBooksCompany, type: EntryType): Promise<NewEntry> {
  const x: Body = req.body;
  const common = { type, date: dateIn(company, x.date), ref: text(x.ref, 'Reference', 60), by: req.admin!.name };
  if (type === 'journal') {
    if (!Array.isArray(x.lines) || x.lines.length < 2 || x.lines.length > 40) throw bad('A journal needs at least two lines.');
    const lines = [];
    for (const y of x.lines as Body[]) {
      const amount = whole(y?.amount, 'Amount');
      if (!amount) throw bad('Every line needs an amount.');
      lines.push({ ledger: (await findLedger(company, y.ledger))._id, amount });
    }
    if (lines.reduce((all, y) => all + y.amount, 0)) throw bad('Debit and credit must be the same.');
    return { ...common, note: text(x.note, 'What it is for', 300, true), total: lines.reduce((all, y) => all + Math.max(0, y.amount), 0), lines };
  }
  const move = type === 'transfer';
  const amount = whole(x.amount, 'Amount', 1);
  const money = await findLedger(company, x.money, 'Bank or cash', ['bank', 'cash']);
  const other = await findLedger(company, x.other, move ? 'To' : 'Who or what for', move ? ['bank', 'cash'] : undefined);
  if (other._id.equals(money._id)) throw bad('Choose two different ledgers.');
  if (!move && ['bank', 'cash'].includes(other.group)) throw bad('For bank and cash use a transfer.');
  // Or the same money would be in the accounts twice.
  if (other.user && company.main && !move) throw bad('This is a customer of the portal. Save the money in Payments, or on the B2B Agents page; it comes here by itself.', 409);
  const tds = move ? 0 : whole(x.tds, 'TDS', 0);
  const way = type === 'receipt' ? 1 : -1;
  const lines = [{ ledger: money._id, amount: amount * way }, { ledger: other._id, amount: -(amount + tds) * way }];
  if (tds) lines.push({ ledger: (await keyIds(company._id)).get(way > 0 ? 'tdsIn' : 'tdsOut')!, amount: tds * way });
  return { ...common, note: text(x.note, 'Note', 300), total: amount, tds, party: { ledger: other._id, name: other.name, gstin: other.gstin }, lines };
}

export const createEntry = inBooks(async (req, res, company) => {
  const type = oneOf(req.body?.type, Object.keys(TYPES) as EntryType[], 'Kind of entry');
  const form = text(req.body.form, 'Form', 40, true);
  const input = await (PAPERS.includes(type) ? readPaper : readMoney)(req, company, type);
  const row = await saveEntry(company, { ...input, form });
  logActivity(req, 'create', 'Accounts', `${TYPES[type]} ${row.no}, ₹${(row.total / 100).toLocaleString('en-IN')}`);
  sendSuccess(res, { id: String(row._id), no: row.no }, `Saved as ${row.no}`, 201);
});

type Lean = Omit<IBooksEntry, keyof Document> & { _id: Types.ObjectId };
const brief = (x: Lean) => ({
  id: String(x._id), no: x.no, type: x.type, date: x.date, ref: x.ref, party: x.party?.name ?? '', note: x.note, total: x.total, by: x.by,
  auto: !!x.source, paper: !!x.paper, cancelled: x.cancelled?.reason ?? '',
});

export const getEntries = inBooks(async (req, res, company) => {
  const rows = await BooksEntry.find({ company: company._id, date: inMonth(req.query.month) }).sort({ date: -1, _id: -1 }).limit(3000).lean<Lean[]>();
  sendSuccess(res, rows.map(brief));
});

const findEntry = async (req: AdminRequest, company: IBooksCompany) => {
  const row = isValidObjectId(req.params.id) && await BooksEntry.findOne({ _id: req.params.id, company: company._id });
  if (!row) throw bad('Entry not found', 404);
  return row;
};

export const getEntry = inBooks(async (req, res, company) => {
  const x = (await findEntry(req, company)).toObject() as unknown as Lean;
  const names = await namesOf([x]);
  sendSuccess(res, {
    ...brief(x), company: showCompany(company), gstin: x.party?.gstin ?? '', refDate: x.refDate, state: x.state, inter: x.inter, items: x.items,
    base: x.base, igst: x.igst, cgst: x.cgst, sgst: x.sgst, tcs: x.tcs, discount: x.discount, commission: x.commission, tds: x.tds, round: x.round, at: x.createdAt, cancelledBy: x.cancelled?.by ?? '',
    lines: x.lines.map((y) => ({ id: String(y.ledger), name: names.get(String(y.ledger)) ?? '', amount: y.amount })),
  });
});

export const cancelEntry = inBooks(async (req, res, company) => {
  const reason = text(req.body?.reason, 'Reason', 200, true);
  const row = await findEntry(req, company);
  if (row.source) throw bad('This came from the portal by itself. Correct it in Payments or on the B2B Agents page.', 409);
  notLocked(company, row.date);
  const done = await BooksEntry.updateOne({ _id: row._id, cancelled: null }, { $set: { cancelled: { at: new Date(), by: req.admin!.name, reason } }, $unset: { once: 1 } });
  if (!done.modifiedCount) throw bad('This entry is already cancelled.', 409);
  logActivity(req, 'update', 'Accounts', `Cancelled ${row.no}: ${reason}`);
  sendSuccess(res, null, 'Entry cancelled');
}, true);

/** The paper of an entry: the supplier's bill as PDF or photo. It is added once. */
export const addPaper = inBooks(async (req, res, company) => {
  if (!req.file) throw bad('Choose a file.');
  const row = await findEntry(req, company);
  if (row.paper) throw bad('This entry has its paper already.', 409);
  const stored = await uploadToCloudinary(req.file.buffer, `accounts/${company._id}/${row.date.slice(0, 7)}`, 'auto', { private: true });
  const name = Buffer.from(req.file.originalname, 'latin1').toString('utf8').replace(/[\\/\r\n]/g, ' ').slice(-120) || 'bill';
  const done = await BooksEntry.updateOne({ _id: row._id, paper: null }, { $set: { paper: { url: stored.url, publicId: stored.publicId, name } } });
  if (!done.modifiedCount) {
    deleteFromCloudinary(stored.publicId, stored.url).catch((err) => console.error('Paper delete failed', err));
    throw bad('This entry has its paper already.', 409);
  }
  sendSuccess(res, null, 'Paper added');
});

export const getPaper = inBooks(async (req, res, company) => {
  const { paper } = await findEntry(req, company);
  if (!paper) throw bad('File not found', 404);
  sendSuccess(res, { url: deliveryUrl(paper.url, paper.publicId) });
});

// ── For the forms ──────────────────────────────────────────────────────────────

export const getForm = inBooks(async (_req, res, company) => {
  const [ledgers, files] = await Promise.all([BooksLedger.find({ company: company._id }).sort({ nameKey: 1 }), describeFiles({}, 1000)]);
  sendSuccess(res, { company: showCompany(company), ledgers: ledgers.map((x) => showLedger(x)), files });
});

export const getDraft = inBooks(async (req, res, company) => {
  sendSuccess(res, await invoiceDraft(company, String(req.params.no).toUpperCase()));
});

// ── Figures ────────────────────────────────────────────────────────────────────

export const getOverview = inBooks(async (req, res, company) => {
  const now = istDay();
  const [rows, companies, recent, loose] = await Promise.all([
    sheet(company._id, `${now.slice(0, 7)}-01`, now),
    BooksCompany.find(openTo(req.admin!)).sort({ main: -1, _id: 1 }).select('name').lean(),
    BooksEntry.find({ company: company._id }).sort({ createdAt: -1, _id: -1 }).limit(8).lean<Lean[]>(),
    BooksEntry.countDocuments({ company: company._id, cancelled: null, type: 'bill', 'items.file': '' }),
  ]);
  const end = (want: (x: (typeof rows)[number]) => boolean) => rows.filter(want).reduce((all, x) => all + x.end, 0);
  const moved = (...groups: string[]) => rows.filter((x) => groups.includes(x.group)).reduce((all, x) => all + x.moved, 0);
  const owing = (group: string, way: 1 | -1) => rows.filter((x) => x.group === group && x.end * way > 0)
    .map((x) => ({ id: x.id, name: x.name, amount: x.end * way })).sort((a, b) => b.amount - a.amount);
  sendSuccess(res, {
    company: showCompany(company), companies: companies.map((x) => ({ id: String(x._id), name: x.name })),
    cash: end((x) => x.group === 'cash'), bank: end((x) => x.group === 'bank'), gst: -end((x) => /^(igst|cgst|sgst)(In|Out)$/.test(x.key)),
    sales: -moved('sales'), profit: -moved('sales', 'costs', 'income', 'expenses'),
    toGet: owing('clients', 1), toPay: owing('suppliers', -1), recent: recent.map(brief), loose,
  });
});

/** Profit and loss, balance sheet and trial balance. */
export const getStatements = inBooks(async (req, res, company) => {
  const { from, to } = span(req.query);
  const rows = await sheet(company._id, from, to);
  type Row = (typeof rows)[number];
  const pick = (want: (x: Row) => boolean, value: (x: Row) => number) => rows.filter((x) => want(x) && value(x)).map((x) => ({ id: x.id, name: x.name, group: x.group, amount: value(x) }));
  const add = (list: { amount: number }[]) => list.reduce((all, x) => all + x.amount, 0);
  const of = (group: string) => pick((x) => x.group === group, (x) => (sideOf(group) === 'in' ? -x.moved : x.moved));
  const [sales, costs, income, expenses] = ['sales', 'costs', 'income', 'expenses'].map(of);
  const gross = add(sales) - add(costs);
  // A customer who paid ahead is money we owe, and a supplier we paid ahead owes us, so these go by their sign.
  const bySign = ['clients', 'suppliers', 'taxes', 'credits', 'bank', 'cash'];
  const isAsset = (x: Row) => (bySign.includes(x.group) ? x.end > 0 : sideOf(x.group) === 'asset');
  const assets = pick((x) => !isProfit(x.group) && isAsset(x), (x) => x.end);
  const owed = pick((x) => !isProfit(x.group) && !isAsset(x), (x) => -x.end);
  const profit = -rows.filter((x) => isProfit(x.group)).reduce((all, x) => all + x.end, 0);
  const opening = rows.reduce((all, x) => all + x.opening, 0);
  sendSuccess(res, {
    from, to,
    profit: { sales, costs, income, expenses, gross, net: gross + add(income) - add(expenses) },
    balance: { assets, owed, profit, opening, assetsTotal: add(assets), owedTotal: add(owed) + profit + opening },
    trial: rows.filter((x) => x.end).map((x) => ({ id: x.id, name: x.name, group: groupOf(x.group)?.name ?? '', amount: x.end })),
  });
});

/** The invoices and bills of a month, for the GST returns. */
export const getGst = inBooks(async (req, res, company) => {
  const rows = await BooksEntry.find({ company: company._id, cancelled: null, type: { $in: PAPERS }, date: inMonth(req.query.month) }).sort({ date: 1, _id: 1 }).lean<Lean[]>();
  const list = (types: string[]) => rows.filter((x) => types.includes(x.type)).map((x) => {
    const sign = ['credit', 'billback'].includes(x.type) ? -1 : 1;
    const taxed = x.items.filter((y) => y.rate);
    const add = (items: typeof x.items, key: 'amount' | 'igst' | 'cgst' | 'sgst') => sign * items.reduce((all, y) => all + y[key], 0);
    const mine = taxed.filter((y) => y.claim);
    const rates = [...new Set(taxed.map((y) => y.rate))].sort((a, b) => a - b).map((percent) => ({ rate: percent, base: add(taxed.filter((y) => y.rate === percent), 'amount') }));
    return {
      id: String(x._id), no: x.no, ref: x.ref, date: x.date, refDate: x.refDate, type: x.type, party: x.party?.name ?? '', gstin: x.party?.gstin ?? '', state: x.state,
      total: sign * x.total, free: add(x.items.filter((y) => !y.rate), 'amount'), base: add(taxed, 'amount'), igst: add(taxed, 'igst'), cgst: add(taxed, 'cgst'), sgst: add(taxed, 'sgst'),
      claim: { igst: add(mine, 'igst'), cgst: add(mine, 'cgst'), sgst: add(mine, 'sgst') }, rates,
    };
  });
  sendSuccess(res, { company: showCompany(company), out: list(['invoice', 'credit']), in: list(['bill', 'billback']) });
});

/** Profit of every application and booking: what the customer pays us without GST, less what suppliers take. */
export const getFiles = inBooks(async (req, res, company) => {
  const { from, to } = span(req.query);
  const { sums, loose } = byFile(await BooksEntry.find({ company: company._id, cancelled: null, type: { $in: PAPERS }, date: { $gte: from, $lte: to } }).lean());
  const known = new Map((await describeFiles({ referenceId: { $in: [...sums.keys()] } })).map((x) => [x.no, x]));
  sendSuccess(res, {
    from, to, loose,
    rows: [...sums].map(([no, x]) => {
      const earned = Math.round(x.earned);
      const file = known.get(no);
      return { no, id: file?.id ?? '', kind: file?.kind ?? '', name: file?.name ?? '', about: file?.about ?? '', sold: x.sold, cost: x.cost, earned, invoiced: x.invoices > 0, profit: x.sold - x.cost + earned };
    }).sort((a, b) => (a.no < b.no ? 1 : -1)),
  });
});

/** What one application or booking costs us, for the box on its page. Always from the main company. */
export const getCosts = inBooks(async (req, res, current) => {
  const company = (await mainCompany()) ?? current;
  const file = await findFile(String(req.params.no).toUpperCase());
  const [[profit], papers] = await Promise.all([
    profitOf(company, [file]),
    BooksEntry.find({ company: company._id, cancelled: null, type: { $in: PAPERS }, 'items.file': file.referenceId }).sort({ date: 1 }).lean<Lean[]>(),
  ]);
  const rows = papers.map((x) => ({
    id: String(x._id), no: x.no, type: x.type, party: x.party?.name ?? '', ref: x.ref, date: x.date,
    amount: (x.type === 'billback' || x.type === 'credit' ? -1 : 1) * x.items.filter((y) => y.file === file.referenceId).reduce((all, y) => all + y.amount + (isOurs(x.type) || y.claim ? 0 : y.tax), 0),
  }));
  sendSuccess(res, { bills: rows.filter((x) => !isOurs(x.type)), invoices: rows.filter((x) => isOurs(x.type)), profit });
}, true);
