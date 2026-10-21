/**
 * Logic thuần cho Quản lý tài khoản (dùng chung máy chủ + giao diện, có test).
 * Họ tên / tên gọi, mật khẩu, quyền chi tiết, đăng xuất từ xa, giới hạn đăng nhập sai, thời gian tương đối.
 */

export type AccountRole = 'cashier' | 'manager' | 'owner';

/* ───────── Họ tên & tên gọi ───────── */

/** Bỏ khoảng trắng thừa, tối đa 60 ký tự. */
export const normalizeFullName = (input?: string | null): string =>
  String(input ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);

/** Viết hoa chữ cái đầu mỗi từ ("ngô thành du" → "Ngô Thành Du"). Chỉ dùng khi người dùng bấm gợi ý. */
export const titleCaseName = (input: string): string =>
  normalizeFullName(input)
    .split(' ')
    .map(w => (w ? w.charAt(0).toLocaleUpperCase('vi') + w.slice(1).toLocaleLowerCase('vi') : w))
    .join(' ');

/** "Ngô Thành Du" → "Du". Email hoặc rỗng → ''. */
export const autoShortName = (fullName?: string | null): string => {
  const t = normalizeFullName(fullName);
  if (!t || t.includes('@')) return '';
  const parts = t.split(' ');
  return parts[parts.length - 1] ?? '';
};

export interface AccountNames {
  fullName: string;
  shortName: string;
  /** true khi tài khoản chưa có họ tên thật (chỉ có tên đăng nhập / email). */
  missingFullName: boolean;
}

/** Đọc tên từ user_metadata: full_name (mới) → display_name (cũ). Tên gọi: short_name → tự lấy từ cuối họ tên. */
export function resolveNames(meta: Record<string, unknown> | null | undefined, loginId = ''): AccountNames {
  const m = meta ?? {};
  const rawFull = normalizeFullName((m.full_name as string) || (m.display_name as string) || '');
  const full = rawFull.includes('@') ? '' : rawFull;
  // Tài khoản cũ: display_name = tên đăng nhập (một từ, trùng phần trước @) → coi như chưa có họ tên.
  const idLocal = loginId.split('@')[0]?.toLowerCase();
  const looksLikeLogin = !!full && !full.includes(' ') && full.toLowerCase() === idLocal && !m.full_name;
  const fullName = looksLikeLogin ? '' : full;
  const custom = normalizeFullName((m.short_name as string) || '');
  const shortName = custom || autoShortName(fullName) || (looksLikeLogin ? full : '');
  return { fullName, shortName, missingFullName: !fullName };
}

/* ───────── Mật khẩu ───────── */

export const MIN_PASSWORD_LENGTH = 8;

export type PasswordLevel = 'weak' | 'fair' | 'strong';

export function passwordStrength(pw: string): { level: PasswordLevel; label: string } {
  let score = 0;
  if (pw.length >= MIN_PASSWORD_LENGTH) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (/^(.)\1+$/.test(pw) || /^(12345678|password|matkhau)/i.test(pw)) score = 0;
  if (pw.length < MIN_PASSWORD_LENGTH || score <= 1) return { level: 'weak', label: 'Yếu' };
  if (score <= 3) return { level: 'fair', label: 'Tạm được' };
  return { level: 'strong', label: 'Mạnh' };
}

export const passwordProblem = (pw: string): string | null =>
  pw.length < MIN_PASSWORD_LENGTH ? `Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.` : null;

