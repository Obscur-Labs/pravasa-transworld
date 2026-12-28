'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { LedgerDialog, Loaded } from '@/components/accounts/parts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { GROUPS } from '@/config/books';
import { getBooksLedgers } from '@/lib/api';
import { drCr, useLoad, type BooksLedger } from '@/lib/books';

export default function LedgersPage() {
  const load = useLoad<BooksLedger[]>(getBooksLedgers, []);
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const q = search.trim().toLowerCase();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between gap-2">
        <Input aria-label="Search" placeholder="Search a name" className="w-64" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Button onClick={() => setAdding(true)}><Plus className="mr-1.5 h-4 w-4" />Add a ledger</Button>
      </div>
      <Loaded from={load}>
        {(rows) => (
          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            {GROUPS.map((g) => {
              const list = rows.filter((x) => x.group === g.id && (!q || x.name.toLowerCase().includes(q)));
              return list.length > 0 && (
                <Card key={g.id} className="p-5">
                  <h2 className="text-sm font-semibold text-foreground">{g.name}</h2>
                  <ul className="mt-2 max-h-80 divide-y divide-border overflow-y-auto text-sm">
                    {list.map((x) => (
                      <li key={x.id}><Link href={`/accounts/ledgers/${x.id}`} className="flex justify-between gap-3 py-2 hover:underline"><span className="min-w-0 truncate">{x.name}</span><span className={`shrink-0 tabular-nums ${x.balance ? '' : 'text-muted-foreground'}`}>{x.balance ? drCr(x.balance) : '0'}</span></Link></li>
                    ))}
                  </ul>
                </Card>
              );
            })}
          </div>
        )}
      </Loaded>
      <LedgerDialog open={adding} onClose={() => setAdding(false)} onSaved={load.reload} />
    </div>
  );
}
