'use client';
import { useState } from 'react';
import { BookOpenText, Download } from 'lucide-react';
import { EntryTable, Loaded } from '@/components/accounts/parts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { TYPES } from '@/config/books';
import { getBooksEntries } from '@/lib/api';
import { istToday, saveCsv, useLoad, type BooksRow } from '@/lib/books';

export default function DayBookPage() {
  const [month, setMonth] = useState(() => istToday().slice(0, 7));
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const load = useLoad<BooksRow[]>(() => getBooksEntries(month), [month]);
  const q = search.trim().toLowerCase();
  const rows = (load.data || []).filter((x) => (!type || x.type === type) && (!q || [x.no, x.ref, x.party, x.note].some((y) => y.toLowerCase().includes(q))));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Input type="month" aria-label="Month" className="w-44" max={istToday().slice(0, 7)} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <NativeSelect aria-label="Kind" className="w-auto" value={type} onChange={(e) => setType(e.target.value)}><option value="">Every kind</option>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect>
        <Input aria-label="Search" placeholder="Number, name or note" className="w-56" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Button variant="outline" disabled={!rows.length} onClick={() => saveCsv(`day-book-${month}`, [
          ['Date', 'Number', 'Kind', 'Name', 'Reference', 'Note', 'Amount', 'By', 'Cancelled'], ...rows.map((x) => [x.date, x.no, TYPES[x.type], x.party, x.ref, x.note, x.total / 100, x.by, x.cancelled]),
        ])}><Download className="mr-2 h-4 w-4" />Download for Excel</Button>
      </div>
      <Loaded from={load}>
        {() => <Card className="overflow-hidden">{rows.length ? <EntryTable rows={rows} /> : <EmptyState icon={BookOpenText} title="No entries here" description="Pick another month or kind." />}</Card>}
      </Loaded>
    </div>
  );
}
