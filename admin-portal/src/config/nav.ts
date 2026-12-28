import type { LucideIcon } from 'lucide-react';
import type { ModuleKey } from '@/config/permissions';
import type { BadgeKey } from '@/store/badges.store';
import {
  LayoutDashboard, FileText, Globe2, Users, Kanban,
  Bell, MessageSquare, LayoutTemplate, Trash2, Tag, History, SlidersHorizontal, Receipt, Mail, UserRound, ScrollText,
  BadgeCheck, QrCode, ShieldHalf, BarChart3, Briefcase, Star, Newspaper, MessageSquareText, MessageCircle, BookUser, PlaneTakeoff, Palmtree, BookOpenText,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Module whose view access shows this page. Absent: open to every staff member. */
  module?: ModuleKey;
  superAdminOnly?: boolean;
  /** Not for the fixed roles, only for admins and roles made before. */
  officeOnly?: boolean;
  /** Unread count shown beside the link. */
  badge?: BadgeKey;
}

// Single source of truth for sidebar nav + the command palette, so the two never drift.
export const topNavItems: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, module: 'dashboard' },
  { href: '/applications', label: 'Applications', icon: FileText, module: 'applications' },
  { href: '/bookings', label: 'Travel Bookings', icon: PlaneTakeoff, module: 'bookings', badge: 'bookings' },
  { href: '/payments', label: 'Payments', icon: BadgeCheck, module: 'payments', badge: 'payments' },
  { href: '/accounts', label: 'Accounts', icon: BookOpenText, module: 'accounts' },
  { href: '/processing', label: 'Processing Board', icon: Kanban, module: 'applications' },
  { href: '/countries', label: 'Countries & Visas', icon: Globe2, module: 'countries' },
  { href: '/tours', label: 'Tours', icon: Palmtree, module: 'tours' },
];

// Grouped under the "Configurations" accordion in the sidebar.
export const configNavItems: NavItem[] = [
  { href: '/form-config', label: 'Form Presets', icon: LayoutTemplate, module: 'formPresets' },
  { href: '/terms-config', label: 'Terms Presets', icon: ScrollText, module: 'termPresets' },
  { href: '/visa-config', label: 'Visa Config', icon: SlidersHorizontal, module: 'visaConfig' },
  { href: '/payment-config', label: 'Payment Settings', icon: QrCode, module: 'paymentSettings' },
  { href: '/receipt-config', label: 'Receipt Config', icon: Receipt, module: 'receiptSettings' },
  { href: '/embassy-mail-config', label: 'Embassy Mail', icon: Mail, module: 'embassyMailSettings' },
];

export const bottomNavItems: NavItem[] = [
  { href: '/users', label: 'Customers', icon: Users, module: 'customers' },
  { href: '/agents', label: 'B2B Agents', icon: Briefcase, module: 'customers', officeOnly: true },
  { href: '/reports', label: 'Reports', icon: BarChart3, module: 'reports' },
  { href: '/promo-codes', label: 'Promo Codes', icon: Tag, module: 'promoCodes' },
  { href: '/chat', label: 'Chat', icon: MessageCircle, module: 'chat', badge: 'chat' },
  { href: '/passports', label: 'Passports', icon: BookUser, module: 'applications' },
  { href: '/inquiries', label: 'Inquiries', icon: MessageSquare, module: 'inquiries', badge: 'inquiries' },
  { href: '/testimonials', label: 'Testimonials', icon: Star, module: 'inquiries', officeOnly: true },
  { href: '/blog', label: 'Blog', icon: Newspaper, module: 'inquiries', officeOnly: true },
  { href: '/message-templates', label: 'Message Templates', icon: MessageSquareText, module: 'applications', officeOnly: true },
  { href: '/team', label: 'Team & Roles', icon: ShieldHalf, superAdminOnly: true },
];

// Listed in the sidebar's Insights & Comms and Admin sections.
export const otherNavItems: NavItem[] = [
  { href: '/notifications', label: 'Notifications', icon: Bell },
  { href: '/trash', label: 'Trash', icon: Trash2, module: 'trash' },
  { href: '/logs', label: 'Activity Logs', icon: History, module: 'activityLogs' },
];

// Reached from the account menu, so only the command palette lists it.
const accountNavItems: NavItem[] = [{ href: '/profile', label: 'My Profile', icon: UserRound }];

export const allNavItems: NavItem[] = [...topNavItems, ...configNavItems, ...bottomNavItems, ...otherNavItems, ...accountNavItems];

/** The nav entry a path belongs to (longest matching href), for page-level access checks. */
export const navItemForPath = (pathname: string) =>
  allNavItems
    .filter((i) => pathname === i.href || pathname.startsWith(i.href + '/'))
    .sort((a, b) => b.href.length - a.href.length)[0];
