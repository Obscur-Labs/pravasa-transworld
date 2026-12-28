import type { Metadata } from 'next';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import TourView from '@/components/tours/TourView';

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://pravasatransworld.com';
type Props = { params: Promise<{ slug: string }> };

/** The name of the tour for search results. The page itself loads in the browser. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const alternates = { canonical: `${BASE_URL}/tours/${slug}` };
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api'}/public/tours/${encodeURIComponent(slug)}`, { next: { revalidate: 600 }, signal: AbortSignal.timeout(4000) });
    const { tour } = (await res.json()).data;
    return { title: tour.name, description: `${tour.name}: ${tour.nights} nights in ${tour.route.map((r: { city: string }) => r.city).join(', ')}. See the plan, the hotels and the price.`, alternates };
  } catch {
    return { title: 'Tour', alternates };
  }
}

export default async function TourPage({ params }: Props) {
  return <div className="flex min-h-screen flex-col bg-white"><Navbar /><TourView slug={(await params).slug} /><Footer /></div>;
}
