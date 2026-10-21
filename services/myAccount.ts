import { useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import { getAuthHeaders } from './apiService';
import {
  defaultPermissions,
  isSessionValid,
  resolveNames,
  resolvePermissions,
  type PermissionKey,
  type PermissionSet,
} from '../src/lib/accountProfile';

/**
 * Hồ sơ của tài khoản đang đăng nhập (một nguồn duy nhất cho tên, chức vụ, quyền chi tiết).
 * Mọi nơi hiện "Xin chào, …" / tên ở menu / kiểm tra quyền đều đọc từ đây.
 * Chưa đăng nhập thật (chạy thử trên máy dev) → coi như chủ cửa hàng, đủ quyền.
 */
export interface MyAccount {
  loaded: boolean;
  userId: string;
  email: string;
  role: string;
  fullName: string;
  shortName: string;
  permissions: PermissionSet;
  mustChangePassword: boolean;
  employeeId: string | null;
}

const EMPTY: MyAccount = {
  loaded: false,
  userId: '',
  email: '',
  role: 'owner',
  fullName: '',
  shortName: '',
  permissions: defaultPermissions('owner'),
  mustChangePassword: false,
  employeeId: null,
};

let state: MyAccount = EMPTY;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

export const getMyAccount = (): MyAccount => state;

const LOCAL_NAME_KEY = 'cfo-brain-display-name';
const readLocalName = (): string => {
  try {
    return typeof window === 'undefined' ? '' : window.localStorage.getItem(LOCAL_NAME_KEY) || '';
  } catch {
    return '';
  }
};

type UserLike = { id?: string; email?: string; user_metadata?: Record<string, unknown> } | null | undefined;

export function accountFromUser(user: UserLike): MyAccount {
  if (!user?.id) return { ...EMPTY, loaded: true };
  const meta = user.user_metadata ?? {};
  const role = String(meta.role || 'owner').toLowerCase();
  const names = resolveNames(meta, user.email ?? '');
  const local = readLocalName();
  const fullName = names.fullName || local;
  return {
    loaded: true,
    userId: user.id,
    email: user.email ?? '',
    role,
    fullName,
    shortName: names.shortName || resolveNames({ full_name: local }).shortName,
    permissions: resolvePermissions(role, meta.permissions),
    mustChangePassword: meta.must_change_password === true,
    employeeId: (meta.employee_id as string | undefined) ?? null,
  };
}

/** Đọc lại hồ sơ. `fresh` = hỏi máy chủ (metadata mới nhất), không chỉ đọc token cũ. */
export async function refreshMyAccount(fresh = false): Promise<MyAccount> {
  try {
    if (fresh) {
      const { data, error } = await supabase.auth.getUser();
      if (!error && data.user) {
        state = accountFromUser(data.user);
        emit();
        return state;
      }
    }
    const {
      data: { session },
    } = await supabase.auth.getSession();
    state = accountFromUser(session?.user);
  } catch {
    state = { ...EMPTY, loaded: true };
  }
  emit();
  return state;
}

export function useMyAccount(): MyAccount {
  return useSyncExternalStore(
    cb => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    getMyAccount,
    getMyAccount
  );
}

/** Có quyền chi tiết này không? (chủ luôn có) */
export function useCan(key: PermissionKey): boolean {
  return useMyAccount().permissions[key];
}

/* ───────── Thao tác của chính mình ───────── */

const jsonHeaders = async () => ({ 'Content-Type': 'application/json', ...(await getAuthHeaders()) });

export async function saveMyProfile(fullName: string, shortName: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/auth/me/profile', {
      method: 'PATCH',
      headers: await jsonHeaders(),
      body: JSON.stringify({ fullName, shortName }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: json.error || 'Không lưu được.' };
    await supabase.auth.refreshSession().catch(() => undefined);
    await refreshMyAccount(true);
    window.dispatchEvent(new CustomEvent('cfo-display-name-changed', { detail: json.fullName }));
    return { ok: true };
  } catch {
    return { ok: false, error: 'Không kết nối được máy chủ.' };
  }
}

export async function changeMyPassword(newPassword: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/auth/me/password', {
      method: 'POST',
      headers: await jsonHeaders(),
      body: JSON.stringify({ newPassword }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: json.error || 'Không đổi được mật khẩu.' };
    await supabase.auth.refreshSession().catch(() => undefined);
    await refreshMyAccount(true);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Không kết nối được máy chủ.' };
  }
}

/* ───────── Phiên đăng nhập ───────── */

const DEVICE_KEY = 'cfo-brain-device-id';
export function getDeviceId(): string {
  try {
    let id = window.localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      window.localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return 'no-storage-device';
  }
}

export function tokenIssuedAt(accessToken?: string): number | undefined {
  try {
    const part = accessToken?.split('.')[1];
    if (!part) return undefined;
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof json.iat === 'number' ? json.iat : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Kiểm tra phiên còn hiệu lực với máy chủ: tài khoản bị xóa hoặc bị "đăng xuất từ xa" → đăng xuất ngay.
 * Chỉ đăng xuất khi máy chủ trả lời rõ ràng; mất mạng thì giữ nguyên.
 */
export async function verifySessionStillValid(): Promise<boolean> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return true;
    const { data, error } = await supabase.auth.getUser();
    if (error) {
      const status = (error as { status?: number }).status;
      return !(status === 401 || status === 403 || status === 404);
    }
    const valid = isSessionValid(tokenIssuedAt(session.access_token), data.user?.user_metadata?.sessions_valid_after as string | undefined);
    state = accountFromUser(data.user);
    emit();
    return valid;
  } catch {
    return true;
  }
}

/** Báo máy chủ "thiết bị này vừa đăng nhập" (để ghi nhật ký máy lạ). Im lặng nếu lỗi. */
export async function reportSessionEvent(): Promise<void> {
  try {
    await fetch('/api/auth/session-event', {
      method: 'POST',
      headers: await jsonHeaders(),
      body: JSON.stringify({ deviceId: getDeviceId() }),
    });
  } catch {
    /* không chặn đăng nhập */
  }
}

// Nạp sẵn + theo dõi thay đổi đăng nhập
if (typeof window !== 'undefined') {
  void refreshMyAccount();
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      state = { ...EMPTY, loaded: true };
      emit();
      return;
    }
    state = accountFromUser(session?.user);
    emit();
  });
  window.addEventListener('cfo-display-name-changed', () => void refreshMyAccount());
}
