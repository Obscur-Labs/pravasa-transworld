import type { Metadata } from 'next';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import TourList from '@/components/tours/TourList';

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://pravasatransworld.com';

export const metadata: Metadata = {
  title: 'Tour Packages',
  description: 'Ready tours in India and abroad with hotels, car and a plan for every day, or a tour planned just for you.',
  alternates: { canonical: `${BASE_URL}/tours` },
};

export default function ToursPage() {
  return <div className="flex min-h-screen flex-col bg-white"><Navbar /><TourList /><Footer /></div>;
}
