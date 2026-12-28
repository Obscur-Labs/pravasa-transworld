import { useCallback, useEffect, useState } from 'react';
import type { EntryType, GroupId, KindId } from '@/config/books';

// Money of the accounts is in paise, whole numbers.

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 });
export const rs = (paise: number) => inr.format((paise || 0) / 100);
/** "Dr" is what we have or get, "Cr" what we owe or earn. */
export const drCr = (paise: number) => `${rs(Math.abs(paise))} ${paise < 0 ? 'Cr' : 'Dr'}`;
export const toPaise = (text: string) => Math.round(Number(text.replace(/[,\s]/g, '') || 0) * 100) || 0;
export const toRupees = (paise: number) => (paise ? String(paise / 100) : '');
/** Keeps what can be part of an amount. */
export const amountText = (text: string) => text.replace(/[^\d.]/g, '').replace(/^(\d*\.\d{0,2}).*$/, '$1');

export const istToday = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
export const showDay = (day: string) => (day ? new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

/** Text a spreadsheet cannot run as a formula. */
const cell = (v: string | number) => (typeof v === 'number' ? String(v) : `"${v.replace(/^(?=[=+\-@\t\r])/, "'").replaceAll('"', '""')}"`);
export function saveCsv(name: string, rows: (string | number)[][]) {
  const url = URL.createObjectURL(new Blob([`\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export const messageOf = (err: unknown) => (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Please try again.';

/** Loads something and keeps the newest answer. `error` is the text of the server. */
export function useLoad<T>(run: () => Promise<{ data: { data: T } }>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: string }>({ data: null, error: '' });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    run().then((r) => { if (live) setState({ data: r.data.data, error: '' }); }, (err) => { if (live) setState({ data: null, error: messageOf(err) }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, turn]);
  return { ...state, reload: useCallback(() => setTurn((n) => n + 1), []) };
}

export interface BooksCompany {
  id: string; name: string; gstin: string; address: string; prefix: string; state: string;
  rates: { service: number; tour: number; tcs: number }; lockedTill: string; main: boolean; team: boolean;
}
export interface BooksLedger { id: string; key: string; name: string; group: GroupId; gstin: string; state: string; opening: number; customer: boolean; balance?: number }
export interface BooksFile { no: string; id: string; kind: '' | 'applications' | 'bookings'; name: string; about: string }
export interface BooksRow { id: string; no: string; type: EntryType; date: string; ref: string; party: string; note: string; total: number; by: string; auto: boolean; paper: boolean; cancelled: string }
export interface BooksOverview {
  company: BooksCompany; companies: { id: string; name: string }[]; cash: number; bank: number; gst: number; sales: number; profit: number;
  toGet: { id: string; name: string; amount: number }[]; toPay: { id: string; name: string; amount: number }[]; recent: BooksRow[]; loose: number;
}
export interface BooksItem { kind: KindId; text: string; amount: number; rate: number; claim: boolean; file: string; igst: number; cgst: number; sgst: number; tax: number }
export interface BooksEntry extends BooksRow {
  company: BooksCompany; gstin: string; refDate: string; state: string; inter: boolean; items: BooksItem[]; base: number; igst: number; cgst: number; sgst: number;
  tcs: number; discount: number; commission: number; tds: number; round: number; at: string; cancelledBy: string; lines: { id: string; name: string; amount: number }[];
}
export interface BooksForm { company: BooksCompany; ledgers: BooksLedger[]; files: BooksFile[] }
export interface BooksDraft { no: string; about: string; customer: string; ledger: string; state: string; price: number; items: { kind: KindId; text: string; amount: number; rate: number }[]; invoices: string[] }
export interface BooksStatement { ledger: BooksLedger; from: string; to: string; start: number; end: number; rows: { id: string; no: string; type: EntryType; date: string; ref: string; note: string; others: string; amount: number; balance: number }[] }
export interface NamedAmount { id: string; name: string; group: string; amount: number }
export interface BooksReports {
  from: string; to: string;
  profit: { sales: NamedAmount[]; costs: NamedAmount[]; income: NamedAmount[]; expenses: NamedAmount[]; gross: number; net: number };
  balance: { assets: NamedAmount[]; owed: NamedAmount[]; profit: number; opening: number; assetsTotal: number; owedTotal: number };
  trial: NamedAmount[];
}
export interface GstRow {
  id: string; no: string; ref: string; date: string; refDate: string; type: EntryType; party: string; gstin: string; state: string; total: number; free: number; base: number;
  igst: number; cgst: number; sgst: number; claim: { igst: number; cgst: number; sgst: number }; rates: { rate: number; base: number }[];
}
export interface FileProfitRow extends BooksFile { sold: number; cost: number; earned: number; invoiced: boolean; profit: number }
export interface BooksCosts {
  bills: { id: string; no: string; type: EntryType; party: string; ref: string; date: string; amount: number }[]; invoices: { id: string; no: string; type: EntryType; date: string; amount: number }[];
  profit: { value: number; cost: number; earned: number; profit: number; invoiced: boolean; bills: number };
}
