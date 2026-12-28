'use client';
import { useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BooksProvider, Loaded } from '@/components/accounts/parts';
import { NativeSelect } from '@/components/ui/native-select';
import { toast } from '@/components/ui/use-toast';
import { getBooks, pickBooksCompany } from '@/lib/api';
import { messageOf, useLoad, type BooksOverview } from '@/lib/books';
import { usePermissions } from '@/lib/usePermissions';

const TABS = [
  ['', 'Overview'], ['/bill', 'Supplier bill'], ['/invoice', 'Invoice'], ['/money', 'Money'], ['/entries', 'Day book'], ['/ledgers', 'Ledgers'],
  ['/reports', 'Profit and balance'], ['/gst', 'GST'], ['/files', 'Profit by file'], ['/setup', 'Setup'],
];

export default function AccountsLayout({ children }: { children: React.ReactNode }) {
  const at = usePathname().replace('/accounts', '');
  const { isSuperAdmin } = usePermissions();
  const load = useLoad<BooksOverview>(getBooks, []);
  const { data, reload } = load;
  const value = useMemo(() => data && { overview: data, reload }, [data, reload]);

  const pick = (id: string) => pickBooksCompany(id).then(reload, (err) => toast({ title: 'Could not change the company', description: messageOf(err), variant: 'destructive' }));

  return (
    <div className="mx-auto max-w-[1400px] p-4 sm:p-6 lg:p-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Accounts</h1>
          <p className="mt-1 text-sm text-muted-foreground">Payments of customers and agents come here by themselves. Add supplier bills, invoices and office costs.</p>
        </div>
        {data && data.companies.length > 1 && (
          <NativeSelect aria-label="Company" className="w-auto" value={data.company.id} onChange={(e) => pick(e.target.value)}>
            {data.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </NativeSelect>
        )}
      </div>
      {value && (
        <nav aria-label="Accounts" className="mb-6 flex gap-1 overflow-x-auto rounded-xl bg-muted p-1">
          {TABS.filter(([href]) => href !== '/setup' || isSuperAdmin).map(([href, label]) => {
            const on = href ? at.startsWith(href) : !at;
            return (
              <Link key={href} href={`/accounts${href}`} aria-current={on ? 'page' : undefined}
                className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-all ${on ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>{label}</Link>
            );
          })}
        </nav>
      )}
      <Loaded from={{ data: value, error: load.error }}>
        {(books) => <BooksProvider value={books}><div key={books.overview.company.id}>{children}</div></BooksProvider>}
      </Loaded>
    </div>
  );
}
