'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { getEndingPassports } from '@/lib/api';
import { formatDate, todayIST } from '@/lib/utils';

interface EndingPassport {
  id: string; name: string; expires: string; state: 'ended' | 'short' | 'soon';
  trip: { _id: string; referenceId: string; country: string; needed: string } | null;
}

/** The customer's own passports that end soon. Shows nothing when all are fine. */
export default function EndingPassports() {
  const [rows, setRows] = useState<EndingPassport[]>([]);
  useEffect(() => { getEndingPassports().then((r) => setRows(r.data.data)).catch(() => {}); }, []);
  if (!rows.length) return null;
  return (
    <section aria-labelledby="passports" className="mb-8 rounded-[22px] border-2 border-amber-300 bg-amber-50 p-5 sm:p-6">
      <h2 id="passports" className="flex items-center gap-2 text-lg font-extrabold"><AlertTriangle className="h-5 w-5 text-amber-700" aria-hidden />{rows.length === 1 ? 'A passport needs renewal' : `${rows.length} passports need renewal`}</h2>
      <ul className="mt-3 divide-y divide-amber-200">
        {rows.map((p) => (
          <li key={p.id} className="py-2.5">
            <b>{p.name}</b>: {p.expires < todayIST() ? 'ended' : 'ends'} on {formatDate(p.expires)}.
            {p.state === 'short' && p.trip && <span className="block text-slate-600">Your trip to {p.trip.country} needs it valid until {formatDate(p.trip.needed)}.</span>}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-slate-600">
        Got a new one? <Link href="/document-vault" className="font-semibold text-slate-900 underline underline-offset-4">Add a photo of it</Link>. Need help? <Link href="/chat" className="font-semibold text-slate-900 underline underline-offset-4">Ask us</Link>.
      </p>
    </section>
  );
}
