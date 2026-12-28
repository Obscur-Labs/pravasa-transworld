'use client';
import { useEffect, useState } from 'react';
import { ArrowRight, Check, Copy, Download, FileText, Loader2, PencilLine, X } from 'lucide-react';
import VisaDownloads from '@/components/visa/VisaDownloads';
import { toast } from '@/components/ui/use-toast';
import { downloadVisaSummaryPdf } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { useVisaConfigLabels } from '@/lib/useVisaConfigLabels';
import { mergeFormItems } from '@/types';
import type { Country, VisaType } from '@/types';

const JURISDICTION_LABELS: Record<string, string> = { 'pan-india': 'Pan India', mumbai: 'Mumbai', delhi: 'Delhi' };

/** Everything about one visa before starting: facts, what it asks for, downloads. */
export default function VisaOverviewModal({
  country, visa, isCorporate, adultRate, childRate, onClose, onContinue,
}: {
  country: Country;
  visa: VisaType;
  isCorporate: boolean;
  adultRate: number;
  childRate: number;
  onClose: () => void;
  onContinue: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [visible, setVisible] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const { labelFor } = useVisaConfigLabels();

  const overviewItems = mergeFormItems(visa.formFields || [], visa.documentRequirements);

  const fullText = (() => {
    const lines: string[] = [];
    lines.push(`${visa.name}, ${country.name}`);
    lines.push('');
    lines.push('VISA DETAILS');
    lines.push(`- Adult Price: ${formatCurrency(adultRate)} (incl. 18% GST)`);
    if (childRate > 0) lines.push(`- Child Price: ${formatCurrency(childRate)} (incl. 18% GST)`);
    if (visa.processingTime) lines.push(`- Processing Time: ${visa.processingTime}`);
    if (visa.validity) lines.push(`- Validity: ${visa.validity}`);
    const items = mergeFormItems(visa.formFields || [], visa.documentRequirements || []);
    if (items.length) {
      lines.push('');
      lines.push('INFORMATION REQUIRED');
      items.forEach((item) => {
        const isDoc = item.kind === 'document';
        const name = isDoc ? item.doc.name : (item.field.label || item.field.fieldName);
        const required = isDoc ? item.doc.required : item.field.required;
        const applicantType = isDoc ? item.doc.applicantType : item.field.applicantType;
        const applies = applicantType === 'child' ? ' [children only]' : applicantType === 'both' ? ' [all travellers]' : '';
        lines.push(`- ${name} (${isDoc ? 'upload' : 'answer'}, ${required ? 'required' : 'optional'})${applies}`);
      });
    }
    if (visa.additionalNotes?.trim()) {
      lines.push('');
      lines.push('ADDITIONAL NOTES');
      lines.push(visa.additionalNotes.trim());
    }
    return lines.join('\n');
  })();

  useEffect(() => {
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, []);

  const handleClose = () => { setVisible(false); setTimeout(onClose, 300); };
  const handleContinue = () => { setVisible(false); setTimeout(onContinue, 300); };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      toast({ title: 'Copied', description: 'Full visa details copied to clipboard.', variant: 'success' });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: 'Error', description: 'Failed to copy to clipboard.', variant: 'destructive' });
    }
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      const response = await downloadVisaSummaryPdf(visa._id);
      const url = URL.createObjectURL(response.data as Blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `visa-details-${visa.name.replace(/\s+/g, '-')}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      toast({ title: 'Error', description: 'Failed to generate the PDF.', variant: 'destructive' });
    } finally {
      setDownloadingPdf(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') handleClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const facts = [
    ['Visa', labelFor('visaSubType', visa.visaSubType)],
    ['Purpose', labelFor('visaCategory', visa.visaCategory)],
    ['Ready in', visa.processingTime],
    ['Stay', visa.stayDuration],
    ['Valid', visa.validity],
    ['Entry', visa.entry?.map((e) => labelFor('entryType', e)).join(' / ')],
    ['Applies to', visa.jurisdiction && (JURISDICTION_LABELS[visa.jurisdiction] || visa.jurisdiction)],
  ].filter(([, value]) => value);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:px-4">
      <div onClick={handleClose} className="absolute inset-0 bg-brand-950/60 transition-opacity duration-300" style={{ opacity: visible ? 1 : 0 }} />
      <div role="dialog" aria-modal="true" aria-labelledby="visa-overview"
        className="relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white transition-all duration-300 ease-out sm:max-h-[88vh] sm:max-w-xl sm:rounded-3xl"
        style={{ transform: visible ? 'none' : 'translateY(40px)', opacity: visible ? 1 : 0 }}>
        <div className="flex items-start justify-between gap-4 px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
          <div>
            <p className="flex items-center gap-2 text-slate-500">
              <img src={`https://flagcdn.com/w40/${country.flag}.png`} alt="" className="h-4 w-6 rounded-sm object-cover" />{country.name}
            </p>
            <h2 id="visa-overview" className="mt-0.5 text-[26px] font-extrabold leading-tight">{visa.name}</h2>
          </div>
          <button type="button" autoFocus onClick={handleClose} aria-label="Close" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-slate-50 hover:bg-slate-200"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 pb-6 sm:px-7">
          <dl>
            {facts.map(([name, value]) => (
              <div key={name} className="flex justify-between gap-6 border-b border-slate-200 py-2.5"><dt className="text-slate-500">{name}</dt><dd className="text-right font-bold">{value}</dd></div>
            ))}
          </dl>

          {overviewItems.length > 0 && (
            <section>
              <h3 className="text-lg font-bold">What you need</h3>
              <ul className="mt-2 divide-y divide-slate-200">
                {overviewItems.map((item) => {
                  const isDoc = item.kind === 'document';
                  const { applicantType, required } = isDoc ? item.doc : item.field;
                  const name = isDoc ? item.doc.name : (item.field.label || item.field.fieldName);
                  const notes = [isDoc ? 'File' : 'Question', required ? '' : 'if you have it', applicantType === 'child' ? 'children only' : applicantType === 'both' ? 'all travellers' : ''].filter(Boolean).join(', ');
                  return (
                    <li key={`${item.kind}:${(isDoc ? item.doc._id : item.field._id) || name}`} className="flex items-start gap-3 py-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-50">{isDoc ? <FileText className="h-5 w-5" aria-hidden /> : <PencilLine className="h-5 w-5" aria-hidden />}</span>
                      <span className="min-w-0"><b className="block">{name}</b><span className="text-[15px] text-slate-500">{notes}{isDoc && item.doc.description ? `. ${item.doc.description}` : ''}</span></span>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-3 flex flex-wrap gap-3">
                <button type="button" onClick={handleDownloadPdf} disabled={downloadingPdf} className="btn-key btn-key-line btn-key-sm">{downloadingPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" aria-hidden />}Download list</button>
                <button type="button" onClick={handleCopy} className="btn-key btn-key-line btn-key-sm">{copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}{copied ? 'Copied' : 'Copy list'}</button>
              </div>
            </section>
          )}

          {visa.downloads && visa.downloads.length > 0 && <VisaDownloads downloads={visa.downloads} />}

          {visa.additionalNotes?.trim() && (
            <section className="rounded-[18px] bg-amber-50 p-4">
              <h3 className="font-bold">Good to know</h3>
              <p className="mt-1 whitespace-pre-line text-slate-600">{visa.additionalNotes}</p>
            </section>
          )}
        </div>

        <div className="border-t border-slate-200 px-5 py-4 sm:px-7">
          <p className="mb-3 flex items-baseline justify-between gap-3">
            <span className="text-slate-500">Per adult{isCorporate ? ', corporate price' : ''}{childRate > 0 ? `. Child ${formatCurrency(childRate)}` : ''}</span>
            <b className="text-2xl font-extrabold tracking-tight">{formatCurrency(adultRate)}</b>
          </p>
          <button type="button" onClick={handleContinue} className="btn-key w-full">Start this visa<ArrowRight className="h-5 w-5" aria-hidden /></button>
        </div>
      </div>
    </div>
  );
}
