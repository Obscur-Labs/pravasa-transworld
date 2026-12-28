'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ChevronRight, ChevronLeft, Loader2, Check, Upload, X, FileText, Search,
  Vault, Globe, Tag, Minus, Plus, AlertTriangle, Mail, Phone,
} from 'lucide-react';
import ApplySheet, { GoButton } from '@/components/apply/ApplySheet';
import type { TravellerTab } from '@/components/apply/ApplySheet';
import VisaCard from '@/components/apply/VisaCard';
import VisaOverviewModal from '@/components/apply/VisaOverviewModal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CardGridSkeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/use-toast';
import {
  getActiveCountries, getPublicVisaTypes, createApplication, uploadDocument,
  addDocumentFromVault, getVaultDocuments,
  validatePromoCode,
  getDraft, createDraft, updateDraft, deleteDraft,
} from '@/lib/api';
import StartOverDialog from '@/components/apply/StartOverDialog';
import ParentApplicationPicker, { parentLinkValid } from '@/components/apply/ParentApplicationPicker';
import type { ParentLinkValue } from '@/components/apply/ParentApplicationPicker';
import PassportScanCard, { PASSPORT_FRONT_FIELDS, PASSPORT_BACK_FIELDS } from '@/components/passport/PassportScanCard';
import { countryPhoto } from '@/lib/countryPhoto';
import { formatCurrency } from '@/lib/utils';
import {
  CONTACT_EMAIL_KEY, CONTACT_MOBILE_KEY, BIRTH_REQ, EMAIL_RE, GST_RATE, MAX_TRAVELLERS, MOBILE_RE, NOC_REQ, PARENT_APP_KEY, RELATIONS,
  addWorkingDays, allowedStayDays, appliesToTraveler, buildTravelers, docsForTraveler, fieldsForTraveler, fmtDate, fmtDisplay, formatBytes,
  getVaultType, isPassportPair, mobileDigits, parentsKey, partName, processingWorkingDays, questionsForTraveler, stayLength, uploadRules, withDefaultPassport,
} from '@/lib/applyForm';
import type { ParentLink, ParentRelation, Traveler } from '@/lib/applyForm';
import { checkVisaPhoto } from '@/lib/photoCheck';
import { getAgentAccount } from '@/lib/api';
import { compressImage } from '@/lib/compressImage';
import { isSchengen, passportPrefill, passportValidityProblem } from '@/lib/passportPrefill';
import { useAuthStore } from '@/store/auth.store';
import { shownSubFields } from '@/types';
import type { Country, VisaType, FormField, DocumentRequirement, VaultDocument, SubField } from '@/types';

type Step = 1 | 2 | 3;
type DocSource =
  | { type: 'vault'; vaultDocId: string; label: string; url: string }
  | { type: 'file'; file: File }
  | { type: 'files'; files: File[] };
/** One question of step 3. Travellers come one after the other, each with their own few screens. */
type Screen = { id: string; part: 'who' | 'when' | 'parent' | 'family' | 'passport' | 'details' | 'papers' | 'contact' | 'review'; tr?: Traveler; done: boolean };

const DRAFT_KEY = 'visa_app_draft';

function Counter({ value, onChange, min, max = 99 }: { value: number; onChange: (v: number) => void; min: number; max?: number }) {
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="One less"
        className="w-11 h-11 rounded-full bg-slate-50 flex items-center justify-center text-slate-900 hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
        <Minus className="w-4 h-4" />
      </button>
      <span className="w-6 text-center text-xl font-bold text-slate-900 tabular-nums">{value}</span>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="One more"
        className="w-11 h-11 rounded-full bg-slate-50 flex items-center justify-center text-slate-900 hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
        <Plus className="w-4 h-4" />
      </button>
    </div>
  );
}

