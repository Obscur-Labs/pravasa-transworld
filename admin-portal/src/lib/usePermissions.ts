import { useAdminAuthStore } from '@/store/auth.store';
import { allows, type AccessLevel, type ModuleKey } from '@/config/permissions';
import type { NavItem } from '@/config/nav';

/** What the signed-in staff member may do. Admins can do everything. */
export function usePermissions() {
  const admin = useAdminAuthStore((s) => s.admin);
  const isSuperAdmin = !!admin?.isSuperAdmin;
  const role = admin?.roleKey || '';
  const can = (module: ModuleKey, level: AccessLevel = 'view') =>
    isSuperAdmin || allows(admin?.permissions?.[module], level);
  const mayOpen = (item: Pick<NavItem, 'module' | 'superAdminOnly' | 'officeOnly'>) =>
    isSuperAdmin || (!item.superAdminOnly && !(item.officeOnly && role) && (!item.module || can(item.module)));
  /** Where somebody without a dashboard starts. */
  const home = can('dashboard') ? '/dashboard' : can('payments') ? '/payments' : can('inquiries') ? '/inquiries' : '/profile';
  return { can, isSuperAdmin, role, mayOpen, home };
}
