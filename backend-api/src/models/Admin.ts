import mongoose, { Document, Schema } from 'mongoose';
import { ADMIN_MODULES, type ModuleKey, type Permissions, type StaffRoleKey } from '../config/permissions';
import type { IAdminRole } from './AdminRole';

/** A staff account in the admin panel. Super admins bypass roles and manage the team. */
export interface IAdmin extends Document {
  name: string;
  username?: string;
  passwordHash?: string;
  email?: string;
  phone: string;
  isSuperAdmin: boolean;
  role: mongoose.Types.ObjectId | IAdminRole | null;
  isActive: boolean;
  /** Set for default or admin-set passwords; the panel prompts until it's changed. */
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  /** Sessions issued before this are rejected (password reset, deactivation). */
  sessionsValidFrom: Date | null;
  failedLogins: number;
  lockedUntil: Date | null;
  /** Authenticator-app codes on sign-in. The secret is stored encrypted. */
  twoFactorEnabled: boolean;
  twoFactorSecret?: string;
  twoFactorPendingSecret?: string;
  /** SHA-256 of each unused recovery code. */
  recoveryCodes?: string[];
  /** Invited by email: the member sets their own password from the link. */
  inviteTokenHash?: string;
  inviteExpiresAt?: Date | null;
  /** Notification categories this member has turned off (applications, payments, inquiries). */
  mutedNotifications: string[];
  /** The company they last worked with in the accounts. */
  booksCompany?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const AdminSchema = new Schema<IAdmin>(
  {
    name: { type: String, required: true, trim: true },
    username: { type: String, trim: true, lowercase: true },
    passwordHash: { type: String, select: false },
    // Optional now; only used for payment alert emails.
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true, default: '' },
    isSuperAdmin: { type: Boolean, default: false },
    role: { type: Schema.Types.ObjectId, ref: 'AdminRole', default: null },
    isActive: { type: Boolean, default: true },
    mustChangePassword: { type: Boolean, default: false },
    lastLoginAt: { type: Date, default: null },
    sessionsValidFrom: { type: Date, default: null },
    failedLogins: { type: Number, default: 0, select: false },
    lockedUntil: { type: Date, default: null, select: false },
    twoFactorEnabled: { type: Boolean, default: false },
    twoFactorSecret: { type: String, select: false },
    twoFactorPendingSecret: { type: String, select: false },
    recoveryCodes: { type: [String], select: false, default: undefined },
    inviteTokenHash: { type: String, select: false },
    inviteExpiresAt: { type: Date, default: null },
    mutedNotifications: { type: [String], default: [] },
    booksCompany: { type: Schema.Types.ObjectId, ref: 'BooksCompany', default: null },
  },
  { timestamps: true }
);

// Sparse so accounts without a username (pre-RBAC) or email don't collide.
AdminSchema.index({ username: 1 }, { unique: true, sparse: true });
AdminSchema.index({ email: 1 }, { unique: true, sparse: true });

/** What this account may do, per module. Super admins get full access to everything. */
export function effectivePermissions(admin: IAdmin): Permissions {
  if (admin.isSuperAdmin) {
    return Object.fromEntries(ADMIN_MODULES.map((m) => [m.key, 'viewOnly' in m && m.viewOnly ? 'view' : 'manage'])) as Permissions;
  }
  const role = admin.role as IAdminRole | null;
  return role && typeof role === 'object' && 'permissions' in role ? { ...(role.permissions || {}) } : {};
}

export const roleName = (admin: IAdmin) =>
  admin.isSuperAdmin ? 'Admin' : ((admin.role as IAdminRole | null)?.name ?? 'No role');

/** Which of the fixed roles this is. Empty for admins and for roles made before them. */
export const roleKey = (admin: IAdmin): StaffRoleKey | '' =>
  admin.isSuperAdmin ? '' : ((admin.role as IAdminRole | null)?.key ?? '');

export const toAdminProfile = (admin: IAdmin, enforceTwoFactor = false) => ({
  _id: admin._id,
  name: admin.name,
  username: admin.username || '',
  email: admin.email || '',
  phone: admin.phone,
  isSuperAdmin: admin.isSuperAdmin,
  roleName: roleName(admin),
  roleKey: roleKey(admin),
  permissions: effectivePermissions(admin),
  mustChangePassword: admin.mustChangePassword,
  twoFactorEnabled: !!admin.twoFactorEnabled,
  /** The team requires 2FA and this account hasn't set it up yet. */
  twoFactorRequired: enforceTwoFactor && !admin.twoFactorEnabled,
  createdAt: admin.createdAt,
});

export type { ModuleKey };
export default mongoose.model<IAdmin>('Admin', AdminSchema);
