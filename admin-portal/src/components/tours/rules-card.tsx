'use client';
import { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { UnsavedBar, useUnsaved } from '@/components/shared/unsaved-bar';
import { toast } from '@/components/ui/use-toast';
import { getTourRules, saveTourRules } from '@/lib/api';
import type { TourRules } from '@/types';

const FIELDS: [Exclude<keyof TourRules, 'live'>, string, string][] = [
  ['payment', 'Payment', 'How much to pay, and when'],
  ['change', 'Changes', 'What happens when dates or people change'],
  ['cancel', 'Cancellation', 'What is returned, and until which day'],
  ['other', 'Other terms', 'Passport, insurance, delays'],
];
const EMPTY: TourRules = { live: false, payment: '', change: '', cancel: '', other: '' };

/** Payment and cancellation, written once and shown on every tour. */
export function RulesCard({ manage }: { manage: boolean }) {
  const [rules, setRules] = useState<TourRules | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const { dirty, markSaved, saved } = useUnsaved(rules);

  const take = ({ live, payment, change, cancel, other }: TourRules) => { const next = { live, payment, change, cancel, other }; setRules(next); markSaved(next); };
  const load = () => { setFailed(false); getTourRules().then((r) => take({ ...EMPTY, ...r.data.data })).catch(() => setFailed(true)); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, []);

  const save = async () => {
    setSaving(true);
    try {
      take((await saveTourRules(rules!)).data.data);
      toast({ title: 'Saved', variant: 'success' });
    } catch { toast({ title: 'Could not save', variant: 'destructive' }); } finally { setSaving(false); }
  };

  if (!rules) return failed ? <Button onClick={load}>Could not load. Try again</Button> : <Skeleton className="h-80" />;
  return (
    <>
      <Card>
        <CardContent className="space-y-5 p-5">
          <div className="flex items-center gap-3 text-sm font-medium">
            <Switch checked={rules.live} disabled={!manage} onChange={() => setRules({ ...rules, live: !rules.live })} label="Show this text on every tour" />Show this text on every tour
          </div>
          {FIELDS.map(([key, label, hint]) => (
            <label key={key} className="block text-sm font-medium">{label}
              <Textarea className="mt-1" rows={4} maxLength={2000} disabled={!manage} placeholder={hint} value={rules[key]} onChange={(e) => setRules({ ...rules, [key]: e.target.value })} />
            </label>
          ))}
        </CardContent>
      </Card>
      <UnsavedBar dirty={dirty && manage} saving={saving} onSave={save} onDiscard={() => setRules(saved())} />
    </>
  );
}
