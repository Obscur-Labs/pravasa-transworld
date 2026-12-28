'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { BottomTabs, ChatButton, HeaderLinks, NAV_ITEMS, useNavItems } from '@/components/layout/DashboardNav';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/auth.store';
import { SocketProvider } from '@/components/providers/SocketProvider';
import NotificationDropdown from '@/components/layout/NotificationDropdown';
import UserMenu from '@/components/layout/UserMenu';
import KYCModal from '@/components/kyc/KYCModal';
import InstallBanner from '@/components/pwa/InstallBanner';
import { Skeleton } from '@/components/ui/skeleton';
import { getVaultDocuments } from '@/lib/api';

interface KYCStatus { aadharFront: boolean; aadharBack: boolean; pan: boolean; }

export default function DashboardShell({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();

  const [kycStatus, setKycStatus] = useState<KYCStatus | null>(null);
  const [showKYC, setShowKYC]     = useState(false);
  // Asking a question never needs papers.
  const inChat = usePathname() === '/chat';

  useEffect(() => {
    if (_hasHydrated && !isAuthenticated) router.push('/login');
  }, [isAuthenticated, _hasHydrated, router]);

  useEffect(() => {
    if (!_hasHydrated || !isAuthenticated || inChat) return;
    getVaultDocuments()
      .then((r) => {
        const docs: { type: string; label: string }[] = r.data.data ?? [];
        const status: KYCStatus = {
          aadharFront: docs.some(d => d.type === 'aadhar' && d.label.toLowerCase().includes('front')),
          aadharBack:  docs.some(d => d.type === 'aadhar' && d.label.toLowerCase().includes('back')),
          pan:         docs.some(d => d.type === 'pan'),
        };
        setKycStatus(status);
        if (!status.aadharFront || !status.aadharBack || !status.pan) setShowKYC(true);
      })
      .catch(() => {});
  }, [_hasHydrated, isAuthenticated, inChat]);

  // Same header height as the real page, so nothing shifts once the saved login is read.
  if (!_hasHydrated) {
    return (
      <div className="min-h-screen bg-white">
        <div className="border-b border-slate-200">
          <div className="mx-auto flex h-[72px] max-w-[1240px] items-center justify-between px-4 sm:px-6"><Skeleton className="h-9 w-36" /><Skeleton className="h-10 w-28 rounded-full" /></div>
        </div>
        <div className="page-container space-y-6">
          <Skeleton className="h-40 w-full rounded-[26px]" />
          <Skeleton className="h-72 w-full rounded-[26px]" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) return null;

  return (
    <SocketProvider>
      <div className="flex min-h-screen flex-col bg-white">
        <SignedInHeader />
        <InstallBanner />
        <main className="flex-1 pb-24 lg:pb-10">{children}</main>
        <BottomTabs />
      </div>

      {showKYC && kycStatus && !inChat && (
        <KYCModal initialStatus={kycStatus} onComplete={() => setShowKYC(false)} />
      )}
    </SocketProvider>
  );
}

function SignedInHeader() {
  const items = useNavItems();
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="mx-auto flex min-h-[72px] max-w-[1240px] items-center gap-2 px-4 sm:px-6">
        <Link href="/" className="mr-auto shrink-0" aria-label="Pravasa Transworld home">
          <img src="/logo.png" alt="" width={1236} height={368} className="h-9 w-auto sm:h-10" />
        </Link>
        <HeaderLinks items={items} />
        <Button asChild className="ml-1 hidden sm:inline-flex"><Link href="/apply"><Plus className="h-4 w-4" aria-hidden />Apply</Link></Button>
        <ChatButton />
        <NotificationDropdown />
        <UserMenu links={items.filter((i) => i !== NAV_ITEMS[0])} />
      </div>
    </header>
  );
}
