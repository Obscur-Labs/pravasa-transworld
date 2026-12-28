import type { Metadata } from 'next';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import GroupStart from '@/components/countries/GroupStart';

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://pravasatransworld.com';

export const metadata: Metadata = {
  title: 'Group and Family Visa',
  description: 'One person applies for the whole family or group: one application, one payment, one page to follow.',
  alternates: { canonical: `${BASE_URL}/group` },
};

export default function GroupPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <Navbar />
      <GroupStart />
      <Footer />
    </div>
  );
}
