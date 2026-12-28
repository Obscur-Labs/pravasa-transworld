'use client';
import { useSearchParams } from 'next/navigation';
import { PaperForm } from '@/components/accounts/paper-form';
import { Loaded } from '@/components/accounts/parts';
import { getBooksForm } from '@/lib/api';
import { useLoad, type BooksForm } from '@/lib/books';

export default function Page() {
  const file = useSearchParams().get('file') || '';
  return <Loaded from={useLoad<BooksForm>(getBooksForm, [])}>{(form) => <PaperForm ours={false} form={form} firstFile={file} />}</Loaded>;
}
