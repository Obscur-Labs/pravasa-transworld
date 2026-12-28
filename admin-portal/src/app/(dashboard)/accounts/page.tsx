'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { Banknote, FileText, Landmark, Percent, Plus, TrendingUp, Wallet } from 'lucide-react';
import { EntryTable, useBooks } from '@/components/accounts/parts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { StatTile } from '@/components/ui/stat-tile';
import { rs } from '@/lib/books';
import { usePermissions } from '@/lib/usePermissions';

const big = (paise: number) => <span className="whitespace-nowrap text-lg sm:text-xl">{rs(paise)}</span>;

function Owing({ title, empty, rows }: { title: string; empty: string; rows: { id: string; name: string; amount: number }[] }) {
  return (
    <Card className="p-5">
      <div className="flex justify-between gap-3 font-semibold text-foreground"><h2>{title}</h2><span className="tabular-nums">{rs(rows.reduce((all, x) => all + x.amount, 0))}</span></div>
      {rows.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">{empty}</p> : (
        <ul className="mt-3 max-h-72 divide-y divide-border overflow-y-auto text-sm">
          {rows.map((x) => <li key={x.id}><Link href={`/accounts/ledgers/${x.id}`} className="flex justify-between gap-3 py-2 hover:underline"><span className="truncate">{x.name}</span><span className="tabular-nums">{rs(x.amount)}</span></Link></li>)}
        </ul>
      )}
    </Card>
  );
}

export default function AccountsPage() {
  const { overview: o, reload } = useBooks();
  const { isSuperAdmin } = usePermissions();
  // Other tabs change the figures, so coming back counts them again.
  useEffect(() => { reload(); }, [reload]);
  return (
    <div className="space-y-6">
      {!o.company.gstin && (
        <p className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
          Your GSTIN is not written yet, so an invoice cannot have GST. {isSuperAdmin ? <Link href="/accounts/setup" className="font-semibold underline">Add it in Setup</Link> : 'Ask an admin to add it in Setup.'}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button asChild><Link href="/accounts/bill"><Plus className="mr-1.5 h-4 w-4" />Supplier bill</Link></Button>
        <Button asChild variant="outline"><Link href="/accounts/invoice"><FileText className="mr-1.5 h-4 w-4" />Invoice</Link></Button>
        <Button asChild variant="outline"><Link href="/accounts/money"><Banknote className="mr-1.5 h-4 w-4" />Money in or out</Link></Button>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatTile label="In the bank" value={big(o.bank)} icon={Landmark} tone="text-primary bg-primary/10" />
        <StatTile label="Cash" value={big(o.cash)} icon={Wallet} tone="text-success bg-success/10" />
        <StatTile label="Invoiced this month, without GST" value={big(o.sales)} icon={FileText} tone="text-info bg-info/10" />
        <StatTile label="Profit this month" value={big(o.profit)} icon={TrendingUp} tone={o.profit < 0 ? 'text-destructive bg-destructive/10' : 'text-success bg-success/10'} />
        <StatTile label={o.gst < 0 ? 'GST to get back' : 'GST to pay'} value={big(Math.abs(o.gst))} icon={Percent} tone="text-warning bg-warning/10" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Owing title="Customers owe us" empty="Nobody owes us. A customer shows here once an invoice is more than what they paid." rows={o.toGet} />
        <Owing title="We owe suppliers" empty="No supplier is waiting for money." rows={o.toPay} />
      </div>
      {o.loose > 0 && <p className="text-sm text-muted-foreground">{o.loose} supplier bill{o.loose === 1 ? ' has a line' : 's have lines'} without an application or booking, so they are not in the profit by file.</p>}
      <Card className="overflow-hidden">
        <h2 className="border-b border-border p-5 font-semibold text-foreground">Last entries</h2>
        {o.recent.length ? <EntryTable rows={o.recent} /> : <p className="p-8 text-center text-sm text-muted-foreground">Nothing here yet. The first payment or bill shows here.</p>}
      </Card>
    </div>
  );
}
