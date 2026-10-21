import type { AccountRole, PermissionSet } from '../../../../src/lib/accountProfile';

export interface Account {
  id: string;
  email: string;
  role: AccountRole;
  fullName: string;
  shortName: string;
  missingFullName: boolean;
  displayName: string;
  createdAt: string;
  lastSignIn: string | null;
  banned: boolean;
  mustChangePassword: boolean;
  employeeId: string | null;
  permissions: PermissionSet;
  hasCustomPermissions: boolean;
}

export interface AuditEntry {
  id: string;
  record_id: string;
  action: string;
  snapshot: Record<string, unknown> | null;
  created_at: string;
}

export interface EmployeeLite {
  id: string;
  name: string;
  position?: string;
  resignedDate?: string;
}

export type ApiResult = { ok: boolean; json: Record<string, unknown> & { error?: string } };
export type ApiCall = (method: string, path: string, body?: unknown) => Promise<ApiResult>;

export const RANK: Record<AccountRole, number> = { cashier: 1, manager: 2, owner: 3 };
export const ROLES: AccountRole[] = ['cashier', 'manager', 'owner'];

/** Tên đăng nhập hiển thị gọn (bỏ đuôi nội bộ). */
export const loginOf = (email: string): string => email.replace(/@(cfobrain|sdt)\.local$/, '');

export const absTime = (iso: string | null): string =>
  iso
    ? new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—';