export default function ApplyPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const isCorporate = user?.accountType === 'corporate';

  // Per-traveler pricing components: visa fee (base) + VFS fee + service fee. 18% GST is
  // charged on the service fee only. Mirrors backend utils/pricing.ts exactly.
  // Visa and VFS fees are pass-through charges, identical for every account type.
  // Only the service fee has a corporate override.
  const rateParts = (v: VisaType) => {
    const corpAdultFee = isCorporate && v.corporateAdultServiceFee != null;
    const corpChildFee = isCorporate && v.corporateChildServiceFee != null;
    return {
      adultBase: v.adultPrice || v.price,
      adultVfs: v.adultVfsFee || 0,
      adultFee: (corpAdultFee ? v.corporateAdultServiceFee : v.adultServiceFee) || 0,
      childBase: v.childPrice || 0,
      childVfs: v.childVfsFee || 0,
      childFee: (corpChildFee ? v.corporateChildServiceFee : v.childServiceFee) || 0,
      corp: corpAdultFee || corpChildFee,
    };
  };
  // Pre-GST per-traveler rates (used in the checkout line items alongside an explicit GST line).
  const adultNetRate = (v: VisaType) => { const r = rateParts(v); return r.adultBase + r.adultVfs + r.adultFee; };
  const childNetRate = (v: VisaType) => { const r = rateParts(v); return r.childBase + r.childVfs + r.childFee; };
  // GST-inclusive per-traveler display rates (cards, overview modal, summary PDF).
  // GST is added on the service fee only, not on the visa/VFS portion.
  const adultRate = (v: VisaType) => { const r = rateParts(v); return adultNetRate(v) + Math.round(r.adultFee * GST_RATE); };
  const childRate = (v: VisaType) => { const r = rateParts(v); return childNetRate(v) + Math.round(r.childFee * GST_RATE); };

  const [step, setStep] = useState<Step>(1);
  const [countries, setCountries] = useState<Country[]>([]);
  const [countriesLoading, setCountriesLoading] = useState(true);
  const [visaTypes, setVisaTypes] = useState<VisaType[]>([]);
  const [selectedCountry, setSelectedCountry] = useState<Country | null>(null);
  const [selectedVisa, setSelectedVisa] = useState<VisaType | null>(null);
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [docSources, setDocSources] = useState<Record<string, DocSource>>({});
  // Non-blocking warnings from the in-browser photo check, keyed like docSources.
  const [photoWarnings, setPhotoWarnings] = useState<Record<string, string[]>>({});
  const [vaultDocs, setVaultDocs] = useState<VaultDocument[]>([]);
  const [countrySearch, setCountrySearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState('');
  // B2B agents with room on their credit line can bill the order to it instead of paying now.
  const [agentCredit, setAgentCredit] = useState<{ available: number; paused: boolean } | null>(null);
  const [payOnCredit, setPayOnCredit] = useState(false);
  useEffect(() => {
    getAgentAccount().then((r) => { if (r.data.data.isAgent) setAgentCredit({ available: r.data.data.available, paused: r.data.data.paused }); }).catch(() => {});
  }, []);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number; fraction: number } | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  // Server-side draft this progress was resumed from (or last saved to), see StartOverDialog.
  const [draftId, setDraftId] = useState<string | null>(null);
  const [showStartOver, setShowStartOver] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [travelStartDate, setTravelStartDate] = useState('');
  const [travelEndDate, setTravelEndDate] = useState('');
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  // Which question of step 3 is open. Empty after a restore: the first unfinished one opens.
  const [screenId, setScreenId] = useState('');

  const [showVisaOverview, setShowVisaOverview] = useState(false);

  // A passport photo is being read: the details must arrive before the customer says they are right.
  const [reading, setReading] = useState(false);
  const [passportValues, setPassportValues] = useState<Record<string, Record<string, string>>>({});

  const [promoInput, setPromoInput] = useState('');
  const [promoResult, setPromoResult] = useState<{ code: string; discount: number; finalAmount: number; discountType: string; discountValue: number } | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState('');

  // Consent checkboxes configured per visa type, shown at the bottom of Review & Pay.
  // Keyed by index into selectedVisa.terms; reset whenever a different visa is picked.
  const [termsAccepted, setTermsAccepted] = useState<Record<number, boolean>>({});
  const visaTerms = useMemo(() => selectedVisa?.terms || [], [selectedVisa]);
  useEffect(() => {
    setTermsAccepted(Object.fromEntries(visaTerms.map((t, i) => [i, !!t.defaultChecked])));
  }, [selectedVisa?._id, visaTerms]);
  // A promo is worked out on the order total, so it is checked again when the total changes.
  useEffect(() => { setPromoResult(null); }, [selectedVisa?._id, adults, children]);
  const allRequiredTermsAccepted = visaTerms.every((t, i) => !t.required || termsAccepted[i]);

  const travelers = useMemo(() => buildTravelers(adults, children), [adults, children]);
  // Must match backend computePaymentAmount exactly: GST is 18% of the order's total
  // service fee (visa + VFS untaxed), rounded once at the order level.
  const orderSubtotal = (v: VisaType) => adults * adultNetRate(v) + children * childNetRate(v);
  const orderServiceFee = (v: VisaType) => { const r = rateParts(v); return adults * r.adultFee + children * r.childFee; };
  const orderGst = (v: VisaType) => Math.round(orderServiceFee(v) * GST_RATE);
  const orderTotal = (v: VisaType) => orderSubtotal(v) + orderGst(v);

  useEffect(() => {
    getActiveCountries()
      .then((r) => setCountries(r.data.data))
      .finally(() => setCountriesLoading(false));
    const vaultPromise: Promise<VaultDocument[]> = getVaultDocuments()
      .then((r) => { const docs = r.data.data || []; setVaultDocs(docs); return docs; })
      .catch(() => []);

    // Resuming from My Applications: the saved draft replaces whatever was in progress here.
    const params = new URLSearchParams(window.location.search);
    const savedDraftId = params.get('draft');
    // Arriving from a country page: start that country (and visa, when given) fresh.
    const linkCountry = params.get('country');
    if (linkCountry && !savedDraftId) {
      window.history.replaceState(null, '', '/apply');
      startFromLink(linkCountry, params.get('visa'), {
        date: params.get('date'), adults: Number(params.get('adults')), children: Number(params.get('children')),
      }).finally(() => setDraftRestored(true));
      return;
    }
    if (savedDraftId) {
      window.history.replaceState(null, '', '/apply');
      resumeSavedDraft(savedDraftId, vaultPromise).finally(() => setDraftRestored(true));
      return;
    }

    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) {
      try {
        const d = JSON.parse(raw);
        if (d.selectedCountry) setSelectedCountry(d.selectedCountry);
        if (d.formData) setFormData(d.formData);
        if (d.passportValues) setPassportValues(d.passportValues);
        if (d.step) setStep(Math.min(d.step, 3) as Step);
        if (d.travelStartDate) setTravelStartDate(d.travelStartDate);
        if (d.travelEndDate) setTravelEndDate(d.travelEndDate);
        if (d.adults) setAdults(d.adults);
        if (typeof d.children === 'number') setChildren(d.children);
        if (d.draftId) setDraftId(d.draftId);

        // Visa type data (pricing, labels, sub-type, active status) is admin-controlled
        // and can change after a draft was saved, never restore it from the cached
        // snapshot, always re-fetch fresh and re-match the previously selected visa by id.
        if (d.selectedCountry?._id) {
          getPublicVisaTypes(d.selectedCountry._id).then((r) => {
            const fresh: VisaType[] = r.data.data;
            setVisaTypes(fresh);
            if (d.selectedVisa?._id) {
              setSelectedVisa(fresh.find((v) => v._id === d.selectedVisa._id) ?? null);
            }
          }).catch(() => {});
        }
      } catch {
        localStorage.removeItem(DRAFT_KEY);
      }
    }
    setDraftRestored(true);
  }, []);

  useEffect(() => {
    if (!draftRestored || !selectedCountry) return;
    // visaTypes is intentionally excluded, it's always re-fetched fresh on restore (see above),
    // never trusted from this cache, since pricing/labels are admin-controlled and can change.
    const draft = { step, selectedCountry, selectedVisa, formData, passportValues, travelStartDate, travelEndDate, adults, children, draftId };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [draftRestored, step, selectedCountry, selectedVisa, formData, passportValues, travelStartDate, travelEndDate, adults, children, draftId]);

  const resumeSavedDraft = async (id: string, vaultPromise: Promise<VaultDocument[]>) => {
    setLoading(true);
    try {
      const [r, vault] = await Promise.all([getDraft(id), vaultPromise]);
      const d = r.data.data;
      const fresh: VisaType[] = (await getPublicVisaTypes(d.country._id)).data.data;
      const visa = fresh.find((v) => v._id === d.visaType) ?? null;
      setSelectedCountry(d.country);
      setVisaTypes(fresh);
      setSelectedVisa(visa);
      setFormData(d.formData || {});
      setPassportValues(d.passportValues || {});
      setTravelStartDate(d.travelStartDate || '');
      setTravelEndDate(d.travelEndDate || '');
      setAdults(d.adults ?? 1);
      setChildren(d.children || 0);
      setScreenId('');
      // Vault picks are kept by id; any document since removed from the vault is dropped.
      const picks: { key: string; vaultDocId: string }[] = d.vaultPicks || [];
      setDocSources(Object.fromEntries(picks.flatMap((p) => {
        const doc = vault.find((v) => v._id === p.vaultDocId);
        return doc ? [[p.key, { type: 'vault' as const, vaultDocId: doc._id, label: doc.label, url: doc.url }]] : [];
      })));
      // A visa that's since been withdrawn sends the user back to choosing one.
      setStep(Math.min(visa ? d.step : 2, 3) as Step);
      setDraftId(id);
    } catch {
      toast({ title: 'Could not open this draft', description: 'It may have been deleted. Starting a new application.', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  // Quick-apply forms (arrival cards) can also pass the travel date and traveller counts.
  const startFromLink = async (countryId: string, visaId: string | null, prefill?: { date: string | null; adults: number; children: number }) => {
    setLoading(true);
    try {
      const list: Country[] = (await getActiveCountries()).data.data;
      const country = list.find((c) => c._id === countryId || c.slug === countryId);
      if (!country) return;
      const fresh: VisaType[] = (await getPublicVisaTypes(country._id)).data.data;
      localStorage.removeItem(DRAFT_KEY);
      setSelectedCountry(country);
      setVisaTypes(fresh);
      const visa = visaId ? fresh.find((v) => v._id === visaId) ?? null : null;
      setSelectedVisa(visa);
      setStep(visa ? 3 : 2);
      setScreenId('who');
      if (prefill?.date && /^\d{4}-\d{2}-\d{2}$/.test(prefill.date)) setTravelStartDate(prefill.date);
      if (prefill && prefill.adults >= 1 && prefill.adults <= 10) setAdults(Math.floor(prefill.adults));
      if (prefill && prefill.children >= 0 && prefill.children <= 9) setChildren(Math.floor(prefill.children));
    } catch {
      toast({ title: 'Could not open that visa', description: 'Pick your destination below.', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const hasUploadedFiles = Object.values(docSources).some((s) => s.type !== 'vault');

  // Only ask when there's something to lose.
  const startOver = () => {
    if (selectedCountry) setShowStartOver(true);
    else resetWizard();
  };

  // Saves progress to My Applications. Uploaded files stay on this device; vault picks are kept.
  const saveDraftToServer = async (): Promise<boolean> => {
    if (!selectedCountry) return false;
    const payload = {
      country: selectedCountry._id,
      visaType: selectedVisa?._id ?? null,
      step, formData, passportValues, travelStartDate, travelEndDate, adults, children,
      vaultPicks: Object.entries(docSources).flatMap(([key, s]) => (s.type === 'vault' ? [{ key, vaultDocId: s.vaultDocId }] : [])),
    };
    // The draft may have been deleted from another tab; save it fresh then.
    const r = draftId
      ? await updateDraft(draftId, payload).catch((err) => {
        if (err.response?.status === 404) return createDraft(payload);
        throw err;
      })
      : await createDraft(payload);
    const savedId = r?.data?.data?._id;
    if (savedId) setDraftId(savedId);
    return true;
  };

  const saveAndStartOver = async () => {
    setSavingDraft(true);
    try {
      if (!(await saveDraftToServer())) return;
      toast({ title: 'Saved to My Applications', description: 'Pick it up anytime from My Applications.', variant: 'success' });
      setShowStartOver(false);
      resetWizard();
    } catch (err: any) {
      toast({ title: 'Could not save', description: err.response?.data?.message || 'Please try again.', variant: 'destructive' });
    } finally {
      setSavingDraft(false);
    }
  };

  const saveDraftNow = async () => {
    setSavingDraft(true);
    try {
      await saveDraftToServer();
      toast({ title: 'Draft saved', description: 'Find it in My Applications. Uploaded files stay on this device until you submit.', variant: 'success' });
    } catch (err: any) {
      toast({ title: 'Could not save', description: err.response?.data?.message || 'Please try again.', variant: 'destructive' });
    } finally {
      setSavingDraft(false);
    }
  };

  const resetWizard = () => {
    setShowStartOver(false);
    setDraftId(null);
    localStorage.removeItem(DRAFT_KEY);
    setStep(1);
    setSelectedCountry(null);
    setSelectedVisa(null);
    setFormData({});
    setDocSources({});
    setPassportValues({});
    setVisaTypes([]);
    setCountrySearch('');
    setTravelStartDate('');
    setTravelEndDate('');
    setAdults(1);
    setChildren(0);
    setScreenId('');
  };

  const handleCountrySelect = async (country: Country) => {
    if (country._id === selectedCountry?._id && visaTypes.length) { setStep(2); return; }
    setSelectedCountry(country);
    setSelectedVisa(null);
    setDocSources({});
    setPassportValues({});
    setParentApp(null);
    setScreenId('');
    setVisaTypes([]);
    setStep(2);
    setLoading(true);
    try {
      const r = await getPublicVisaTypes(country._id);
      setVisaTypes(r.data.data);
    } finally {
      setLoading(false);
    }
  };

  const docKey = (tr: Traveler, reqName: string, suffix = '') => `${tr.key}::${reqName}${suffix}`;

  // Adds files to a document slot; a slot holds several files or one vault pick.
  const pickFilesFor = (storeKey: string, req?: DocumentRequirement) => {
    const rules = uploadRules(req);
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = rules.accept;
    input.multiple = true;
    input.onchange = async (e: any) => {
      // Phone photos are shrunk first, so a 12 MB camera image can still meet a 2 MB limit.
      const picked: File[] = await Promise.all(Array.from((e.target?.files || []) as FileList).map((f) => compressImage(f)));
      const extOk = (f: File) => rules.exts.includes(f.name.split('.').pop()?.toLowerCase() || '');
      const wrongType = picked.filter((f) => !extOk(f));
      if (wrongType.length) toast({ title: 'File type not accepted', description: `${wrongType.map((f) => f.name).join(', ')}: this document takes ${rules.hint}.`, variant: 'destructive' });
      const tooBig = picked.filter((f) => extOk(f) && f.size > rules.maxBytes);
      if (tooBig.length) toast({ title: 'File too large', description: `${tooBig.map((f) => f.name).join(', ')} is over ${rules.maxMb} MB.`, variant: 'destructive' });
      const ok = picked.filter((f) => extOk(f) && f.size <= rules.maxBytes);
      if (!ok.length) return;
      if (req && (req.docType === 'photo' || /\bphoto/i.test(req.name))) {
        checkVisaPhoto(ok[0]).then((w) => setPhotoWarnings((prev) => ({ ...prev, [storeKey]: w })));
      }
      setDocSources((prev) => {
        const cur = prev[storeKey];
        const existing = cur?.type === 'files' ? cur.files : [];
        return { ...prev, [storeKey]: { type: 'files', files: [...existing, ...ok] } };
      });
    };
    input.click();
  };

  const removeFileAt = (storeKey: string, index: number) => {
    setDocSources((prev) => {
      const cur = prev[storeKey];
      if (cur?.type !== 'files') return prev;
      const files = cur.files.filter((_, i) => i !== index);
      const next = { ...prev };
      if (files.length) next[storeKey] = { type: 'files', files }; else delete next[storeKey];
      return next;
    });
  };

  const clearDocSource = (storeKey: string) => {
    setDocSources((prev) => { const next = { ...prev }; delete next[storeKey]; return next; });
  };

  const selectVaultDoc = (storeKey: string, vaultDoc: VaultDocument) => {
    setDocSources((prev) => ({ ...prev, [storeKey]: { type: 'vault', vaultDocId: vaultDoc._id, label: vaultDoc.label, url: vaultDoc.url } }));
  };

  const handleSubmit = async (payNow: boolean) => {
    if (!selectedVisa) return;
    if (!allRequiredTermsAccepted) {
      toast({ title: 'Please accept the required terms', description: 'Tick every mandatory term before submitting.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      setSubmitStatus('Creating application…');
      const responses: Record<string, string> = {};
      const sortedFields = [...selectedVisa.formFields].sort((a, b) => a.order - b.order);
      for (const tr of travelers) {
        for (const f of questionsForTraveler(sortedFields, tr, formData)) {
          const val = formData[`${tr.key}__${f.fieldName}`];
          const key = `${tr.label} - ${f.label || f.fieldName}`.replace(/\./g, ' ');
          if (val && String(val).trim()) responses[key] = String(val);
        }
      }
      // OCR-reviewed passport details become part of the application responses. Dots
      // stripped because Mongo Map keys cannot contain them.
      for (const tr of travelers) {
        const pv = passportValues[tr.key];
        if (!pv) continue;
        for (const [k, v] of Object.entries(pv)) {
          if (v && v.trim()) responses[`${tr.label} - ${k}`.replace(/\./g, ' ').replace(/\s+/g, ' ').trim()] = v.trim();
        }
      }
      if (travelStartDate) responses['Travel Start Date'] = travelStartDate;
      if (travelEndDate) responses['Travel End Date'] = travelEndDate;
      responses['Contact Email'] = contactEmail.trim().toLowerCase();
      responses['Contact Mobile (WhatsApp)'] = `+91 ${mobileDigits(contactMobile)}`;

      const r = await createApplication({
        visaTypeId: selectedVisa._id,
        formResponses: responses,
        adults,
        children,
        travelDate: travelStartDate,
        travelEndDate,
        travellers: travelers.map((tr) => ({ key: tr.key, parents: tr.type === 'child' && !childOnly ? parentLinksOf(tr.key) : [] })),
        ...(childOnly && parentApp ? { parentLink: { applicationId: parentApp.applicationId, parents: parentApp.parents } } : {}),
        acceptedTerms: visaTerms.filter((_, i) => termsAccepted[i]).map((t) => t.text),
        payOnCredit,
      });
      const appId = r.data.data._id;
      const billedToCredit = r.data.data.status === 'payment_completed';

      const reqs = withDefaultPassport(selectedVisa.documentRequirements);
      // Count first so the progress bar knows the total.
      const totalUploads = travelers.reduce((n, tr) => n + [...docsForTraveler(reqs, tr, formData, travelers), ...extraReqsFor(tr)].reduce((m, req) => {
        if (isPassportPair(req) && req.ocrEnabled !== false) {
          return m + (docSources[docKey(tr, req.name, '__front')] ? 1 : 0) + (docSources[docKey(tr, req.name, '__back')] ? 1 : 0);
        }
        const source = docSources[docKey(tr, req.name)];
        return m + (!source ? 0 : source.type === 'files' ? source.files.length : 1);
      }, 0), 0);
      let uploadIdx = 0;
      const nextUpload = () => {
        uploadIdx++;
        setSubmitStatus(`Uploading ${uploadIdx} of ${totalUploads}…`);
        setUploadProgress({ done: uploadIdx - 1, total: totalUploads, fraction: 0 });
      };

      const doUpload = async (file: File, requirementName: string, docType = '', extractedData?: Record<string, string>, triggeredBy = '') => {
        nextUpload();
        const fd = new FormData();
        fd.append('file', file);
        fd.append('requirementName', requirementName);
        if (docType) fd.append('docType', docType);
        if (triggeredBy) fd.append('triggeredBy', triggeredBy);
        if (extractedData && Object.keys(extractedData).length > 0) fd.append('extractedData', JSON.stringify(extractedData));
        await uploadDocument(appId, fd, (fraction) => setUploadProgress((p) => (p ? { ...p, fraction } : p)));
      };

      const pickFields = (pv: Record<string, string>, keys: string[]) =>
        Object.fromEntries(keys.filter((k) => pv[k]?.trim()).map((k) => [k, pv[k].trim()]));

      for (const tr of travelers) {
        for (const req of [...docsForTraveler(reqs, tr, formData, travelers), ...extraReqsFor(tr)]) {
          const label = `${tr.label} - ${req.name}`;
          const because = triggerText(req, tr);
          if (isPassportPair(req) && req.ocrEnabled !== false) {
            const frontSrc = docSources[docKey(tr, req.name, '__front')];
            const backSrc = docSources[docKey(tr, req.name, '__back')];
            const pv = passportValues[tr.key] || {};
            if (frontSrc?.type === 'file') await doUpload(frontSrc.file, `${label} (Front)`, 'passport_front', pickFields(pv, PASSPORT_FRONT_FIELDS));
            if (backSrc?.type === 'file') await doUpload(backSrc.file, `${label} (Back)`, 'passport_back', pickFields(pv, PASSPORT_BACK_FIELDS));
          } else {
            const source = docSources[docKey(tr, req.name)];
            if (!source) continue;
            if (source.type === 'vault') {
              nextUpload();
              await addDocumentFromVault(appId, { vaultDocId: source.vaultDocId, requirementName: label, triggeredBy: because });
            } else if (source.type === 'files') {
              for (const [i, file] of source.files.entries()) await doUpload(file, partName(label, i), req.docType || '', undefined, because);
            } else {
              const pv = passportValues[tr.key] || {};
              const ocrData = req.ocrEnabled !== false
                ? (req.docType === 'passport_front' ? pickFields(pv, PASSPORT_FRONT_FIELDS)
                  : req.docType === 'passport_back' ? pickFields(pv, PASSPORT_BACK_FIELDS)
                  : undefined)
                : undefined;
              await doUpload(source.file, label, req.docType || '', ocrData, because);
            }
          }
        }
      }

      localStorage.removeItem(DRAFT_KEY);
      if (draftId) deleteDraft(draftId).catch(() => {});
      if (billedToCredit) {
        toast({ title: 'Application submitted', description: 'Billed to your agent credit. Processing starts now.', variant: 'success' });
        router.push(`/applications/${appId}`);
        return;
      }
      // The application page owns the payment flow; ?pay=1 opens it straight away. The promo waits there too.
      if (promoResult?.code) localStorage.setItem(`promo:${appId}`, promoResult.code);
      toast({ title: 'Application submitted', description: payNow ? 'Complete your payment to start processing.' : 'You can pay any time from this page.', variant: 'success' });
      router.push(`/applications/${appId}${payNow ? '?pay=1' : ''}`);
    } catch (err: any) {
      toast({ title: 'Error', description: err.response?.data?.message || 'Failed to submit', variant: 'destructive' });
    } finally {
      setSubmitting(false);
      setSubmitStatus('');
      setUploadProgress(null);
    }
  };

  const handleApplyPromo = async () => {
    if (!promoInput.trim() || !selectedVisa) return;
    setPromoLoading(true);
    setPromoError('');
    setPromoResult(null);
    try {
      const total = orderTotal(selectedVisa);
      const r = await validatePromoCode({ code: promoInput.trim().toUpperCase(), orderAmount: total });
      setPromoResult(r.data.data);
    } catch (err: any) {
      setPromoError(err.response?.data?.message || 'Invalid promo code');
    } finally {
      setPromoLoading(false);
    }
  };

  const removePromo = () => {
    setPromoResult(null);
    setPromoInput('');
    setPromoError('');
  };

  const sortedFields = selectedVisa ? [...selectedVisa.formFields].sort((a, b) => a.order - b.order) : [];
  const requirements: DocumentRequirement[] = withDefaultPassport(selectedVisa?.documentRequirements || []);

  // ── Single-page form state ──
  const contactEmail = formData[CONTACT_EMAIL_KEY] ?? '';
  const contactMobile = formData[CONTACT_MOBILE_KEY] ?? '';
  const setFormValue = (key: string, value: string) => setFormData((prev) => ({ ...prev, [key]: value }));

  // Contact details start from the account and stay editable.
  const contactUnset = formData[CONTACT_EMAIL_KEY] === undefined;
  useEffect(() => {
    if (!draftRestored || !user || !contactUnset) return;
    setFormData((prev) => ({
      ...prev,
      [CONTACT_EMAIL_KEY]: prev[CONTACT_EMAIL_KEY] ?? user.email ?? '',
      [CONTACT_MOBILE_KEY]: prev[CONTACT_MOBILE_KEY] ?? (user.phone ? mobileDigits(user.phone) : ''),
    }));
  }, [draftRestored, user, contactUnset]);

  // Parent links point at adults on this same order; links to an adult since removed drop out.
  const parentLinksOf = (childKey: string): ParentLink[] => {
    try {
      const raw: ParentLink[] = JSON.parse(formData[parentsKey(childKey)] || '[]');
      return raw.filter((l) => travelers.some((t) => t.type === 'adult' && t.key === l.key));
    } catch {
      return [];
    }
  };
  const setParentLinks = (childKey: string, links: ParentLink[]) => setFormValue(parentsKey(childKey), JSON.stringify(links));
  const toggleParent = (childKey: string, adultKey: string) => {
    const links = parentLinksOf(childKey);
    setParentLinks(childKey, links.some((l) => l.key === adultKey)
      ? links.filter((l) => l.key !== adultKey)
      : [...links, { key: adultKey, relation: (links.some((l) => l.relation === 'father') ? 'mother' : 'father') as ParentRelation }].slice(-2));
  };
  const setRelation = (childKey: string, adultKey: string, relation: ParentRelation) =>
    setParentLinks(childKey, parentLinksOf(childKey).map((l) => (l.key === adultKey ? { ...l, relation } : l)));
  const needsParentLink = (tr: Traveler) => tr.type === 'child' && adults > 0;

  // ── Child-only orders travel on a parent's earlier application ──
  const childOnly = adults === 0 && children > 0;
  const parentApp: ParentLinkValue | null = (() => {
    try { return formData[PARENT_APP_KEY] ? JSON.parse(formData[PARENT_APP_KEY]) : null; } catch { return null; }
  })();
  const setParentApp = (v: ParentLinkValue | null) =>
    setFormData((prev) => {
      const next = { ...prev };
      if (v) next[PARENT_APP_KEY] = JSON.stringify(v); else delete next[PARENT_APP_KEY];
      return next;
    });

  const extraReqsFor = (tr: Traveler): DocumentRequirement[] => {
    if (tr.type !== 'child') return [];
    const links = childOnly ? parentApp?.parents || [] : parentLinksOf(tr.key);
    const extras: DocumentRequirement[] = [];
    if (links.length === 1 || links.some((l) => l.relation === 'guardian')) extras.push(NOC_REQ);
    const asksBirth = requirements.some((r) => appliesToTraveler(r.applicantType, 'child') && /birth/i.test(r.name));
    if (childOnly && !asksBirth) extras.push(BIRTH_REQ);
    return extras;
  };
  const reqsFor = (tr: Traveler) => [...docsForTraveler(requirements, tr, formData, travelers), ...extraReqsFor(tr)];

  // The answer that made a conditional upload appear, e.g. "Marital Status = Married".
  const triggerText = (req: DocumentRequirement, tr: Traveler) => {
    if (!req.showWhen?.field || !selectedVisa) return '';
    const q = selectedVisa.formFields.find((f) => f.fieldName === req.showWhen!.field);
    const answer = formData[`${tr.key}__${req.showWhen.field}`];
    return q && answer ? `${q.label || q.fieldName} = ${answer}` : '';
  };

  // Copy scanned passport details into matching questions the traveller has not answered yet.
  useEffect(() => {
    if (!sortedFields.length) return;
    setFormData((prev) => {
      let next = prev;
      for (const tr of travelers) {
        const pv = passportValues[tr.key];
        if (!pv) continue;
        const fills = passportPrefill(questionsForTraveler(sortedFields, tr, prev), pv, (f) => !!prev[`${tr.key}__${f}`]?.trim());
        for (const [f, v] of Object.entries(fills)) {
          if (next === prev) next = { ...prev };
          next[`${tr.key}__${f}`] = v;
        }
      }
      return next;
    });
  }, [passportValues, selectedVisa?._id]);

  const schengen = isSchengen(selectedCountry?.name, selectedVisa?.name);
  const passportProblem = (tr: Traveler) =>
    passportValidityProblem(passportValues[tr.key]?.['Date of Expiry'], travelEndDate || travelStartDate, schengen);

  const travellerName = (tr: Traveler) => {
    const pv = passportValues[tr.key] || {};
    return [pv['Given Name(s)'], pv['Surname']].filter(Boolean).join(' ');
  };

  const passportReqs = (tr: Traveler) => reqsFor(tr).filter((r) => r.docType?.startsWith('passport'));
  const paperReqs = (tr: Traveler) => reqsFor(tr).filter((r) => !r.docType?.startsWith('passport'));
  const docReady = (tr: Traveler, r: DocumentRequirement) => (isPassportPair(r) && r.ocrEnabled !== false
    ? !!docSources[docKey(tr, r.name, '__front')] && !!docSources[docKey(tr, r.name, '__back')]
    : !!docSources[docKey(tr, r.name)]);
  const docsMissing = (tr: Traveler, reqs: DocumentRequirement[]) => reqs.filter((r) => r.required && !docReady(tr, r)).map((r) => r.name);
  const answersMissing = (tr: Traveler) => questionsForTraveler(sortedFields, tr, formData)
    .filter((f) => f.required && !formData[`${tr.key}__${f.fieldName}`]?.trim()).map((f) => f.label || f.fieldName);

  // ── Travel date rules ──
  const today = useMemo(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }, []);
  const procDays = processingWorkingDays(selectedVisa?.processingTime);
  const earliestDeparture = useMemo(() => addWorkingDays(today, Math.max(1, procDays)), [today, procDays]);
  const latestDeparture = useMemo(() => { const d = new Date(today); d.setDate(d.getDate() + 180); return d; }, [today]);
  const allowedStay = allowedStayDays(selectedVisa?.stayDuration);
  const singleEntry = (selectedVisa?.entry || []).some((e) => /single/i.test(e)) && !(selectedVisa?.entry || []).some((e) => /multi/i.test(e));
  const stayDays = travelStartDate && travelEndDate ? stayLength(travelStartDate, travelEndDate) : 0;
  const dateErrors = {
    departure: !travelStartDate ? 'Choose your departure date'
      : travelStartDate < fmtDate(earliestDeparture) ? `Earliest possible departure is ${fmtDisplay(fmtDate(earliestDeparture))}`
      : travelStartDate > fmtDate(latestDeparture) ? `Departure must be within 180 days (by ${fmtDisplay(fmtDate(latestDeparture))})`
      : '',
    return: !travelEndDate ? 'Choose your return date'
      : travelStartDate && travelEndDate <= travelStartDate ? 'Return date must be after the departure date'
      : '',
  };
  const stayTooLong = !!allowedStay && stayDays > allowedStay;
  const datesOk = !dateErrors.departure && !dateErrors.return && !(stayTooLong && singleEntry);

  const contactErrors = {
    email: !EMAIL_RE.test(contactEmail.trim()) ? 'Enter a valid email address' : '',
    mobile: !MOBILE_RE.test(mobileDigits(contactMobile)) ? 'Mobile must be 10 digits starting with 6, 7, 8 or 9' : '',
  };

  // ── The screens of step 3 ──
  const travellerScreens = (tr: Traveler): Screen[] => [
    ...(needsParentLink(tr) ? [{ id: `${tr.key}-family`, part: 'family' as const, tr, done: parentLinksOf(tr.key).length > 0 }] : []),
    ...(passportReqs(tr).length ? [{ id: `${tr.key}-passport`, part: 'passport' as const, tr, done: !docsMissing(tr, passportReqs(tr)).length && !passportProblem(tr) }] : []),
    ...(fieldsForTraveler(sortedFields, tr).length ? [{ id: `${tr.key}-details`, part: 'details' as const, tr, done: !answersMissing(tr).length }] : []),
    ...(paperReqs(tr).length ? [{ id: `${tr.key}-papers`, part: 'papers' as const, tr, done: !docsMissing(tr, paperReqs(tr)).length }] : []),
  ];
  const screens: Screen[] = [
    { id: 'who', part: 'who', done: adults + children >= 1 && adults + children <= MAX_TRAVELLERS },
    { id: 'when', part: 'when', done: datesOk },
    ...(childOnly ? [{ id: 'parent', part: 'parent' as const, done: parentLinkValid(parentApp) }] : []),
    ...travelers.flatMap(travellerScreens),
    { id: 'contact', part: 'contact', done: !contactErrors.email && !contactErrors.mobile },
    { id: 'review', part: 'review', done: allRequiredTermsAccepted },
  ];
  // Nobody can go past the first unfinished screen, so one traveller is complete before the next opens.
  const firstOpen = (() => { const i = screens.findIndex((x) => !x.done); return i < 0 ? screens.length - 1 : i; })();
  const found = screens.findIndex((x) => x.id === screenId);
  const at = found < 0 ? firstOpen : Math.min(found, firstOpen);
  const screen = screens[at];
  const [showErrors, setShowErrors] = useState(false);

  const openScreen = (id: string) => { setShowErrors(false); setScreenId(id); };
  // Pins the screen after a restore, so finishing its last field does not jump ahead by itself.
  useEffect(() => {
    if (step === 3 && draftRestored && !loading && selectedVisa && screenId !== screen.id) setScreenId(screen.id);
  }, [step, draftRestored, loading, selectedVisa, screenId, screen.id]);

  // Marks what is missing in red and brings the first of it into view.
  const showMissing = () => {
    setShowErrors(true);
    setTimeout(() => document.querySelector('main [role="alert"], main [data-missing="true"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
  };

  const nextScreen = () => {
    if (!screen.done) {
      showMissing();
      return;
    }
    const next = screens[at + 1];
    if (screen.tr && next.tr && next.tr.key !== screen.tr.key) {
      toast({ title: `${travellerName(screen.tr) || screen.tr.label} is done`, description: `Now ${travellerName(next.tr) || next.tr.label}.`, variant: 'success' });
    }
    openScreen(next.id);
  };
  const previousScreen = () => (at === 0 ? setStep(2) : openScreen(screens[at - 1].id));

  const trySubmit = (payNow: boolean) => {
    if (!screen.done) { showMissing(); return; }
    handleSubmit(payNow);
  };

  // Autosave every 20 seconds once a draft exists in My Applications.
  useEffect(() => {
    if (step !== 3 || !draftId || submitting) return;
    const t = setTimeout(() => { saveDraftToServer().catch(() => {}); }, 20000);
    return () => clearTimeout(t);
  }, [step, draftId, submitting, formData, passportValues, travelStartDate, travelEndDate, adults, children]);

  const renderField = (field: FormField | SubField, prefix: string) => {
    const key = `${prefix}__${field.fieldName}`;
    const common = {
      id: key,
      value: formData[key] || '',
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setFormData({ ...formData, [key]: e.target.value }),
    };

    if (field.type === 'select') {
      return (
        <Select value={formData[key] || ''} onValueChange={(v) => setFormData({ ...formData, [key]: v })}>
          <SelectTrigger id={key}><SelectValue placeholder={field.placeholder || 'Select an option'} /></SelectTrigger>
          <SelectContent>
            {field.options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
          </SelectContent>
        </Select>
      );
    }
    if (field.type === 'textarea') {
      return <textarea {...common} rows={3} placeholder={field.placeholder} className="w-full px-3.5 py-3 rounded-[10px] border border-slate-300 resize-none" />;
    }
    if (field.type === 'radio' && field.options.length > 0) {
      return (
        <div className="flex flex-wrap gap-2">
          {field.options.map((o) => (
            <label key={o} className="chip cursor-pointer has-[:checked]:border-brand-950 has-[:checked]:bg-brand-950 has-[:checked]:text-white has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600">
              <input type="radio" name={key} value={o} checked={formData[key] === o} onChange={() => setFormData({ ...formData, [key]: o })} className="sr-only" />
              {o}
            </label>
          ))}
        </div>
      );
    }
    return <Input {...common} type={field.type} placeholder={field.placeholder} />;
  };

  const passportNote = (tr: Traveler) => {
    const problem = passportProblem(tr);
    return problem ? (
      <p className="mt-3 flex gap-2 rounded-xl bg-red-50 p-3.5 text-red-700" role="alert">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />{problem}
      </p>
    ) : null;
  };

  const renderDocCard = (tr: Traveler, req: DocumentRequirement) => {
    if (isPassportPair(req) && req.ocrEnabled !== false) {
      const frontSrc = docSources[docKey(tr, req.name, '__front')];
      const backSrc = docSources[docKey(tr, req.name, '__back')];
      return (
        <div key={`${tr.key}::${req._id || req.name}`}>
          <PassportScanCard
            requirementName={req.name}
            missing={showErrors}
            onReading={setReading}
            frontFile={frontSrc?.type === 'file' ? frontSrc.file : null}
            backFile={backSrc?.type === 'file' ? backSrc.file : null}
            values={passportValues[tr.key] || {}}
            onValuesChange={(vals) => setPassportValues((p) => ({ ...p, [tr.key]: vals }))}
            onFrontChange={(file) => {
              if (file) setDocSources((p) => ({ ...p, [docKey(tr, req.name, '__front')]: { type: 'file', file } }));
              else clearDocSource(docKey(tr, req.name, '__front'));
            }}
            onBackChange={(file) => {
              if (file) setDocSources((p) => ({ ...p, [docKey(tr, req.name, '__back')]: { type: 'file', file } }));
              else clearDocSource(docKey(tr, req.name, '__back'));
            }}
          />
          {passportNote(tr)}
        </div>
      );
    }

    if ((req.docType === 'passport_front' || req.docType === 'passport_back') && req.ocrEnabled !== false) {
      const side = req.docType === 'passport_back' ? 'back' : 'front';
      const sk = docKey(tr, req.name);
      const src = docSources[sk];
      const file = src?.type === 'file' ? src.file : null;
      const onFile = (f: File | null) => {
        if (f) setDocSources((p) => ({ ...p, [sk]: { type: 'file', file: f } }));
        else clearDocSource(sk);
      };
      return (
        <div key={`${tr.key}::${req._id || req.name}`}>
          <PassportScanCard
            mode={side}
            requirementName={req.name}
            missing={showErrors}
            onReading={setReading}
            frontFile={side === 'front' ? file : null}
            backFile={side === 'back' ? file : null}
            values={passportValues[tr.key] || {}}
            onValuesChange={(vals) => setPassportValues((p) => ({ ...p, [tr.key]: vals }))}
            onFrontChange={side === 'front' ? onFile : () => {}}
            onBackChange={side === 'back' ? onFile : () => {}}
          />
          {side === 'front' && passportNote(tr)}
        </div>
      );
    }

    const sk = docKey(tr, req.name);
    const source = docSources[sk];
    const vaultType = getVaultType(req.name);
    const vaultMatches = vaultType ? vaultDocs.filter((v) => v.type === vaultType) : [];

    return (
      <div key={req._id || req.name} data-missing={showErrors && req.required && !source} className={`rounded-[18px] border-2 p-4 transition-colors ${source ? 'border-green-700 bg-white' : showErrors && req.required ? 'border-red-700 bg-white' : 'border-slate-200 bg-white'}`}>
        <div className="flex items-start gap-3 mb-3">
          <div className={`w-11 h-11 rounded-[14px] flex items-center justify-center flex-shrink-0 ${source ? 'bg-green-100' : 'bg-slate-50'}`}>
            {source ? <Check className="w-5 h-5 text-green-700" /> : <FileText className="w-5 h-5" />}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-base font-bold flex items-center flex-wrap gap-1">
              {req.name}
              {req.required && <span className="text-red-700" aria-hidden>*</span>}
              {!req.required && <span className="text-slate-500 text-sm font-medium">if you have it</span>}
            </p>
            {req.shared && travelers.length > 1 && <p className="mt-0.5 text-[15px] font-semibold text-brand-600">One is enough for the whole group.</p>}
            {req.description && <p className="text-[15px] leading-snug text-slate-500 mt-0.5">{req.description}</p>}
          </div>
        </div>

        {source?.type === 'vault' && (
          <div className="flex items-center gap-2 mb-3 sm:ml-14">
            <span className="font-semibold text-green-700 flex items-center gap-1.5"><Vault className="h-4 w-4" aria-hidden /> From vault: {source.label}</span>
            <button type="button" onClick={() => clearDocSource(sk)} aria-label={`Remove ${source.label}`} className="grid h-11 w-11 place-items-center rounded-full hover:bg-slate-100"><X className="h-4 w-4" /></button>
          </div>
        )}

        {source?.type === 'files' && (
          <ul className="sm:ml-14 mb-3 space-y-1.5">
            {source.files.map((f, i) => (
              <li key={`${f.name}-${f.size}-${i}`} className="flex items-center gap-2 rounded-xl bg-slate-50 pl-3">
                <FileText className="h-4 w-4 shrink-0" aria-hidden />
                <span className="font-medium truncate min-w-0 flex-1">{f.name}</span>
                <span className="text-sm text-slate-500 shrink-0">{formatBytes(f.size)}</span>
                <button type="button" onClick={() => removeFileAt(sk, i)} aria-label={`Remove ${f.name}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-slate-200"><X className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}

        {vaultMatches.length > 0 && (
          <div className="flex flex-wrap gap-2 sm:ml-14 mb-2">
            {vaultMatches.map((vd) => {
              const isSelected = source?.type === 'vault' && source.vaultDocId === vd._id;
              return (
                <button key={vd._id} type="button" aria-pressed={isSelected} onClick={() => isSelected ? clearDocSource(sk) : selectVaultDoc(sk, vd)}
                  className={`chip`}>
                  <Vault className="h-4 w-4" aria-hidden />
                  {isSelected ? `Selected: ${vd.label}` : `Use from vault: ${vd.label}`}
                </button>
              );
            })}
          </div>
        )}

        <div className="sm:ml-14 flex items-center gap-3 flex-wrap">
          <button type="button" onClick={() => pickFilesFor(sk, req)} className={`btn-key btn-key-sm ${source ? 'btn-key-line' : ''}`}>
            <Upload className="w-3.5 h-3.5" />
            {source?.type === 'files' ? 'Add more files' : source ? 'Use a file instead' : 'Add file'}
          </button>
          {req.sampleUrl && (
            <a href={req.sampleUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 min-h-[44px] font-semibold underline underline-offset-4">
              <FileText className="w-3.5 h-3.5" />View sample
            </a>
          )}
          <span className="text-sm text-slate-500">{uploadRules(req).hint}</span>
        </div>
        {source?.type === 'files' && photoWarnings[sk]?.length ? (
          <div className="sm:ml-14 mt-2 rounded-xl bg-amber-50 p-3 text-[15px] text-amber-800" role="status">
            {photoWarnings[sk].map((w) => <p key={w} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{w}</p>)}
          </div>
        ) : null}
      </div>
    );
  };

  const field = (label: string, name: string, required: boolean, error: string, input: React.ReactNode) => (
    <div>
      <Label htmlFor={name} className="text-[15px] font-semibold">{label}{required && <span className="ml-1 text-red-700" aria-hidden>*</span>}</Label>
      <div className="mt-2">{input}</div>
      {showErrors && error && <p className="mt-1.5 text-sm font-semibold text-red-700" role="alert">{error}</p>}
    </div>
  );

  /** What one screen asks: its words and its content. */
  const renderScreen = (visa: VisaType, country: Country): { title: string; why?: string; body: React.ReactNode } => {
    const tr = screen.tr;
    const alone = travelers.length === 1;
    const name = tr ? travellerName(tr) || tr.label : '';
    const card = 'rounded-[20px] border border-slate-200 bg-white p-5';

    if (screen.part === 'who') {
      const rows = [
        { label: 'Adults', note: '18 and above on the day you leave', value: adults, set: setAdults, min: children > 0 ? 0 : 1, max: MAX_TRAVELLERS - children, price: adultRate(visa) },
        { label: 'Children', note: 'Below 18 on the day you leave', value: children, set: setChildren, min: adults === 0 ? 1 : 0, max: Math.min(9, MAX_TRAVELLERS - adults), price: childRate(visa) },
      ];
      return {
        title: 'Who is travelling?',
        why: 'Everyone who travels needs their own visa. We take the names from the passports.',
        body: (
          <div className="divide-y divide-slate-200 rounded-[20px] border border-slate-200">
            {rows.map((r) => (
              <div key={r.label} role="group" aria-label={r.label} className="flex items-center justify-between gap-4 p-5">
                <div><p className="text-lg font-bold">{r.label}</p><p className="text-slate-500">{r.note}</p><p className="text-slate-500">{formatCurrency(r.price)} each, GST included</p></div>
                <Counter value={r.value} min={r.min} max={r.max} onChange={r.set} />
              </div>
            ))}
          </div>
        ),
      };
    }

    if (screen.part === 'when') {
      return {
        title: 'When is the trip?',
        why: `The dates go on the form. Processing takes ${visa.processingTime || 'a few days'}, so the first day you can leave is ${fmtDisplay(fmtDate(earliestDeparture))}.`,
        body: (
          <div className={`${card} space-y-4`}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {field('You leave on', 'departure', true, '', (
                <>
                  <Input id="departure" type="date" value={travelStartDate} min={fmtDate(earliestDeparture)} max={fmtDate(latestDeparture)}
                    aria-invalid={showErrors && !!dateErrors.departure} onChange={(e) => setTravelStartDate(e.target.value)} />
                  {(showErrors || !!travelStartDate) && dateErrors.departure && <p className="mt-1.5 text-sm font-semibold text-red-700" role="alert">{dateErrors.departure}</p>}
                </>
              ))}
              {field('You come back on', 'return', true, '', (
                <>
                  <Input id="return" type="date" value={travelEndDate} min={travelStartDate || fmtDate(earliestDeparture)}
                    aria-invalid={showErrors && !!dateErrors.return} onChange={(e) => setTravelEndDate(e.target.value)} />
                  {(showErrors || !!travelEndDate) && dateErrors.return && <p className="mt-1.5 text-sm font-semibold text-red-700" role="alert">{dateErrors.return}</p>}
                </>
              ))}
            </div>
            {stayDays > 0 && !dateErrors.return && !stayTooLong && (
              <p className="font-semibold">{stayDays} day{stayDays === 1 ? '' : 's'}{allowedStay > 0 && <span className="text-green-700">, within the {allowedStay} days this visa allows</span>}</p>
            )}
            {stayTooLong && !dateErrors.return && (
              <p className={`flex gap-2 rounded-xl p-3.5 ${singleEntry ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`} role="alert">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                <span>This visa is for {allowedStay} days. Your trip is {stayDays} days. {singleEntry ? 'Shorten the trip or choose a longer visa.' : 'You may want a longer visa.'}{' '}
                  <button type="button" onClick={() => setStep(2)} className="font-bold underline">See other visas</button></span>
              </p>
            )}
          </div>
        ),
      };
    }

    if (screen.part === 'parent') {
      return {
        title: 'Which parent is travelling?',
        why: 'A child travels on the application of a parent or guardian.',
        body: (
          <div className={card}>
            <ParentApplicationPicker countryId={country._id} from={travelStartDate} to={travelEndDate} value={parentApp} onChange={setParentApp}
              onParentApplyingNow={() => { setAdults(1); setParentApp(null); }} showErrors={showErrors} />
          </div>
        ),
      };
    }

    if (screen.part === 'family' && tr) {
      const links = parentLinksOf(tr.key);
      return {
        title: `Who are the parents of ${name}?`,
        why: 'Tick the adults on this application who are the parents or the guardian. Their passports are used from here.',
        body: (
          <div className="grid gap-3 sm:grid-cols-2">
            {travelers.filter((t) => t.type === 'adult').map((adult) => {
              const link = links.find((l) => l.key === adult.key);
              return (
                <div key={adult.key} data-missing={showErrors && !links.length} className={`rounded-[18px] border-2 p-4 ${link ? 'border-brand-600 bg-brand-50' : showErrors && !links.length ? 'border-red-700' : 'border-slate-200'}`}>
                  <label className="flex min-h-[32px] cursor-pointer items-center gap-3 text-[17px] font-bold">
                    <input type="checkbox" checked={!!link} onChange={() => toggleParent(tr.key, adult.key)} className="h-5 w-5 rounded accent-brand-600" />
                    {travellerName(adult) || adult.label}
                  </label>
                  {link && (
                    <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label={`Relation of ${adult.label}`}>
                      {RELATIONS.map((rel) => (
                        <button key={rel.value} type="button" role="radio" aria-checked={link.relation === rel.value} onClick={() => setRelation(tr.key, adult.key, rel.value)}
                          className="chip px-3.5 text-[15px] aria-checked:border-brand-950 aria-checked:bg-brand-950 aria-checked:text-white">{rel.label}</button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ),
      };
    }

    if (screen.part === 'passport' && tr) {
      return {
        title: alone ? 'Add photos of your passport' : `The passport of ${name}`,
        why: 'All four corners in the photo, in good light. We read the details for you, please check them.',
        body: <div className="space-y-4">{passportReqs(tr).map((r) => renderDocCard(tr, r))}</div>,
      };
    }

    if (screen.part === 'details' && tr) {
      const ask = (f: FormField | SubField) => field(f.label || f.fieldName, `${tr.key}__${f.fieldName}`, f.required,
        f.required && !formData[`${tr.key}__${f.fieldName}`]?.trim() ? 'Please answer this' : '', renderField(f, tr.key));
      return {
        title: alone ? 'A few details for the form' : `Details of ${name}`,
        why: 'What the passport already told us is filled in.',
        body: (
          <div className={`${card} space-y-6`}>
            {fieldsForTraveler(sortedFields, tr).map((f) => (
              <div key={f._id || f.fieldName}>
                {ask(f)}
                {shownSubFields(f, formData[`${tr.key}__${f.fieldName}`]).map((sub) => (
                  <div key={sub.fieldName} className="mt-4 border-l-2 border-brand-600 pl-4 animate-fade-in">{ask(sub)}</div>
                ))}
              </div>
            ))}
          </div>
        ),
      };
    }

    if (screen.part === 'papers' && tr) {
      return {
        title: alone ? 'Your papers' : `Papers of ${name}`,
        why: 'Lay each one flat in good light. A PDF is fine too.',
        body: (
          <div className="space-y-3">
            {paperReqs(tr).map((r) => (
              <div key={r._id || r.name}>
                {r.showWhen && triggerText(r, tr) && <p className="mb-1.5 text-sm font-semibold text-brand-700">Because: {triggerText(r, tr)}</p>}
                {renderDocCard(tr, r)}
              </div>
            ))}
          </div>
        ),
      };
    }

    if (screen.part === 'contact') {
      return {
        title: 'Where do we send updates?',
        why: 'You get every step of the visa here.',
        body: (
          <div className={`${card} grid grid-cols-1 gap-5 sm:grid-cols-2`}>
            {field('Email', 'contact-email', true, contactErrors.email, (
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
                <Input id="contact-email" type="email" autoComplete="email" className="pl-10" placeholder="name@email.com" value={contactEmail}
                  aria-invalid={showErrors && !!contactErrors.email} onChange={(e) => setFormValue(CONTACT_EMAIL_KEY, e.target.value)} />
              </div>
            ))}
            {field('Mobile with WhatsApp', 'contact-mobile', true, contactErrors.mobile, (
              <div className="relative">
                <Phone className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
                <span className="absolute left-10 top-1/2 -translate-y-1/2 text-slate-500">+91</span>
                <Input id="contact-mobile" type="tel" inputMode="numeric" autoComplete="tel-national" className="pl-[4.75rem]" placeholder="98xxx xxxxx" value={contactMobile}
                  aria-invalid={showErrors && !!contactErrors.mobile} onChange={(e) => setFormValue(CONTACT_MOBILE_KEY, e.target.value.replace(/[^\d\s+]/g, '').slice(0, 16))} />
              </div>
            ))}
          </div>
        ),
      };
    }

    const base = orderTotal(visa);
    const discount = promoResult?.discount || 0;
    const row = (label: string, value: React.ReactNode, target: string) => (
      <div key={`${label}-${target}`} className="flex items-start gap-3 border-b border-slate-200 py-3 last:border-0">
        <span className="w-24 shrink-0 text-slate-500">{label}</span>
        <span className="min-w-0 flex-1 break-words font-semibold">{value}</span>
        <button type="button" onClick={() => (target === 'visa' ? setStep(2) : openScreen(target))} aria-label={`Change ${label}`} className="shrink-0 font-semibold text-brand-600 underline underline-offset-4">Change</button>
      </div>
    );
    return {
      title: 'Is everything right?',
      why: 'Our team checks your papers after you submit.',
      body: (
        <div className="space-y-4">
          <div className={`${card} py-2`}>
            {row('Visa', `${country.name}, ${visa.name}`, 'visa')}
            {row('Dates', `${fmtDisplay(travelStartDate)} to ${fmtDisplay(travelEndDate)}`, 'when')}
            {childOnly && parentApp && row('Parent', `Travels with ${parentApp.ref}`, 'parent')}
            {travelers.map((t) => {
              const links = parentLinksOf(t.key).map((l) => {
                const adult = travelers.find((x) => x.key === l.key);
                return `${(adult && travellerName(adult)) || adult?.label} (${RELATIONS.find((x) => x.value === l.relation)?.label})`;
              });
              const sent = reqsFor(t).filter((x) => docReady(t, x)).length;
              return row(t.label, <>{travellerName(t) || t.label}<span className="block font-medium text-slate-500">{sent} paper{sent === 1 ? '' : 's'} added{t.type === 'child' && links.length ? `, with ${links.join(' and ')}` : ''}</span></>, travellerScreens(t)[0]?.id ?? 'who');
            })}
            {row('Updates', `${contactEmail}, +91 ${mobileDigits(contactMobile)}`, 'contact')}
          </div>

          <div className={`${card} space-y-1.5`}>
            {[
              ...(adults ? [[`${adults} adult${adults > 1 ? 's' : ''}, visa and centre fees`, adults * (rateParts(visa).adultBase + rateParts(visa).adultVfs)]] : []),
              ...(children ? [[`${children} child${children > 1 ? 'ren' : ''}, visa and centre fees`, children * (rateParts(visa).childBase + rateParts(visa).childVfs)]] : []),
              ['Our service charge', orderServiceFee(visa)],
              ['GST on our service charge', orderGst(visa)],
              ...(discount ? [['Promo code', -discount]] : []),
            ].map(([label, value]) => (
              <p key={label} className="flex justify-between gap-4"><span className="text-slate-500">{label}</span><span className="tabular-nums">{formatCurrency(Number(value))}</span></p>
            ))}
            <p className="flex justify-between gap-4 border-t border-slate-200 pt-2.5 text-lg font-extrabold"><span>Total</span><span className="tabular-nums">{formatCurrency(base - discount)}</span></p>
          </div>

          {user?.promoApplicable !== false && (
            <div className={card}>
              {promoResult ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="font-semibold text-green-700"><Tag className="mr-1.5 inline h-4 w-4" aria-hidden />{promoResult.code} saves you {formatCurrency(discount)}</p>
                  <button type="button" onClick={removePromo} className="min-h-[44px] font-semibold underline underline-offset-4">Remove</button>
                </div>
              ) : (
                <div>
                  <Label htmlFor="promo" className="text-[15px] font-semibold">Promo code</Label>
                  <div className="mt-2 flex items-center gap-3">
                    <Input id="promo" value={promoInput} placeholder="If you have one" className="uppercase placeholder:normal-case"
                      onChange={(e) => { setPromoInput(e.target.value.toUpperCase()); setPromoError(''); }} onKeyDown={(e) => e.key === 'Enter' && handleApplyPromo()} />
                    <Button type="button" variant="outline" onClick={handleApplyPromo} disabled={promoLoading || !promoInput.trim()}>{promoLoading && <Loader2 className="h-4 w-4 animate-spin" />}Apply</Button>
                  </div>
                  {promoError && <p className="mt-1.5 text-sm font-semibold text-red-700" role="alert">{promoError}</p>}
                </div>
              )}
            </div>
          )}

          {visaTerms.length > 0 && (
            <div className={card}>
              <h2 className="text-lg font-bold">Terms</h2>
              <div className="mt-3 space-y-3">
                {visaTerms.map((term, i) => (
                  <label key={term._id || i} className="flex cursor-pointer items-start gap-3">
                    <input type="checkbox" checked={!!termsAccepted[i]} onChange={(e) => setTermsAccepted((prev) => ({ ...prev, [i]: e.target.checked }))} className="mt-0.5 h-5 w-5 shrink-0 rounded accent-brand-600" />
                    <span>{term.text}{term.required && <span className="ml-1 text-red-700" aria-hidden>*</span>}</span>
                  </label>
                ))}
              </div>
              {showErrors && !allRequiredTermsAccepted && <p className="mt-3 text-sm font-semibold text-red-700" role="alert">Please accept the terms marked with a star.</p>}
            </div>
          )}

          {agentCredit && !agentCredit.paused && (
            <label className={`${card} flex cursor-pointer items-start gap-3`}>
              <input type="checkbox" className="mt-0.5 h-5 w-5 rounded accent-brand-600" checked={payOnCredit} disabled={agentCredit.available < base} onChange={(e) => setPayOnCredit(e.target.checked)} />
              <span><b className="block">Bill to my agent credit</b>
                <span className="text-slate-500">{agentCredit.available >= base ? `${formatCurrency(agentCredit.available)} available. No payment needed now.` : `Only ${formatCurrency(agentCredit.available)} available, not enough for this order.`}</span></span>
            </label>
          )}
        </div>
      ),
    };
  };

  const renderForm = (visa: VisaType, country: Country) => {
    const { title, why, body } = renderScreen(visa, country);
    const total = promoResult ? promoResult.finalAmount : orderTotal(visa);
    const people = [adults ? `${adults} adult${adults > 1 ? 's' : ''}` : '', children ? `${children} child${children > 1 ? 'ren' : ''}` : ''].filter(Boolean).join(', ');
    const mine = screen.tr ? travellerScreens(screen.tr) : [];
    const complete = (tr: Traveler) => travellerScreens(tr).every((x) => x.done);
    const reach = (id: string) => screens.findIndex((x) => x.id === id) <= firstOpen;
    const state = (now: boolean, done: boolean) => (now ? 'now' as const : done ? 'done' as const : '' as const);
    const goTo = (id: string) => (reach(id) ? () => openScreen(id) : undefined);
    const isDone = (id: string) => reach(id) && !!screens.find((x) => x.id === id)?.done;

    // The screen to open for a traveller: the first unfinished one, or the first.
    const entry = (tr: Traveler) => { const own = travellerScreens(tr); return (own.find((x) => !x.done) ?? own[0])?.id ?? 'who'; };
    const tabs: TravellerTab[] = screen.tr ? travelers.map((tr) => {
      const first = travellerScreens(tr)[0];
      return {
        key: tr.key, name: travellerName(tr) || tr.label,
        state: tr.key === screen.tr!.key ? 'now' : !first || !reach(first.id) ? 'locked' : complete(tr) ? 'done' : 'open',
        onClick: () => openScreen(entry(tr)),
      };
    }) : [];

    const doneCount = travelers.filter((tr) => reach(travellerScreens(tr)[0]?.id ?? 'who') && complete(tr)).length;
    const lines = [
      { name: 'Visa', value: visa.name, state: 'done' as const, onClick: () => setStep(2) },
      { name: 'Travellers', value: people, state: state(screen.id === 'who', isDone('who')), onClick: goTo('who') },
      { name: 'Dates', value: datesOk ? `${fmtDisplay(travelStartDate).slice(0, travelStartDate.slice(0, 4) === travelEndDate.slice(0, 4) ? -5 : undefined)} to ${fmtDisplay(travelEndDate)}` : '', state: state(screen.id === 'when', isDone('when')), onClick: goTo('when') },
      ...(childOnly ? [{ name: 'Parent', value: parentApp?.ref ?? '', state: state(screen.id === 'parent', isDone('parent')), onClick: goTo('parent') }] : []),
      { name: 'Details', value: `${doneCount} of ${travelers.length} done`, state: state(!!screen.tr, doneCount === travelers.length), onClick: goTo(entry(travelers.find((tr) => !complete(tr)) ?? travelers[0])) },
      { name: 'Updates', value: reach('contact') ? contactEmail : '', state: state(screen.id === 'contact', isDone('contact')), onClick: goTo('contact') },
    ];

    const progress = uploadProgress?.total ? Math.round(((uploadProgress.done + uploadProgress.fraction) / uploadProgress.total) * 100) : 0;
    const missing = screen.tr
      ? screen.part === 'details' ? answersMissing(screen.tr) : screen.part === 'passport' ? docsMissing(screen.tr, passportReqs(screen.tr)) : screen.part === 'papers' ? docsMissing(screen.tr, paperReqs(screen.tr)) : []
      : [];
    const next = screens[at + 1];
    const comesNext = !next ? '' : next.tr && next.tr.key !== screen.tr?.key && travelers.length > 1 ? `Next: ${travellerName(next.tr) || next.tr.label}`
      : { who: '', when: 'Next: dates', parent: 'Next: the parent', family: 'Next: the family', passport: 'Next: passport', details: 'Next: details', papers: 'Next: papers', contact: 'Next: contact', review: 'Next: check and submit' }[next.part];

    const action = screen.part === 'review' ? (
      <>
        <GoButton busy={submitting} onClick={() => trySubmit(true)}
          small={submitting ? `${submitStatus || 'Submitting'}${uploadProgress ? ` ${progress}%` : ''}` : payOnCredit ? 'Billed to your agent credit' : 'By UPI or bank transfer'}>
          {payOnCredit ? 'Submit' : `Submit and pay ${formatCurrency(total)}`}
        </GoButton>
        {uploadProgress && (
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Upload progress">
            <div className="h-full bg-brand-600 transition-all duration-200" style={{ width: `${progress}%` }} />
          </div>
        )}
      </>
    ) : (
      <GoButton onClick={nextScreen} busy={reading} small={reading ? 'One moment' : missing.length ? `Still needed: ${missing.join(', ')}` : comesNext}>
        {reading ? 'Reading the passport' : screen.part === 'passport' && screen.done ? 'Yes, the details are right' : 'Continue'}
      </GoButton>
    );
    const link = 'min-h-[44px] font-semibold underline-offset-4 hover:underline disabled:opacity-50';

    return (
      <ApplySheet
        id={screen.id} title={title} why={why} tabs={tabs} back={() => !submitting && previousScreen()} action={action}
        bars={screen.tr && mine.length > 1 ? { at: mine.findIndex((x) => x.id === screen.id), of: mine.length, label: travellerName(screen.tr) || (travelers.length > 1 ? screen.tr.label : 'Your details') } : undefined}
        alt={(
          <>
            <button type="button" className={link} onClick={saveDraftNow} disabled={savingDraft || submitting}>{savingDraft ? 'Saving' : 'Save for later'}</button>
            {screen.part === 'review' && !payOnCredit && <button type="button" className={link} onClick={() => trySubmit(false)} disabled={submitting}>Submit now, pay later</button>}
          </>
        )}
        file={{ head: 'Visa file', code: country.name, lines, total: formatCurrency(total), totalNote: `All included${promoResult ? `, ${formatCurrency(promoResult.discount)} off` : ''}${rateParts(visa).corp ? ', corporate price' : ''}` }}
      >
        {body}
      </ApplySheet>
    );
  };

  const shownCountries = countries.filter((c) => c.name.toLowerCase().includes(countrySearch.trim().toLowerCase()));
  const H1 = 'display text-[clamp(34px,5vw,56px)]';

  return (
    <div className="page-container">
      {showVisaOverview && selectedVisa && selectedCountry && (
        <VisaOverviewModal
          country={selectedCountry}
          visa={selectedVisa}
          isCorporate={isCorporate}
          adultRate={adultRate(selectedVisa)}
          childRate={childRate(selectedVisa)}
          onClose={() => setShowVisaOverview(false)}
          onContinue={() => { setShowVisaOverview(false); openScreen('who'); setStep(3); }}
        />
      )}

      <StartOverDialog
        open={showStartOver}
        onOpenChange={setShowStartOver}
        fromDraft={!!draftId}
        hasUploadedFiles={hasUploadedFiles}
        saving={savingDraft}
        onSave={saveAndStartOver}
        onDiscard={resetWizard}
      />

      {!!selectedCountry && !submitting && (
        <div className="-mt-2 mb-2 flex justify-end">
          <button type="button" onClick={startOver} className="min-h-[44px] text-[15px] font-semibold text-slate-500 underline-offset-4 hover:text-red-700 hover:underline">Start over</button>
        </div>
      )}

      {step === 1 && (
        <section>
          <h1 className={H1}>Where are you going?</h1>
          <div className="relative mt-6 max-w-xl">
            <Search className="absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2" aria-hidden />
            <Input type="search" className="h-[56px] rounded-full pl-[52px] text-[17px] sm:text-[17px]" placeholder="Search a country" aria-label="Search a country" value={countrySearch} onChange={(e) => setCountrySearch(e.target.value)} />
          </div>
          {countriesLoading ? (
            <CardGridSkeleton count={8} className="mt-7 lg:grid-cols-4" cardClassName="h-56" />
          ) : shownCountries.length === 0 ? (
            <p className="mt-8 text-lg text-slate-500">{countries.length ? `We did not find "${countrySearch}".` : 'No countries are open for applications right now.'}</p>
          ) : (
            <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
              {shownCountries.map((c) => {
                const photo = countryPhoto(c);
                const on = selectedCountry?._id === c._id;
                return (
                  <button key={c._id} type="button" aria-pressed={on} onClick={() => handleCountrySelect(c)}
                    className={`overflow-hidden rounded-[22px] border-2 bg-white text-left transition-colors hover:border-brand-600 ${on ? 'border-brand-950' : 'border-slate-200'}`}>
                    <span className="flex aspect-[1/.66] items-center justify-center bg-slate-50">
                      {photo ? <img src={photo} alt="" loading="lazy" className="h-full w-full object-cover" /> : <img src={`https://flagcdn.com/w160/${c.flag}.png`} alt="" loading="lazy" className="w-20 rounded-md shadow" />}
                    </span>
                    <span className="flex items-center justify-between gap-2 px-4 py-3.5 text-lg font-bold">
                      <span className="truncate">{c.name}</span>{on ? <Check className="h-5 w-5 shrink-0" aria-hidden /> : <ChevronRight className="h-5 w-5 shrink-0 text-brand-600" aria-hidden />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {selectedCountry && <Button className="mt-8" onClick={() => setStep(2)}>Continue with {selectedCountry.name}<ChevronRight className="h-4 w-4" aria-hidden /></Button>}
        </section>
      )}

      {step === 2 && (
        <section>
          <button type="button" onClick={() => setStep(1)} className="mb-3 inline-flex min-h-[44px] items-center gap-1.5 font-semibold underline-offset-4 hover:underline"><ChevronLeft className="h-4 w-4" aria-hidden />All countries</button>
          <h1 className={H1}>{selectedCountry?.name}: choose your visa</h1>
          {loading ? (
            <CardGridSkeleton count={3} className="mt-7" cardClassName="h-60" />
          ) : visaTypes.length === 0 ? (
            <p className="mt-8 flex items-center gap-2 text-lg text-slate-500"><Globe className="h-5 w-5" aria-hidden />No visas are open for {selectedCountry?.name} right now. Please ask us.</p>
          ) : (
            <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visaTypes.map((v) => (
                <VisaCard key={v._id} visa={v} selected={selectedVisa?._id === v._id} adultPrice={adultRate(v)} childPrice={childRate(v)}
                  onClick={() => { if (selectedVisa?._id !== v._id) setDocSources({}); setSelectedVisa(v); setShowVisaOverview(true); }} />
              ))}
            </div>
          )}
        </section>
      )}

      {step === 3 && selectedCountry && (selectedVisa
        ? renderForm(selectedVisa, selectedCountry)
        : <CardGridSkeleton count={2} className="lg:grid-cols-2" cardClassName="h-72" />)}
    </div>
  );
}
