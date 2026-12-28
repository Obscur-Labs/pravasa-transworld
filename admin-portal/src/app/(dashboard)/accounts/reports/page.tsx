'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { Loaded, Span } from '@/components/accounts/parts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { yearStart } from '@/config/books';
import { getBooksStatements } from '@/lib/api';
import { istToday, rs, saveCsv, showDay, useLoad, type BooksReports, type NamedAmount } from '@/lib/books';

const add = (rows: NamedAmount[]) => rows.reduce((all, x) => all + x.amount, 0);
function Part({ title, rows }: { title: string; rows: NamedAmount[] }) {
  return (
    <section>
      <h3 className="flex justify-between gap-3 border-b border-border pb-1.5 text-sm font-semibold text-foreground"><span>{title}</span><span className="tabular-nums">{rs(add(rows))}</span></h3>
      <ul className="py-1.5 text-sm">
        {rows.map((x) => <li key={x.id}><Link href={`/accounts/ledgers/${x.id}`} className="flex justify-between gap-3 py-1 text-muted-foreground hover:underline"><span>{x.name}</span><span className="shrink-0 tabular-nums">{rs(x.amount)}</span></Link></li>)}
      </ul>
    </section>
  );
}
const Sum = ({ label, value }: { label: string; value: number }) => (
  <p className="flex justify-between gap-3 rounded-lg bg-muted px-3 py-2 font-semibold text-foreground"><span>{label}</span><span className={`tabular-nums ${value < 0 ? 'text-destructive' : ''}`}>{rs(value)}</span></p>
);
const lines = (title: string, rows: NamedAmount[]) => [[title, add(rows) / 100], ...rows.map((x) => [`  ${x.name}`, x.amount / 100]), []] as (string | number)[][];

export default function ReportsPage() {
  const [span, setSpan] = useState(() => ({ from: yearStart(istToday()), to: istToday() }));
  const load = useLoad<BooksReports>(() => getBooksStatements(span), [span]);
  return (
    <div className="space-y-4">
      <Span value={span} onValue={setSpan} />
      <Loaded from={load}>
        {({ profit: p, balance: b, trial }) => (
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Card className="space-y-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <div><h2 className="font-semibold text-foreground">Profit and loss</h2><p className="text-xs text-muted-foreground">{showDay(span.from)} to {showDay(span.to)}. Sales count when the invoice is made.</p></div>
                <Button size="sm" variant="outline" onClick={() => saveCsv(`profit-and-loss-${span.to}`, [...lines('Sales', p.sales), ...lines('Cost of trips', p.costs), ['Profit on trips', p.gross / 100], [], ...lines('Other income', p.income), ...lines('Office expenses', p.expenses), ['Profit', p.net / 100]])}><Download className="mr-1.5 h-4 w-4" />Excel</Button>
              </div>
              <Part title="Sales" rows={p.sales} /><Part title="Cost of trips" rows={p.costs} /><Sum label="Profit on trips" value={p.gross} />
              <Part title="Other income" rows={p.income} /><Part title="Office expenses" rows={p.expenses} /><Sum label="Profit" value={p.net} />
            </Card>
            <div className="space-y-5">
              <Card className="space-y-3 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div><h2 className="font-semibold text-foreground">Balance sheet</h2><p className="text-xs text-muted-foreground">On {showDay(span.to)}</p></div>
                  <Button size="sm" variant="outline" onClick={() => saveCsv(`balance-sheet-${span.to}`, [...lines('What we have', b.assets), ...lines('What we owe', b.owed), ['Profit until now', b.profit / 100], ...(b.opening ? [['Difference in opening balances', b.opening / 100]] : []), ['Total', b.owedTotal / 100]])}><Download className="mr-1.5 h-4 w-4" />Excel</Button>
                </div>
                <Part title="What we have" rows={b.assets} /><Sum label="Total" value={b.assetsTotal} />
                <Part title="What we owe" rows={b.owed} />
                <p className="flex justify-between gap-3 text-sm"><span>Profit until now</span><span className="tabular-nums">{rs(b.profit)}</span></p>
                {b.opening !== 0 && <p className="flex justify-between gap-3 text-sm text-warning"><span>Difference in opening balances: something is missing in the ledgers</span><span className="tabular-nums">{rs(b.opening)}</span></p>}
                <Sum label="Total" value={b.owedTotal} />
              </Card>
              <Card className="p-5">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2 className="font-semibold text-foreground">Trial balance</h2>
                  <Button size="sm" variant="outline" onClick={() => saveCsv(`trial-balance-${span.to}`, [['Ledger', 'Group', 'Debit', 'Credit'], ...trial.map((x) => [x.name, x.group, Math.max(0, x.amount) / 100, Math.max(0, -x.amount) / 100])])}><Download className="mr-1.5 h-4 w-4" />Excel</Button>
                </div>
                <div className="max-h-96 overflow-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted-foreground"><tr><th className="pb-2 font-medium">Ledger</th><th className="pb-2 text-right font-medium">Debit</th><th className="pb-2 text-right font-medium">Credit</th></tr></thead>
                    <tbody className="divide-y divide-border">
                      {trial.map((x) => <tr key={x.id}><td className="py-1.5 pr-3">{x.name}</td><td className="text-right tabular-nums">{x.amount > 0 && rs(x.amount)}</td><td className="pl-3 text-right tabular-nums">{x.amount < 0 && rs(-x.amount)}</td></tr>)}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          </div>
        )}
      </Loaded>
    </div>
  );
}
