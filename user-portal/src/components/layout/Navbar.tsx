'use client';
import Link from 'next/link';
import { ChevronDown, Menu, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import InstallAppButton from '@/components/pwa/InstallAppButton';
import { useHasSession } from '@/lib/useHasSession';
import { SERVICES, serviceHref } from '@/lib/services';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

const NAV_LINKS = [
  { href: '/countries', label: 'Countries' },
  { href: '/group', label: 'Group visa' },
  { href: '/arrival-cards', label: 'Arrival cards' },
  { href: '/b2b-agents', label: 'Agents' },
  { href: '/testimonials', label: 'Reviews' },
  { href: '/blog', label: 'Blog' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
];
const LINK = 'px-2.5 py-2.5 font-semibold underline-offset-4 hover:underline';

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const hasSession = useHasSession();
  const close = () => setOpen(false);

  // Kept invisible (not removed) until the session check runs, so the header doesn't jump.
  const account = (full = '') => hasSession
    ? <Button asChild className={full}><Link href="/dashboard" onClick={close}>My trips</Link></Button>
    : (
      <div className={`flex items-center gap-2 ${hasSession === null ? 'invisible' : ''}`}>
        <Link href="/register" onClick={close} className={LINK}>Sign up</Link>
        <Button asChild className={full}><Link href="/login" onClick={close}>Log in</Link></Button>
      </div>
    );

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200 bg-white">
      <div className="mx-auto flex min-h-[72px] max-w-[1240px] items-center gap-1 px-4 sm:px-6">
        <Link href="/" className="mr-auto shrink-0" aria-label="Pravasa Transworld home">
          <img src="/logo.png" alt="" width={1236} height={368} className="h-10 w-auto" />
        </Link>

        <nav className="hidden xl:flex items-center" aria-label="Main">
          <Link href={NAV_LINKS[0].href} className={LINK}>{NAV_LINKS[0].label}</Link>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger className={`${LINK} group flex items-center gap-1`}>
              More services
              <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" sideOffset={8} className="w-64 rounded-2xl border-slate-200 bg-white p-2 shadow-xl">
              {SERVICES.map((s) => { const { name, icon: Icon } = s; return (
                <DropdownMenuItem key={s.key} asChild className="cursor-pointer rounded-xl px-3 py-2.5 focus:bg-brand-50">
                  <Link href={serviceHref(s)} className="flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-950 text-white"><Icon className="h-4 w-4" aria-hidden /></span>
                    <span className="font-semibold text-slate-900">{name}</span>
                  </Link>
                </DropdownMenuItem>
              ); })}
            </DropdownMenuContent>
          </DropdownMenu>
          {NAV_LINKS.slice(1).map((l) => <Link key={l.href} href={l.href} className={LINK}>{l.label}</Link>)}
        </nav>

        <div className="hidden sm:flex items-center gap-2 xl:ml-2">
          <InstallAppButton iconOnly className="grid h-11 w-11 place-items-center rounded-full text-slate-500 hover:bg-slate-50 hover:text-slate-900" />
          {account()}
        </div>

        <button type="button" className="grid h-11 w-11 place-items-center rounded-full hover:bg-slate-50 xl:hidden"
          onClick={() => setOpen(!open)} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}>
          {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {open && (
        <div className="max-h-[calc(100dvh-72px)] overflow-y-auto border-t border-slate-200 bg-white px-4 py-4 xl:hidden">
          <nav className="grid grid-cols-2 gap-1" aria-label="Menu">
            {[...NAV_LINKS, ...SERVICES.map((s) => ({ href: serviceHref(s), label: s.name }))].map((l) => (
              <Link key={l.href} href={l.href} onClick={close} className="rounded-xl px-3 py-3 font-semibold hover:bg-slate-50">{l.label}</Link>
            ))}
          </nav>
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4 sm:hidden">
            {account()}
            <InstallAppButton label="Install the app" className="chip" />
          </div>
        </div>
      )}
    </header>
  );
}