/** Mật khẩu ngẫu nhiên dễ đọc (bỏ ký tự dễ nhầm 0/O, 1/l/I). `rand` để test. */
export function generatePassword(rand: (n: number) => number = n => Math.floor(Math.random() * n)): string {
  const letters = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const pick = (s: string) => s[rand(s.length)];
  const chars: string[] = [pick(letters.toUpperCase()), pick(letters.toLowerCase()), pick(digits), pick(digits)];
  while (chars.length < 10) chars.push(pick(letters + digits));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/* ───────── Quyền chi tiết ───────── */

export const PERMISSION_KEYS = ['viewCost', 'deleteOrders', 'editPrice', 'viewPayroll'] as const;
export type PermissionKey = (typeof PERMISSION_KEYS)[number];
export type PermissionSet = Record<PermissionKey, boolean>;

export const PERMISSION_LABEL: Record<PermissionKey, { title: string; hint: string }> = {
  viewCost: { title: 'Xem giá vốn & lợi nhuận', hint: 'Thấy giá nhập, lãi lỗ trên hàng hóa và đơn.' },
  deleteOrders: { title: 'Xóa / hủy đơn hàng', hint: 'Được xóa hoặc hủy đơn đã bán.' },
  editPrice: { title: 'Sửa giá khi bán', hint: 'Đổi giá bán so với bảng giá.' },
  viewPayroll: { title: 'Xem lương nhân viên', hint: 'Thấy bảng lương và thông tin lương.' },
};

const ROLE_DEFAULTS: Record<AccountRole, PermissionSet> = {
  owner: { viewCost: true, deleteOrders: true, editPrice: true, viewPayroll: true },
  manager: { viewCost: true, deleteOrders: true, editPrice: true, viewPayroll: true },
  cashier: { viewCost: false, deleteOrders: false, editPrice: false, viewPayroll: false },
};

export const defaultPermissions = (role: string): PermissionSet =>
  ({ ...(ROLE_DEFAULTS[(role as AccountRole)] ?? ROLE_DEFAULTS.cashier) });

/** Chủ luôn có đủ quyền (không cho tắt); còn lại = mặc định theo chức vụ, ghi đè bởi cấu hình riêng. */
export function resolvePermissions(role: string, stored?: unknown): PermissionSet {
  const base = defaultPermissions(role);
  if (role === 'owner') return base;
  if (stored && typeof stored === 'object') {
    for (const k of PERMISSION_KEYS) {
      const v = (stored as Record<string, unknown>)[k];
      if (typeof v === 'boolean') base[k] = v;
    }
  }
  return base;
}

/** Chỉ giữ khóa hợp lệ & kiểu boolean — dùng khi nhận dữ liệu từ client. */
export function sanitizePermissions(input: unknown): Partial<PermissionSet> {
  const out: Partial<PermissionSet> = {};
  if (input && typeof input === 'object') {
    for (const k of PERMISSION_KEYS) {
      const v = (input as Record<string, unknown>)[k];
      if (typeof v === 'boolean') out[k] = v;
    }
  }
  return out;
}

/* ───────── Mô tả chức vụ ───────── */

export const ROLE_INFO: Record<AccountRole, { label: string; desc: string }> = {
  cashier: { label: 'Thu ngân', desc: 'Chỉ bán hàng tại quầy (POS). Không vào báo cáo, không thấy giá vốn.' },
  manager: { label: 'Quản lý', desc: 'Quản lý hàng hóa, nhập hàng, nhân sự, báo cáo; tạo và quản lý tài khoản thu ngân.' },
  owner: { label: 'Chủ cửa hàng', desc: 'Toàn quyền: tài chính, lương, cài đặt, mọi tài khoản.' },
};

/* ───────── Đăng xuất từ xa ───────── */

/** Phiên (iat tính bằng giây) còn hiệu lực nếu được cấp sau mốc `sessions_valid_after` (ISO/ms). */
export function isSessionValid(iatSeconds: number | undefined, validAfter?: string | number | null): boolean {
  if (!validAfter) return true;
  const after = typeof validAfter === 'number' ? validAfter : Date.parse(validAfter);
  if (!Number.isFinite(after)) return true;
  if (typeof iatSeconds !== 'number') return true;
  // Dung sai 2 giây: đăng nhập lại ngay sau khi bấm đăng xuất vẫn hợp lệ
  return iatSeconds * 1000 >= after - 2000;
}

/* ───────── Thời gian tương đối ───────── */

export function relativeTime(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return 'Chưa từng đăng nhập';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'Chưa từng đăng nhập';
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 60) return 'Vừa xong';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} phút trước`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} giờ trước`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} ngày trước`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return `${mo} tháng trước`;
  return `${Math.floor(mo / 12)} năm trước`;
}

/** Không đăng nhập quá `days` ngày (hoặc chưa từng, nhưng đã tạo quá `days` ngày). */
export function isStaleAccount(lastSignIn: string | null | undefined, createdAt: string | null | undefined, now: number = Date.now(), days = 60): boolean {
  const ref = Date.parse(lastSignIn || createdAt || '');
  if (!Number.isFinite(ref)) return false;
  return now - ref > days * 86_400_000;
}

/* ───────── Giới hạn đăng nhập sai ───────── */

export interface LimiterState { fails: number[]; lockedUntil: number }

export class LoginLimiter {
  private map = new Map<string, LimiterState>();
  constructor(private max = 5, private windowMs = 10 * 60_000, private lockMs = 5 * 60_000) {}

  /** Còn bao nhiêu giây bị khóa (0 = được thử). */
  retryAfter(key: string, now = Date.now()): number {
    const s = this.map.get(key);
    return s && s.lockedUntil > now ? Math.ceil((s.lockedUntil - now) / 1000) : 0;
  }

  fail(key: string, now = Date.now()): number {
    const s = this.map.get(key) ?? { fails: [], lockedUntil: 0 };
    s.fails = s.fails.filter(t => now - t < this.windowMs);
    s.fails.push(now);
    if (s.fails.length >= this.max) { s.lockedUntil = now + this.lockMs; s.fails = []; }
    this.map.set(key, s);
    return this.retryAfter(key, now);
  }

  success(key: string): void { this.map.delete(key); }
}

/** Chờ bao lâu (giây) sau lần sai thứ n phía trình duyệt: 3 lần đầu tự do, rồi 2, 4, 8… tối đa 60. */
export const clientBackoffSeconds = (failures: number): number =>
  failures < 3 ? 0 : Math.min(60, 2 ** (failures - 2));

/* ───────── Nhật ký tài khoản ───────── */

export const ACCOUNT_AUDIT_TABLE = 'auth_accounts';
export const ACCOUNT_ACTION_LABEL: Record<string, string> = {
  create: 'Tạo tài khoản',
  role: 'Đổi chức vụ',
  password: 'Đặt lại mật khẩu',
  'self-password': 'Tự đổi mật khẩu',
  lock: 'Khóa tài khoản',
  unlock: 'Mở khóa tài khoản',
  delete: 'Xóa tài khoản',
  profile: 'Sửa tên',
  permissions: 'Đổi quyền chi tiết',
  'link-employee': 'Liên kết nhân viên',
  'logout-all': 'Đăng xuất mọi thiết bị',
  'new-device': 'Đăng nhập từ máy lạ',
};

export interface AuditEntryLike {
  action: string;
  snapshot?: Record<string, unknown> | null;
}

const roleName = (r: unknown): string => ROLE_INFO[r as AccountRole]?.label ?? String(r ?? '');

/** Một dòng nhật ký dễ đọc: "Ngô Thành Du đã đổi chức vụ của Lan: Thu ngân → Quản lý". */
export function describeAuditEntry(e: AuditEntryLike): string {
  const s = (e.snapshot ?? {}) as Record<string, unknown>;
  const actor = String(s.actor_name || 'Hệ thống');
  const target = String(s.target_name || 'tài khoản');
  switch (e.action) {
    case 'create': return `${actor} đã tạo tài khoản ${target} (${roleName(s.role)})`;
    case 'role': return `${actor} đã đổi chức vụ của ${target}: ${roleName(s.from)} → ${roleName(s.to)}`;
    case 'password': return `${actor} đã đặt lại mật khẩu cho ${target}`;
    case 'self-password': return `${target} tự đổi mật khẩu`;
    case 'lock': return `${actor} đã khóa tài khoản ${target}`;
    case 'unlock': return `${actor} đã mở khóa tài khoản ${target}`;
    case 'delete': return `${actor} đã xóa tài khoản ${target}`;
    case 'profile':
      return s.self
        ? `${target} tự đổi tên (trước đó: ${String(s.from || 'chưa có')})`
        : `${actor} đã sửa tên ${String(s.from || 'tài khoản')} → ${target}`;
    case 'permissions': return `${actor} đã đổi quyền chi tiết của ${target}`;
    case 'link-employee': return s.employee_id ? `${actor} đã liên kết ${target} với một nhân viên` : `${actor} đã gỡ liên kết nhân viên của ${target}`;
    case 'logout-all': return `${actor} đã đăng xuất mọi thiết bị của ${target}`;
    case 'new-device': return `${target} đăng nhập từ một thiết bị mới`;
    default: return `${actor}: ${ACCOUNT_ACTION_LABEL[e.action] ?? e.action} — ${target}`;
  }
}
