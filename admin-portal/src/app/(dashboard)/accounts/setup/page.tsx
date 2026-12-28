'use client';
import { useState } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { Field, useBooks } from '@/components/accounts/parts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/use-toast';
import { RATES } from '@/config/books';
import { addBooksCompany, updateBooksCompany } from '@/lib/api';
import { istToday, messageOf } from '@/lib/books';
import { usePermissions } from '@/lib/usePermissions';

export default function SetupPage() {
  const { overview: { company }, reload } = useBooks();
  const { isSuperAdmin } = usePermissions();
  const [form, setForm] = useState(company);
  const [next, setNext] = useState({ name: '', gstin: '', address: '', prefix: '' });
  const [busy, setBusy] = useState(false);
  if (!isSuperAdmin) return <EmptyState icon={Lock} title="Only an admin can change the setup" />;

  const run = async (work: () => Promise<{ data: { message?: string } }>) => {
    setBusy(true);
    try {
      toast({ title: (await work()).data.message, variant: 'success' });
      reload();
    } catch (err) {
      toast({ title: 'Could not save', description: messageOf(err), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };
  const rate = (key: 'service' | 'tour', label: string) => (
    <Field label={label}><NativeSelect value={form.rates[key]} onChange={(e) => setForm({ ...form, rates: { ...form.rates, [key]: Number(e.target.value) } })}>{RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</NativeSelect></Field>
  );

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Card>
        <form className="grid gap-4 p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run(() => updateBooksCompany(form)); }}>
          <h2 className="font-semibold text-foreground sm:col-span-2">{company.name}</h2>
          <Field label="Company name, as on the GST papers"><Input maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="GSTIN"><Input className="font-mono uppercase" maxLength={15} value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} /></Field>
          <Field label="Address on invoices" className="sm:col-span-2"><Input maxLength={300} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          <Field label="Letters before every number"><Input className="font-mono uppercase" maxLength={3} value={form.prefix} onChange={(e) => setForm({ ...form, prefix: e.target.value })} /></Field>
          {rate('service', 'Usual GST on a service charge')}
          {rate('tour', 'Usual GST on a tour')}
          <Field label="TCS on a tour outside India, %"><Input type="number" min={0} max={30} value={form.rates.tcs} onChange={(e) => setForm({ ...form, rates: { ...form.rates, tcs: Number(e.target.value) } })} /></Field>
          <div>
            <Field label="Locked until"><Input type="date" max={istToday()} value={form.lockedTill} onChange={(e) => setForm({ ...form, lockedTill: e.target.value })} /></Field>
            <p className="mt-1 text-xs text-muted-foreground">After a GST return is filed, lock its month. Nobody can then add or cancel an entry in it.</p>
          </div>
          <div className="flex items-start gap-3 rounded-xl border border-border p-3 sm:col-span-2">
            <Switch checked={form.team} label="Open for the Accounts role" onChange={() => setForm({ ...form, team: !form.team })} />
            <div><p className="text-sm font-medium text-foreground">Open for the Accounts role</p><p className="text-xs text-muted-foreground">They then see supplier prices and the profit of this company. Off means only admins.</p></div>
          </div>
          <div className="sm:col-span-2"><Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Save setup</Button></div>
        </form>
      </Card>
      <Card>
        <form className="space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); run(() => addBooksCompany(next)); }}>
          <div><h2 className="font-semibold text-foreground">Another company</h2><p className="text-xs text-muted-foreground">It gets accounts of its own. Payments of the portal keep going to the first company.</p></div>
          <Field label="Name"><Input maxLength={100} value={next.name} onChange={(e) => setNext({ ...next, name: e.target.value })} /></Field>
          <Field label="GSTIN, if it has one"><Input className="font-mono uppercase" maxLength={15} value={next.gstin} onChange={(e) => setNext({ ...next, gstin: e.target.value })} /></Field>
          <Field label="Letters before every number"><Input className="font-mono uppercase" maxLength={3} value={next.prefix} onChange={(e) => setNext({ ...next, prefix: e.target.value })} /></Field>
          <Button type="submit" variant="outline" disabled={busy || !next.name.trim() || !next.prefix.trim()}>Add company</Button>
        </form>
      </Card>
    </div>
  );
}
