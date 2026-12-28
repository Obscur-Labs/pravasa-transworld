import { Response } from 'express';
import { AdminRequest } from '../../middleware/adminAuth.middleware';
import Payment from '../../models/Payment';
import Application from '../../models/Application';
import VisaFile from '../../models/VisaFile';
import ReceiptConfig from '../../models/ReceiptConfig';
import { logActivity } from '../../utils/activityLog';
import { BOOKING_LABELS, BookingKey, SERVICE_SPECS } from '../../config/serviceInquiries';
import Booking from '../../models/Booking';
import { receiptNumberOf } from '../../utils/receiptData';
import ContactLead from '../../models/ContactLead';
import ServiceInquiry from '../../models/ServiceInquiry';
import { openDues } from './money.controller';
import { mainCompany, profitOf, syncMoney } from '../../services/books.service';
import { METHOD_LABELS } from '../../services/payment.service';
import { sendSuccess } from '../../utils/response';

/**
 * Revenue, GST register, B2B agent and processing-time reports over a date range.
 * Money comes from verified payments (by the date they were verified); each payment's
 * service fee and GST come from the price locked on its application.
 */

const DAY = 86400000;

/** ?from=YYYY-MM-DD&to=YYYY-MM-DD in IST; defaults to the current month so far. */
function rangeOf(q: Record<string, unknown>) {
  const ist = (d: string, end = false) => new Date(`${d}T${end ? '23:59:59.999' : '00:00:00'}+05:30`);
  const today = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(q.from)) ? String(q.from) : `${today.slice(0, 8)}01`;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(String(q.to)) ? String(q.to) : today;
  return { from, to, start: ist(from), end: ist(to, true) };
}

type PaidRow = {
  _id: unknown;
  amount: number;
  discountApplied?: number;
  paidAt: Date;
  application: {
    _id: unknown; referenceId: string; adults: number; children: number;
    adultBase: number; adultVfs: number; adultFee: number; childBase: number; childVfs: number; childFee: number; gstAmount: number; paymentAmount: number;
    country?: { name: string; flag: string } | null; visaType?: { name: string } | null;
  } | null;
  booking?: { _id: unknown; referenceId: string; service: BookingKey; paymentAmount: number; taxable: number; gstAmount: number } | null;
  user: { _id: unknown; name: string; email: string; accountType?: string; corporateType?: string; gstNumber?: string } | null;
};

