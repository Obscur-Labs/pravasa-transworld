import { CheckCircle2, FolderOpen, IndianRupee, MessageSquare, TrendingUp, Wallet } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { StatTile } from '@/components/ui/stat-tile';
import { formatCurrency, formatNumber } from '@/lib/utils';

interface Tally { label: string; count: number; amount: number }
interface WorkReport {
  taken: number; returned: number; due: number; opened: number; delivered: number; inquiries: number; won: number;
  profit: { files: number; without: number; value: number; cost: number; profit: number } | null;
  byService: Tally[]; byStaff: Tally[]; byMethod: Tally[]; bySource: Tally[];
}

function Bars({ title, note, rows, money = true }: { title: string; note: string; rows: Tally[]; money?: boolean }) {
  const top = Math.max(1, ...rows.map((r) => (money ? r.amount : r.count)));
  return (
    <Card className="p-5">
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      <p className="text-xs text-muted-foreground">{note}</p>
      {rows.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Nothing in this period</p> : (
        <ul className="mt-4 space-y-3">
          {rows.map((r) => (
            <li key={r.label} className="text-sm">
              <div className="flex justify-between gap-3">
                <span className="min-w-0 truncate text-foreground">{r.label} <span className="text-xs text-muted-foreground">{formatNumber(r.count)}</span></span>
                {money && <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(r.amount)}</span>}
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(0, ((money ? r.amount : r.count) / top) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** What the team opened, delivered and took in. */
export function WorkView({ data }: { data: WorkReport }) {
  const { profit } = data;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatTile label={`Money received${data.returned ? `, ${formatCurrency(data.returned)} returned` : ''}`} value={formatCurrency(data.taken)} icon={IndianRupee} tone="text-success bg-success/10" />
        <StatTile label="Left to collect today, all" value={formatCurrency(data.due)} icon={Wallet} tone="text-warning bg-warning/10" />
        {profit && <StatTile label={`Profit of ${profit.files} with a supplier bill, ${profit.without} still without`} value={formatCurrency(profit.profit)} icon={TrendingUp} tone="text-primary bg-primary/10" />}
        <StatTile label="Applications and bookings opened" value={formatNumber(data.opened)} icon={FolderOpen} tone="text-info bg-info/10" />
        <StatTile label="Delivered" value={formatNumber(data.delivered)} icon={CheckCircle2} tone="text-success bg-success/10" />
        <StatTile label={`Inquiries, ${data.won} became customers`} value={formatNumber(data.inquiries)} icon={MessageSquare} tone="text-primary bg-primary/10" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Bars title="By service" note="Opened in this period, with their price" rows={data.byService} />
        <Bars title="By person" note="Delivered in this period, by who worked on it" rows={data.byStaff} />
        <Bars title="How people paid" note="Money returned is taken off. Agent credit is not money yet." rows={data.byMethod} />
        <Bars title="Where inquiries came from" note="Contact form and service requests" rows={data.bySource} money={false} />
      </div>
    </div>
  );
}
