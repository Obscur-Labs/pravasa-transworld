'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Briefcase, CreditCard, FileText, FolderLock, Home, Plus, Stamp, type LucideIcon } from 'lucide-react';
import { getAgentAccount } from '@/lib/api';

interface Item { href: string; label: string; icon: LucideIcon; agentOnly?: boolean }

export const NAV_ITEMS: Item[] = [
  { href: '/dashboard', label: 'My trips', icon: Home },
  { href: '/applications', label: 'Applications', icon: FileText },
  { href: '/my-visas', label: 'My visas', icon: Stamp },
  { href: '/document-vault', label: 'Papers', icon: FolderLock },
  { href: '/payment-history', label: 'Payments', icon: CreditCard },
  { href: '/agent', label: 'Agent account', icon: Briefcase, agentOnly: true },
];
const TABS: Item[] = [NAV_ITEMS[0], NAV_ITEMS[1], { href: '/apply', label: 'Apply', icon: Plus }, NAV_ITEMS[2], NAV_ITEMS[3]];

const isActive = (path: string, href: string) => path === href || path.startsWith(href + '/');

/** Pages this customer can open; the agent page only for agents. */
export function useNavItems() {
  const [isAgent, setIsAgent] = useState(false);
  useEffect(() => { getAgentAccount().then((r) => setIsAgent(!!r.data.data.isAgent)).catch(() => {}); }, []);
  return NAV_ITEMS.filter((i) => !i.agentOnly || isAgent);
}

/** Links in the header, on wide screens. */
export function HeaderLinks({ items }: { items: Item[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="hidden lg:flex items-center gap-1">
      {items.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={isActive(path, href) ? 'page' : undefined}
          className="whitespace-nowrap rounded-full px-2.5 py-2.5 xl:px-3.5 font-semibold hover:bg-slate-50 aria-[current]:bg-brand-950 aria-[current]:text-white">{label}</Link>
      ))}
    </nav>
  );
}

/** Tab bar at the bottom, on phones and tablets. Not while applying: that page has its own bar. */
export function BottomTabs() {
  const path = usePathname();
  if (path === '/apply') return null;
  return (
    <nav aria-label="Main" className="fixed inset-x-3 bottom-[max(10px,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-lg gap-0.5 rounded-[26px] border border-slate-200 bg-white p-1.5 shadow-[0_8px_26px_rgb(11_11_13/.18)] lg:hidden">
      {TABS.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={isActive(path, href) ? 'page' : undefined}
          className="grid min-h-[56px] min-w-0 flex-1 content-center justify-items-center gap-0.5 rounded-[20px] text-xs font-bold text-slate-500 aria-[current]:bg-brand-950 aria-[current]:text-white">
          <Icon className="h-[22px] w-[22px]" aria-hidden />{label}
        </Link>
      ))}
    </nav>
  );
}
