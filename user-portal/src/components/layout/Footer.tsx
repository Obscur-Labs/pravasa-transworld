'use client';
import Link from 'next/link';
import { SERVICES, serviceHref } from '@/lib/services';
import { productOf, telHref, useBusinessInfo, websiteHref, whatsappHref } from '@/lib/business';

const VISAS = [
  ['/countries', 'All countries'], ['/arrival-cards', 'Arrival cards'], ['/dashboard', 'My trips'],
  ['/b2b-agents', 'For agents'], ['/testimonials', 'Reviews'],
];
const COMPANY = [['/about', 'About'], ['/blog', 'Blog'], ['/contact', 'Contact'], ['/privacy', 'Privacy policy'], ['/terms', 'Terms of service']];

function Column({ title, links }: { title: string; links: string[][] }) {
  return (
    <div>
      <strong>{title}</strong>
      {links.map(([href, label]) => <Link key={href} href={href} className="block py-1.5 text-white/80 underline-offset-4 hover:text-white hover:underline">{label}</Link>)}
    </div>
  );
}

export default function Footer() {
  const biz = useBusinessInfo();
  const link = 'block py-1.5 break-words text-white/80 underline-offset-4 hover:text-white hover:underline';
  return (
    <footer className="mt-auto bg-brand-950 text-white">
      <div className="mx-auto grid max-w-[1240px] grid-cols-2 gap-x-8 gap-y-10 px-4 py-14 sm:px-6 md:grid-cols-3 lg:grid-cols-[1.4fr_1.3fr_1fr_1fr_1fr]">
        <div className="col-span-2 md:col-span-3 lg:col-span-1">
          <img src="/logo-light.png" alt="Pravasa Transworld" width={1236} height={368} className="h-12 w-auto" />
          <p className="mt-4 max-w-[30ch] text-white/70">Visas, e-visas and arrival cards for Indian travellers, from Surat, Gujarat.</p>
        </div>
        <div className="col-span-2 md:col-span-1">
          <strong>Contact</strong>
          {biz.phones.map((p) => <a key={p} href={telHref(p)} className={link}>Call {p}</a>)}
          {biz.phones[0] && <a href={whatsappHref(biz.phones[0])} target="_blank" rel="noopener noreferrer" className={link}>WhatsApp us</a>}
          <a href={`mailto:${biz.email}`} className={link}>{biz.email}</a>
          <a href={websiteHref(biz.website)} className={link}>{biz.website}</a>
          <p className="max-w-[32ch] py-1.5 text-white/70">{biz.address}</p>
          <p className="text-white/70">{biz.businessHours}</p>
        </div>
        <Column title="Visas" links={VISAS} />
        <Column title="Services" links={SERVICES.map((s) => [serviceHref(s), s.name])} />
        <Column title="Company" links={COMPANY} />
      </div>
      <p className="mx-auto max-w-[1240px] border-t border-white/15 px-4 py-6 text-sm text-white/60 sm:px-6">
        © {new Date().getFullYear()} {productOf(biz.companyName)}. All rights reserved.
      </p>
    </footer>
  );
}