async function paidInRange(start: Date, end: Date): Promise<PaidRow[]> {
  return Payment.find({ status: 'completed', paidAt: { $gte: start, $lte: end } })
    .populate({
      path: 'application',
      select: 'referenceId adults children adultBase adultVfs adultFee childBase childVfs childFee gstAmount paymentAmount country visaType',
      populate: [{ path: 'country', select: 'name flag' }, { path: 'visaType', select: 'name' }],
    })
    .populate('booking', 'referenceId service paymentAmount taxable gstAmount')
    .populate('user', 'name email accountType corporateType gstNumber')
    .sort({ paidAt: 1 })
    .lean() as unknown as Promise<PaidRow[]>;
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * The fee split of one payment: service fee (taxable), GST, and pass-through visa + VFS fees.
 * A part payment carries its share of each, and returned money takes its share back.
 */
function splitOf(p: PaidRow) {
  const b = p.booking;
  if (b) {
    // Staff write the taxable part and the GST of a booking with its price.
    const share = b.paymentAmount > 0 ? p.amount / b.paymentAmount : 1;
    return { taxable: round(b.taxable * share), gst: round(b.gstAmount * share), passThrough: round((b.paymentAmount - b.taxable - b.gstAmount) * share) };
  }
  const a = p.application;
  if (!a) return { taxable: 0, gst: 0, passThrough: p.amount };
  const taxable = a.adults * (a.adultFee || 0) + a.children * (a.childFee || 0);
  const passThrough = a.adults * ((a.adultBase || 0) + (a.adultVfs || 0)) + a.children * ((a.childBase || 0) + (a.childVfs || 0));
  const share = a.paymentAmount > 0 ? (p.amount + (p.discountApplied || 0)) / a.paymentAmount : 1;
  return { taxable: round(taxable * share), gst: round((a.gstAmount || 0) * share), passThrough: round(passThrough * share) };
}

const addTo = (map: Map<string, { label: string; flag?: string; revenue: number; count: number }>, key: string, label: string, amount: number, flag?: string) => {
  const cur = map.get(key) ?? { label, flag, revenue: 0, count: 0 };
  cur.revenue += amount;
  if (amount > 0) cur.count += 1;
  map.set(key, cur);
};

export const getRevenueReport = async (req: AdminRequest, res: Response): Promise<void> => {
  const r = rangeOf(req.query);
  const rows = await paidInRange(r.start, r.end);
  const byCountry = new Map<string, { label: string; flag?: string; revenue: number; count: number }>();
  const byVisa = new Map<string, { label: string; revenue: number; count: number }>();
  const byDay = new Map<string, number>();
  let revenue = 0; let taxable = 0; let gst = 0; let passThrough = 0; let discounts = 0; let returned = 0;

  for (const p of rows) {
    const s = splitOf(p);
    revenue += p.amount;
    returned += Math.max(0, -p.amount);
    taxable += s.taxable;
    gst += s.gst;
    passThrough += s.passThrough;
    discounts += p.discountApplied || 0;
    const c = p.application?.country;
    const travel = p.booking && BOOKING_LABELS[p.booking.service];
    addTo(byCountry, travel || c?.name || 'Unknown', travel || c?.name || 'Unknown', p.amount, c?.flag);
    const v = p.application?.visaType?.name || 'Unknown';
    addTo(byVisa, travel || `${c?.name}|${v}`, travel || `${c?.name || ''} · ${v}`, p.amount);
    const day = new Date(new Date(p.paidAt).getTime() + 5.5 * 3600000).toISOString().slice(0, 10);
    byDay.set(day, (byDay.get(day) || 0) + p.amount);
  }

  const given = [{ $match: { discountAt: { $gte: r.start, $lte: r.end } } }, { $group: { _id: null, t: { $sum: '$discount' } } }];
  for (const [sum] of [await Application.aggregate(given), await Booking.aggregate(given)]) discounts += sum?.t || 0;

  const trend: { date: string; revenue: number }[] = [];
  for (let t = r.start.getTime(); t <= r.end.getTime() && trend.length < 400; t += DAY) {
    const d = new Date(t + 5.5 * 3600000).toISOString().slice(0, 10);
    trend.push({ date: d, revenue: byDay.get(d) || 0 });
  }
  const sorted = <T extends { revenue: number }>(m: Map<string, T>) => [...m.values()].sort((a, b) => b.revenue - a.revenue);

  sendSuccess(res, {
    from: r.from, to: r.to,
    kpis: { revenue, returned, payments: rows.filter((p) => p.amount > 0).length, taxable, gst, passThrough, discounts },
    byCountry: sorted(byCountry),
    byVisa: sorted(byVisa).slice(0, 15),
    trend,
  });
};

// GSTIN's first two digits are the state code. Same state as ours: CGST + SGST; else IGST.
async function gstRows(start: Date, end: Date) {
  const config = await ReceiptConfig.findOne().lean();
  const ourState = (config?.stateCode || '24').padStart(2, '0');
  const rows = await paidInRange(start, end);

  // The same numbers as printed on the receipts.
  const seqOf = new Map<string, number>();
  const earlier = await Payment.aggregate([
    { $match: { status: { $in: ['completed', 'cancelled'] }, $or: [{ application: { $in: rows.map((r) => r.application?._id).filter(Boolean) } }, { booking: { $in: rows.map((r) => r.booking?._id).filter(Boolean) } }] } },
    { $sort: { paidAt: 1, _id: 1 } },
    { $group: { _id: { $ifNull: ['$booking', '$application'] }, ids: { $push: '$_id' } } },
  ]);
  for (const e of earlier) (e.ids as unknown[]).forEach((id, i) => seqOf.set(String(id), i + 1));

  return rows.map((p) => {
    const a = p.booking || p.application;
    const s = splitOf(p);
    const gstin = (p.user?.accountType === 'corporate' && p.user.gstNumber) ? p.user.gstNumber.toUpperCase() : '';
    const placeOfSupply = gstin ? gstin.slice(0, 2) : ourState;
    const intra = placeOfSupply === ourState;
    const half = Math.round((s.gst / 2) * 100) / 100;
    const paidAt = new Date(p.paidAt);
    return {
      invoice: receiptNumberOf(a, paidAt, seqOf.get(String(p._id)) || 1),
      date: paidAt.toISOString(),
      application: a?.referenceId || '',
      billedTo: p.user?.name || '',
      gstin,
      placeOfSupply,
      taxable: s.taxable,
      cgst: intra ? half : 0,
      sgst: intra ? round(s.gst - half) : 0,
      igst: intra ? 0 : s.gst,
      exempt: s.passThrough,
      total: p.amount,
    };
  });
}

export const getGstRegister = async (req: AdminRequest, res: Response): Promise<void> => {
  const r = rangeOf(req.query);
  const rows = await gstRows(r.start, r.end);
  const sum = (k: 'taxable' | 'cgst' | 'sgst' | 'igst' | 'total') => round(rows.reduce((t, x) => t + x[k], 0));
  sendSuccess(res, {
    from: r.from, to: r.to, rows,
    totals: { taxable: sum('taxable'), cgst: sum('cgst'), sgst: sum('sgst'), igst: sum('igst'), total: sum('total'), b2b: rows.filter((x) => x.gstin).length },
  });
};

const csvCell = (v: unknown) => {
  if (typeof v === 'number') return String(v);
  const s = String(v ?? '');
  // A leading =, +, - or @ would run as a formula in Excel.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** The GST register as CSV, columns in the order GSTR-1 asks for them. */
export const downloadGstRegisterCsv = async (req: AdminRequest, res: Response): Promise<void> => {
  const r = rangeOf(req.query);
  const rows = await gstRows(r.start, r.end);
  const istDate = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3600000).toISOString().slice(0, 10);
  const header = ['Invoice No', 'Invoice Date (IST)', 'Application', 'Billed To', 'GSTIN', 'Place of Supply', 'Taxable Value', 'CGST 9%', 'SGST 9%', 'IGST 18%', 'Visa/VFS fees (no GST)', 'Invoice Total'];
  const lines = [header, ...rows.map((x) => [x.invoice, istDate(x.date), x.application, x.billedTo, x.gstin, x.placeOfSupply, x.taxable, x.cgst, x.sgst, x.igst, x.exempt, x.total])]
    .map((cols) => cols.map(csvCell).join(','));
  logActivity(req, 'create', 'Report Export', `GST register ${r.from} to ${r.to} (${rows.length} invoices)`);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="gst-register-${r.from}-to-${r.to}.csv"`);
  res.end(`﻿${lines.join('\r\n')}`);
};

/** Revenue and applications per B2B agent. */
export const getAgentReport = async (req: AdminRequest, res: Response): Promise<void> => {
  const r = rangeOf(req.query);
  const rows = (await paidInRange(r.start, r.end)).filter((p) => p.user?.corporateType === 'b2b_agent' && p.user.accountType === 'corporate');
  const byAgent = new Map<string, { agent: string; email: string; revenue: number; payments: number; serviceFees: number }>();
  for (const p of rows) {
    const key = String(p.user!._id);
    const cur = byAgent.get(key) ?? { agent: p.user!.name, email: p.user!.email, revenue: 0, payments: 0, serviceFees: 0 };
    cur.revenue += p.amount;
    if (p.amount > 0) cur.payments += 1;
    cur.serviceFees += splitOf(p).taxable;
    byAgent.set(key, cur);
  }
  sendSuccess(res, { from: r.from, to: r.to, agents: [...byAgent.values()].sort((a, b) => b.revenue - a.revenue) });
};

interface Tally { label: string; count: number; amount: number }
const tally = (map: Map<string, Tally>, label: string, amount = 0) => {
  const at = map.get(label) ?? { label, count: 0, amount: 0 };
  at.count += 1;
  at.amount += amount;
  map.set(label, at);
};
const biggest = (map: Map<string, Tally>) => [...map.values()].sort((a, b) => b.amount - a.amount || b.count - a.count);

/** What the team did: work opened and delivered, who did it, how money came, and where people came from. */
export const getWorkReport = async (req: AdminRequest, res: Response): Promise<void> => {
  const r = rangeOf(req.query);
  const at = { $gte: r.start, $lte: r.end };
  const [apps, bookings, visas, sent, leads, requests, payments, dues, company] = await Promise.all([
    Application.find({ createdAt: at }).populate('visaType', 'visaCategory name').limit(5000),
    Booking.find({ createdAt: at }).limit(5000),
    VisaFile.find({ createdAt: at }).select('application').lean(),
    Booking.find({ deliveredAt: at }).select('assignedTo paymentAmount discount').populate('assignedTo', 'name').lean(),
    ContactLead.find({ createdAt: at }).select('status').lean(),
    ServiceInquiry.find({ createdAt: at }).select('status service').lean(),
    Payment.find({ status: 'completed', method: { $ne: 'credit' }, paidAt: at }).select('amount method').lean(),
    openDues(),
    // Supplier prices are for admins.
    req.admin!.isSuperAdmin ? mainCompany() : null,
  ]);
  const delivered = await Application.find({ _id: { $in: visas.map((v) => v.application) } }).select('assignedTo paymentAmount discount').populate('assignedTo', 'name').lean();

  const byService = new Map<string, Tally>();
  for (const a of apps) tally(byService, (a.visaType as unknown as { visaCategory?: string })?.visaCategory || 'Visa', a.paymentAmount - (a.discount || 0));
  for (const b of bookings) tally(byService, BOOKING_LABELS[b.service], b.paymentAmount - (b.discount || 0));
  const byStaff = new Map<string, Tally>();
  for (const x of [...delivered, ...sent]) tally(byStaff, (x.assignedTo as unknown as { name?: string })?.name || 'Nobody', x.paymentAmount - (x.discount || 0));
  const byMethod = new Map<string, Tally>();
  for (const p of payments) tally(byMethod, METHOD_LABELS[p.method] || p.method, p.amount);
  const bySource = new Map<string, Tally>();
  for (const _ of leads) tally(bySource, 'Contact form');
  for (const q of requests) tally(bySource, SERVICE_SPECS[q.service]?.label || q.service);
  const inquiries = [...leads, ...requests];

  let profit = null;
  if (company) {
    await syncMoney(company);
    const files = [...apps, ...bookings.filter((b) => !b.closed && b.paymentAmount > 0)];
    const rows = await profitOf(company, files, true);
    const add = (key: 'value' | 'cost' | 'earned' | 'profit') => rows.reduce((all, x) => all + x[key], 0) / 100;
    profit = { files: rows.length, without: files.length - rows.length, value: add('value'), cost: add('cost') - add('earned'), profit: add('profit') };
  }

  sendSuccess(res, {
    from: r.from, to: r.to,
    taken: round(payments.reduce((s, p) => s + Math.max(0, p.amount), 0)), returned: round(payments.reduce((s, p) => s - Math.min(0, p.amount), 0)),
    due: round(dues.reduce((s, d) => s + d.due, 0)),
    opened: apps.length + bookings.length, delivered: delivered.length + sent.length,
    inquiries: inquiries.length, won: inquiries.filter((x) => x.status === 'converted').length, profit,
    byService: biggest(byService), byStaff: biggest(byStaff), byMethod: biggest(byMethod), bySource: biggest(bySource),
  });
};

/** How long work takes: payment verification, and submission to visa delivered, per country. */
export const getSlaReport = async (req: AdminRequest, res: Response): Promise<void> => {
  const r = rangeOf(req.query);
  const verified = await Payment.find({ status: 'completed', verifiedAt: { $gte: r.start, $lte: r.end }, submittedAt: { $ne: null } })
    .select('submittedAt verifiedAt').lean();
  const hours = verified.map((p) => (new Date(p.verifiedAt!).getTime() - new Date(p.submittedAt!).getTime()) / 3600000).filter((h) => h >= 0);

  const delivered = await VisaFile.find({ createdAt: { $gte: r.start, $lte: r.end } }).select('application createdAt').lean();
  const apps = await Application.find({ _id: { $in: delivered.map((d) => d.application) } }).select('createdAt country').populate('country', 'name').lean();
  const appOf = new Map(apps.map((a) => [String(a._id), a]));
  const byCountry = new Map<string, number[]>();
  for (const d of delivered) {
    const a = appOf.get(String(d.application));
    if (!a) continue;
    const days = (new Date((d as unknown as { createdAt: Date }).createdAt).getTime() - new Date(a.createdAt).getTime()) / DAY;
    const name = (a.country as unknown as { name?: string })?.name || 'Unknown';
    byCountry.set(name, [...(byCountry.get(name) || []), days]);
  }
  const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);

  // Still open and older than a week, by where they are stuck.
  const stuck = await Application.aggregate([
    { $match: { status: { $nin: ['visa_delivered', 'visa_rejected'] }, createdAt: { $lt: new Date(Date.now() - 7 * DAY) } } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  sendSuccess(res, {
    from: r.from, to: r.to,
    paymentVerificationHours: avg(hours),
    paymentsVerified: hours.length,
    deliveryDays: avg([...byCountry.values()].flat()),
    delivered: delivered.length,
    byCountry: [...byCountry.entries()].map(([country, xs]) => ({ country, avgDays: avg(xs), delivered: xs.length })).sort((a, b) => b.delivered - a.delivered),
    stuck: stuck.map((s) => ({ status: s._id as string, count: s.count as number })),
  });
};
