import ReceiptConfig, { IReceiptConfig } from '../models/ReceiptConfig';
import Payment from '../models/Payment';
import type { ReceiptData, CompanyInfo } from '../services/pdf.service';

const DEFAULT_COMPANY: CompanyInfo = {
  companyName: 'Airvac Service LLP',
  addressLine1: '',
  addressLine2: '',
  phone: '',
  fax: '',
  email: '',
  gstin: '',
  pan: '',
  stateName: '',
  stateCode: '',
  sacCode: '998555',
  logoUrl: '',
};

export async function getCompanyInfo(): Promise<CompanyInfo> {
  const config = await ReceiptConfig.findOne().lean<IReceiptConfig>();
  if (!config) return DEFAULT_COMPANY;
  const { companyName, addressLine1, addressLine2, phone, fax, email, gstin, pan, stateName, stateCode, sacCode, logoUrl, brandPrimary } = config;
  return { companyName, addressLine1, addressLine2, phone, fax, email, gstin, pan, stateName, stateCode, sacCode, logoUrl, brandPrimary };
}

// Best-effort passport lookup, the field name is admin-configurable per visa type
// (FormField.fieldName), so there's no guaranteed single key across every visa type.
function findPassportNumber(formResponses: unknown): string {
  try {
    const map = formResponses as Map<string, string> | undefined;
    if (!map || typeof map.get !== 'function') return '';
    return map.get('passportNumber') || map.get('passport') || '';
  } catch {
    return '';
  }
}

/** COUNTRY-APPNO-YY-SEQ. Cancelled entries keep their place, so a number never changes. */
export const receiptNumberOf = (app: { country?: any; referenceId?: string } | null, paidAt: Date, seq: number) =>
  `${(app?.country?.flag || 'XX').toUpperCase()}-${(app?.referenceId || '').split('-').pop() || '0000'}-${String(new Date(paidAt).getFullYear()).slice(-2)}-${String(seq).padStart(3, '0')}`;

export async function buildReceiptData(payment: any): Promise<ReceiptData> {
  const app = payment.application;
  const all = await Payment.find({ application: app._id, status: { $in: ['completed', 'cancelled'] } }).sort({ paidAt: 1, _id: 1 }).lean();
  const place = all.findIndex((p) => String(p._id) === String(payment._id));
  const receiptNumber = receiptNumberOf(app, payment.paidAt || new Date(), Math.max(0, place) + 1);

  // The account as it stood right after this payment.
  const upTo = all.slice(0, place + 1).filter((p) => p.status === 'completed');
  const sum = (rows: typeof all, sign: 1 | -1) => rows.reduce((t, p) => t + Math.max(0, sign * p.amount), 0);
  const promo = upTo.reduce((t, p) => t + (p.discountApplied || 0), 0);
  const total = (app.paymentAmount || 0) - (app.discount || 0) - promo;
  const before = upTo.slice(0, -1);

  const user = payment.user;
  const company = await getCompanyInfo();
  const accountType: 'individual' | 'corporate' = user.accountType === 'corporate' ? 'corporate' : 'individual';

  return {
    payment,
    appRef: app.referenceId,
    userName: user.name,
    visaType: app.visaType?.name || 'N/A',
    visaCategory: app.visaType?.visaCategory || '',
    country: app.country?.name || 'N/A',
    receiptNumber,
    adults: app.adults || 1,
    children: app.children || 0,
    adultBase: app.adultBase || 0,
    adultVfs: app.adultVfs || 0,
    adultFee: app.adultFee || 0,
    childBase: app.childBase || 0,
    childVfs: app.childVfs || 0,
    childFee: app.childFee || 0,
    gstAmount: app.gstAmount || 0,
    staffDiscount: app.discount || 0,
    promoDiscount: promo,
    paidBefore: sum(before, 1),
    returnedBefore: sum(before, -1),
    left: Math.max(0, Math.round((total - sum(upTo, 1)) * 100) / 100),
    accountType,
    clientGstin: accountType === 'corporate' ? (user.gstNumber || '') : '',
    passportNumber: findPassportNumber(app.formResponses),
    visaNumber: app.processingReferenceNumber || '',
    company,
  };
}
