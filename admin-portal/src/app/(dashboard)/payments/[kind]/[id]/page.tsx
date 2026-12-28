'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { MoneyCard } from '@/components/applications/money-card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { getMoney, type MoneyKind } from '@/lib/api';
import { useLoad } from '@/lib/books';
import type { Application, Money, Payment } from '@/types';

interface Data {
  application: Pick<Application, '_id' | 'referenceId' | 'moneyVersion' | 'discountNote' | 'staffPromo'>;
  user: { name: string; email: string; phone: string } | null; money: Money; payments: Payment[];
}

/** The money of one application or booking, for people who do not open the application itself. */
export default function MoneyPage() {
  const { kind, id } = useParams<{ kind: MoneyKind; id: string }>();
  const { data, error, reload } = useLoad<Data>(() => getMoney(kind, id), [kind, id]);
  return (
    <div className="mx-auto max-w-2xl p-4 sm:p-6 lg:p-8">
      <Link href="/payments" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Payments</Link>
      {error ? <EmptyState icon={ArrowLeft} title={error} /> : !data ? <Skeleton className="h-72 w-full" /> : (
        <>
          <PageHeader title={data.user?.name || 'Customer'} description={[data.application.referenceId, data.user?.phone, data.user?.email].filter(Boolean).join(' · ')} />
          <MoneyCard kind={kind} application={data.application} money={data.money} payments={data.payments} onDone={reload} />
        </>
      )}
    </div>
  );
}
