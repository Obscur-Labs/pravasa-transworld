import type { Metadata } from 'next';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import ContactSection from '@/components/landing/ContactSection';
import OfficeMap from '@/components/public/OfficeMap';
import { JsonLd } from '@/components/seo/JsonLd';

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://pravasatransworld.com';

export const metadata: Metadata = {
  title: 'Contact Us: Talk to a Visa Expert',
  description:
    'Get in touch with Pravasa Transworld for help with document checklists, visa eligibility, application status, and more.',
  alternates: {
    canonical: `${BASE_URL}/contact`,
  },
  openGraph: {
    title: 'Contact Pravasa Transworld',
    description: 'Our visa experts are available to guide you through any part of the process.',
    url: `${BASE_URL}/contact`,
  },
};

const contactSchema = {
  '@context': 'https://schema.org',
  '@type': 'ContactPage',
  name: 'Contact Pravasa Transworld',
  url: `${BASE_URL}/contact`,
};

export default function ContactPage() {
  return (
    <div className="min-h-screen flex flex-col bg-white">
      <JsonLd data={contactSchema} />
      <Navbar />

      <section className="page-hero text-white">
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
          <h1 className="display text-[clamp(40px,6vw,72px)] mb-4">
            Ask us anything
          </h1>
          <p className="text-white/85 max-w-xl text-lg">
            Questions about your visa application? Our team responds within 24 hours.
          </p>
        </div>
      </section>

      <ContactSection />
      <section className="px-4 sm:px-6 lg:px-8 pb-16 bg-white">
        <div className="max-w-7xl mx-auto">
          <h2 className="text-2xl font-extrabold text-slate-900 mb-4">Find our office</h2>
          <OfficeMap className="h-80" />
        </div>
      </section>
      <Footer />
    </div>
  );
}
