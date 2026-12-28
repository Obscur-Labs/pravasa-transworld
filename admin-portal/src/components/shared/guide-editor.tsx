'use client';
import { useEffect, useState } from 'react';
import { Loader2, Pencil, Plus, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { getCountryGuide, updateCountryGuide } from '@/lib/api';
import { usePermissions } from '@/lib/usePermissions';
import type { CountryGuide } from '@/types';

type Part = keyof CountryGuide;
type Row = Record<string, string>;
// The two texts of a row in each part.
const PARTS: { part: Part; title: string; keys: [string, string]; labels: [string, string]; long: boolean; max: number }[] = [
  { part: 'rules', title: 'Rules before the trip', keys: ['title', 'text'], labels: ['Rule', 'What it means'], long: true, max: 12 },
  { part: 'places', title: 'Airports or cities', keys: ['code', 'name'], labels: ['Code (optional)', 'Place'], long: false, max: 20 },
  { part: 'faqs', title: 'Usual questions', keys: ['question', 'answer'], labels: ['Question', 'Answer'], long: true, max: 20 },
];
const rowsOf = (guide: CountryGuide, part: Part) => (part === 'places' ? guide.places.list : guide[part]) as unknown as Row[];

/** The guide customers see on a country's page. Each part shows our ready text until staff write their own. */
export function GuideEditor({ countryId }: { countryId: string }) {
  const canManage = usePermissions().can('countries', 'manage');
  const [data, setData] = useState<{ ready: CountryGuide; own: Partial<CountryGuide> } | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<Part | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [head, setHead] = useState({ title: '', note: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => { getCountryGuide(countryId).then((r) => setData(r.data.data)).catch(() => setFailed(true)); }, [countryId]);

  const start = (part: Part) => {
    const now = { ...data!.ready, ...data!.own };
    setRows(rowsOf(now, part).map((r) => ({ ...r })));
    setHead({ title: now.places.title, note: now.places.note });
    setEditing(part);
  };
  const save = async (part: Part, value: unknown) => {
    setSaving(true);
    try {
      const { own } = (await updateCountryGuide(countryId, part, value)).data.data;
      setData((d) => d && { ...d, own });
      setEditing(null);
      toast({ title: 'Saved', description: 'Customers see it now.', variant: 'success' });
    } catch (err) {
      toast({ title: (err as { response?: { data?: { message?: string } } }).response?.data?.message || 'Could not save', variant: 'destructive' });
    } finally { setSaving(false); }
  };

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-border bg-muted/40 px-5 py-3.5">
        <p className="text-xs font-bold uppercase tracking-wider text-foreground/80">Travel guide</p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">Written for every country already. Change a part if a rule is different now. Saves on its own.</p>
      </div>
      <CardContent className="grid gap-5 p-5">
        {!data && <p className="text-sm text-muted-foreground">{failed ? 'Could not load the guide. Please reload the page.' : 'Loading...'}</p>}
        {data && PARTS.map(({ part, title, keys, labels, long, max }) => {
          const own = data.own[part];
          const list = rowsOf({ ...data.ready, ...data.own }, part);
          const open = editing === part;
          return (
            <section key={part} aria-label={title} className="rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-foreground">{title}</h3>
                <Badge variant={own ? 'info' : 'secondary'}>{own ? 'Your text' : 'Ready text'}</Badge>
                {canManage && !open && (
                  <span className="ml-auto flex gap-2">
                    {own && <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => save(part, null)}>Use the ready text again</Button>}
                    <Button type="button" size="sm" variant="outline" disabled={!!editing} onClick={() => start(part)}><Pencil className="mr-1.5 h-3.5 w-3.5" />Edit</Button>
                  </span>
                )}
              </div>
              {!open && (
                <ul className="mt-3 grid gap-1.5 text-sm text-muted-foreground">
                  {list.length === 0 && <li>Nothing here, so customers do not see this part.</li>}
                  {list.map((r, i) => <li key={i}><b className="font-semibold text-foreground">{r[keys[0]]}</b> {r[keys[1]]}</li>)}
                </ul>
              )}
              {open && (
                <div className="mt-3 grid gap-3">
                  {part === 'places' && <Input aria-label="Title" placeholder="Title, such as Popular airports to land at" maxLength={80} value={head.title} onChange={(e) => setHead({ ...head, title: e.target.value })} />}
                  {rows.map((r, i) => {
                    const set = (k: string, v: string) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
                    return (
                      <div key={i} className="flex items-start gap-2">
                        <div className={long ? 'grid flex-1 gap-2' : 'grid flex-1 grid-cols-[110px_1fr] gap-2'}>
                          <Input aria-label={`${labels[0]} ${i + 1}`} placeholder={labels[0]} value={r[keys[0]] || ''} onChange={(e) => set(keys[0], e.target.value)} />
                          {long
                            ? <Textarea aria-label={`${labels[1]} ${i + 1}`} placeholder={labels[1]} rows={2} value={r[keys[1]] || ''} onChange={(e) => set(keys[1], e.target.value)} />
                            : <Input aria-label={`${labels[1]} ${i + 1}`} placeholder={labels[1]} value={r[keys[1]] || ''} onChange={(e) => set(keys[1], e.target.value)} />}
                        </div>
                        <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
                      </div>
                    );
                  })}
                  {rows.length < max && <Button type="button" variant="outline" onClick={() => setRows([...rows, {}])}><Plus className="mr-1.5 h-4 w-4" />Add</Button>}
                  {part === 'places' && <Textarea aria-label="Note" placeholder="Note below the list" rows={2} maxLength={300} value={head.note} onChange={(e) => setHead({ ...head, note: e.target.value })} />}
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" disabled={saving} onClick={() => setEditing(null)}>Cancel</Button>
                    <Button type="button" disabled={saving} onClick={() => save(part, part === 'places' ? { ...head, list: rows } : rows)}>{saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Save</Button>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}
