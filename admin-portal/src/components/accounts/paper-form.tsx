'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus, X } from 'lucide-react';
import { Amount, Field, LedgerDialog, LedgerSelect, StateSelect, useBooks } from '@/components/accounts/parts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { toast } from '@/components/ui/use-toast';
import { KINDS, RATES, STATES, count, fits, type EntryType, type KindId } from '@/config/books';
import { addBooksEntry, addBooksPaper, getBooksDraft } from '@/lib/api';
import { istToday, messageOf, rs, toPaise, toRupees, type BooksDraft, type BooksForm, type BooksLedger } from '@/lib/books';

interface Line { id: number; kind: KindId; text: string; amount: string; rate: number; claim: boolean; file: string }
let lastLine = 0;
const line = (x: Partial<Line> = {}): Line => ({ id: ++lastLine, kind: 'fare', text: '', amount: '', rate: 0, claim: true, file: '', ...x });

/** A supplier bill, an invoice of ours, or a credit note of one of them. */
export function PaperForm({ ours, form, firstFile }: { ours: boolean; form: BooksForm; firstFile: string }) {
  const router = useRouter();
  const { reload } = useBooks();
  const { company, files } = form;
  // The same form sent twice is saved once.
  const [formId] = useState(() => crypto.randomUUID());
  const [ledgers, setLedgers] = useState(form.ledgers);
  const [back, setBack] = useState(false);
  const [party, setParty] = useState('');
  const [file, setFile] = useState(firstFile);
  const [draft, setDraft] = useState<BooksDraft | null>(null);
  const [state, setState] = useState('');
  const [head, setHead] = useState({ date: istToday(), ref: '', refDate: '', note: '' });
  const [lines, setLines] = useState<Line[]>(() => [line({ file: ours ? '' : firstFile })]);
  const [sums, setSums] = useState({ discount: '', commission: '', tds: '', total: '' });
  const [tcs, setTcs] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState('');
  const paper = useRef<HTMLInputElement>(null);

  const type: EntryType = ours ? (back ? 'credit' : 'invoice') : back ? 'billback' : 'bill';
  const who = ledgers.find((x) => x.id === party);
  const place = (ours && state) || who?.state || company.state;
  const inter = place !== company.state;
  const taxed = (x: Line) => x.kind !== 'fare' && x.rate > 0;
  const mayClaim = !ours && !!who?.gstin;
  const counted = useMemo(() => count({
    type, total: toPaise(sums.total), discount: toPaise(sums.discount), commission: toPaise(sums.commission), tds: toPaise(sums.tds), tcsRate: tcs ? company.rates.tcs : 0,
    items: lines.map((x) => ({ kind: x.kind, amount: toPaise(x.amount), rate: x.kind === 'fare' ? 0 : x.rate, claim: x.claim })),
  }, inter), [type, sums, tcs, company.rates.tcs, lines, inter]);
  const about = (no: string) => { const f = files.find((x) => x.no === no.trim().toUpperCase()); return f ? [f.name, f.about].filter(Boolean).join(', ') : ''; };

  const change = (id: number, x: Partial<Line>) => setLines((all) => all.map((y) => (y.id === id ? { ...y, ...x } : y)));
  const pickKind = (x: Line, kind: KindId) => change(x.id, { kind, rate: kind === 'fare' ? 0 : x.rate || (kind === 'tour' ? company.rates.tour : company.rates.service) });

  /** Fills the lines from the price the customer agreed to. */
  const fill = async (no: string) => {
    if (!no.trim()) return;
    setBusy('fill');
    try {
      const d: BooksDraft = (await getBooksDraft(no.trim())).data.data;
      setDraft(d);
      setFile(d.no);
      setState(d.state);
      setLines(d.items.length ? d.items.map((x) => line({ ...x, amount: toRupees(x.amount), file: d.no })) : [line({ file: d.no })]);
    } catch (err) {
      setDraft(null);
      toast({ title: 'Could not find it', description: messageOf(err), variant: 'destructive' });
    } finally {
      setBusy('');
    }
  };

  // Opened from an application, so it is filled in at once.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (ours) fill(firstFile); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('save');
    const chosen = paper.current?.files?.[0];
    try {
      const r = await addBooksEntry({
        form: formId, type, ...head, party, file: ours ? draft?.no || '' : '', state: ours ? state : '', tcs, seen: counted.total,
        total: toPaise(sums.total), discount: toPaise(sums.discount), commission: toPaise(sums.commission), tds: toPaise(sums.tds),
        items: lines.map((x) => ({ kind: x.kind, text: x.text, amount: toPaise(x.amount), rate: x.kind === 'fare' ? 0 : x.rate, claim: taxed(x) && mayClaim && x.claim, file: x.file })),
      });
      toast({ title: r.data.message, variant: 'success' });
      if (chosen) await addBooksPaper(r.data.data.id, chosen).catch((err) => toast({ title: 'The entry is saved, but not its file', description: messageOf(err), variant: 'destructive' }));
      reload();
      router.push(`/accounts/entries/${r.data.data.id}`);
    } catch (err) {
      toast({ title: 'Could not save', description: messageOf(err), variant: 'destructive' });
      setBusy('');
    }
  };

  const off = counted.exact - toPaise(sums.total);
  const ready = (ours ? draft || party : party) && (ours || head.ref.trim()) && lines.every((x) => x.text.trim() && toPaise(x.amount) > 0) && (ours ? counted.total > 0 : fits(counted) && counted.total > 0);
  const row = (label: string, value: number) => value !== 0 && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="tabular-nums">{rs(value)}</dd></div>;

  return (
    <form onSubmit={save} className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <datalist id="books-files">{files.map((x) => <option key={x.no} value={x.no}>{[x.name, x.about].filter(Boolean).join(', ')}</option>)}</datalist>
      <div className="min-w-0 space-y-5">
        <Card className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Kind">
            <NativeSelect value={back ? 'back' : ''} onChange={(e) => setBack(!!e.target.value)}>
              <option value="">{ours ? 'Invoice' : 'Supplier bill'}</option><option value="back">{ours ? 'Credit note, takes back an invoice' : 'Credit note from the supplier'}</option>
            </NativeSelect>
          </Field>
          <Field label="Date of the entry"><Input type="date" max={istToday()} value={head.date} onChange={(e) => setHead({ ...head, date: e.target.value })} /></Field>
          {ours ? (
            <>
              <div>
                <Field label="Application or booking">
                  <span className="flex gap-2">
                    <Input list="books-files" className="font-mono uppercase" placeholder="PRS-" value={file} onChange={(e) => { setFile(e.target.value); setDraft(null); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); fill(file); } }} />
                    <Button type="button" variant="outline" disabled={!file.trim() || !!busy} onClick={() => fill(file)}>{busy === 'fill' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Fill in'}</Button>
                  </span>
                </Field>
                <p className="mt-1 text-xs text-muted-foreground">{draft ? `${draft.customer}, ${draft.about}, price ${rs(draft.price)}` : about(file)}</p>
              </div>
              {!draft && <Field label="Or a customer, without one"><LedgerSelect ledgers={ledgers} groups={['clients']} value={party} onValue={setParty} /></Field>}
              <Field label="Place of supply, the state of the customer"><StateSelect value={state} onValue={setState} empty={`Not known, use ${STATES[who?.state || company.state]}`} /></Field>
              {back && <Field label="Number of the invoice it takes back"><Input className="font-mono" maxLength={40} value={head.ref} onChange={(e) => setHead({ ...head, ref: e.target.value })} /></Field>}
            </>
          ) : (
            <>
              <Field label="Supplier">
                <span className="flex gap-2"><LedgerSelect ledgers={ledgers} groups={['suppliers']} value={party} onValue={setParty} /><Button type="button" variant="outline" aria-label="Add a supplier" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /></Button></span>
              </Field>
              <Field label="Number on the bill"><Input maxLength={40} value={head.ref} onChange={(e) => setHead({ ...head, ref: e.target.value })} /></Field>
              <Field label="Date on the bill"><Input type="date" max={head.date} value={head.refDate} onChange={(e) => setHead({ ...head, refDate: e.target.value })} /></Field>
              <Field label="The bill as PDF or photo"><Input ref={paper} type="file" accept=".pdf,image/*" /></Field>
            </>
          )}
        </Card>

        {draft && draft.invoices.length > 0 && !back && <p className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-warning">There is already an invoice for {draft.no}: {draft.invoices.join(', ')}.</p>}

        <Card className="p-5">
          <h2 className="font-semibold text-foreground">Lines, without GST</h2>
          <p className="text-xs text-muted-foreground">A fare or a visa fee has no GST of ours. Write the service charge on its own line.</p>
          <ul className="mt-4 space-y-4">
            {lines.map((x, i) => (
              <li key={x.id} className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-6">
                <Field label="Kind" className="sm:col-span-2"><NativeSelect value={x.kind} onChange={(e) => pickKind(x, e.target.value as KindId)}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</NativeSelect></Field>
                <Field label="Text" className="sm:col-span-4"><Input maxLength={200} value={x.text} onChange={(e) => change(x.id, { text: e.target.value })} /></Field>
                <Field label="Amount, ₹" className="sm:col-span-2"><Amount value={x.amount} onValue={(amount) => change(x.id, { amount })} /></Field>
                <Field label="GST"><NativeSelect value={x.kind === 'fare' ? 0 : x.rate} disabled={x.kind === 'fare'} onChange={(e) => change(x.id, { rate: Number(e.target.value) })}>{RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</NativeSelect></Field>
                <Field label="Application or booking" className="sm:col-span-2"><Input list="books-files" className="font-mono uppercase" value={x.file} title={about(x.file)} onChange={(e) => change(x.id, { file: e.target.value })} /></Field>
                <div className="flex items-end justify-end"><Button type="button" variant="ghost" size="icon" aria-label={`Remove line ${i + 1}`} disabled={lines.length === 1} onClick={() => setLines(lines.filter((y) => y.id !== x.id))}><X className="h-4 w-4" /></Button></div>
                {taxed(x) && !ours && (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground sm:col-span-6">
                    <input type="checkbox" checked={mayClaim && x.claim} disabled={!mayClaim} onChange={(e) => change(x.id, { claim: e.target.checked })} />
                    {mayClaim || !who ? 'We take this GST back. Ask the accountant if you are not sure.' : 'This supplier has no GSTIN, so the bill cannot have GST.'}
                  </label>
                )}
              </li>
            ))}
          </ul>
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setLines([...lines, line({ file: lines.at(-1)?.file })])}><Plus className="mr-1.5 h-4 w-4" />Add a line</Button>
        </Card>
      </div>

      <Card className="space-y-4 p-5 lg:sticky lg:top-4">
        {!ours && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Discount, ₹"><Amount value={sums.discount} onValue={(discount) => setSums({ ...sums, discount })} /></Field>
            <Field label="Commission, ₹"><Amount value={sums.commission} onValue={(commission) => setSums({ ...sums, commission })} /></Field>
            <Field label="TDS they cut, ₹"><Amount value={sums.tds} onValue={(tds) => setSums({ ...sums, tds })} /></Field>
            <Field label="Total on the bill, ₹"><Amount value={sums.total} onValue={(total) => setSums({ ...sums, total })} /></Field>
          </div>
        )}
        {ours && company.rates.tcs > 0 && lines.some((x) => x.kind === 'tour') && (
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5" checked={tcs} onChange={(e) => setTcs(e.target.checked)} />Add {company.rates.tcs}% TCS, for a tour outside India</label>
        )}
        <dl className="space-y-1.5 text-sm">
          {row('Without GST', counted.base)}{row('IGST', counted.igst)}{row('CGST', counted.cgst)}{row('SGST', counted.sgst)}{row('TCS', counted.tcs)}
          {row('Discount', -counted.discount)}{row('Commission', -counted.commission)}{row('TDS', counted.tds)}
          {ours && row('Rounding', counted.round)}
          <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2 font-semibold"><dt>{ours ? 'Total' : 'Lines add up to'}</dt><dd className="text-xl tabular-nums">{rs(ours ? counted.total : counted.exact)}</dd></div>
        </dl>
        {!ours && toPaise(sums.total) > 0 && !fits(counted) && <p className="text-sm text-destructive">{rs(Math.abs(off))} {off > 0 ? 'too much' : 'missing'} in the lines.</p>}
        {ours && draft && !back && counted.total !== draft.price && <p className="text-sm text-warning">The customer agreed to {rs(draft.price)}.</p>}
        <Field label="Note"><Input maxLength={300} value={head.note} onChange={(e) => setHead({ ...head, note: e.target.value })} /></Field>
        <Button type="submit" className="w-full" disabled={!ready || !!busy}>{busy === 'save' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Save</Button>
        <p className="text-xs text-muted-foreground">An entry cannot be changed after saving. An admin can cancel it, then you write it again.</p>
      </Card>
      <LedgerDialog open={adding} group="suppliers" onClose={() => setAdding(false)} onSaved={(x: BooksLedger) => { setLedgers([...ledgers, x].sort((a, b) => a.name.localeCompare(b.name))); setParty(x.id); }} />
    </form>
  );
}
