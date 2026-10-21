import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus, Loader2, Trash2, KeyRound, Eye, EyeOff, RefreshCw, X, Check, Lock, Unlock, Search,
  Pencil, ShieldCheck, History, LogOut, Wand2, Copy, Link2, AlertTriangle,
} from 'lucide-react';
import { useToast } from '../../ui/Toast';
import { getAuthHeaders } from '../../../services/apiService';
import { changeMyPassword, saveMyProfile, useMyAccount } from '../../../services/myAccount';
import {
  PERMISSION_KEYS, PERMISSION_LABEL, ROLE_INFO, autoShortName, describeAuditEntry, generatePassword,
  isStaleAccount, normalizeFullName, passwordProblem, passwordStrength, relativeTime,
  type AccountRole, type PermissionSet,
} from '../../../src/lib/accountProfile';
import { Avatar, PasswordMeter, ROLE_COLOR } from './accountsParts';

interface Account {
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

interface AuditEntry { id: string; record_id: string; action: string; snapshot: Record<string, unknown> | null; created_at: string }
interface EmployeeLite { id: string; name: string; position?: string; resignedDate?: string }

const ROLES: AccountRole[] = ['cashier', 'manager', 'owner'];
const RANK: Record<AccountRole, number> = { cashier: 1, manager: 2, owner: 3 };
const inputCls = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-300';
const btnGhost = 'inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50';

const absTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

/* ───────── Thông tin của tôi ───────── */

function MyProfileCard() {
  const { showToast } = useToast();
  const me = useMyAccount();
  const [fullName, setFullName] = useState('');
  const [shortName, setShortName] = useState('');
  const [shortEdited, setShortEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  useEffect(() => {
    setFullName(me.fullName);
    setShortName(me.shortName);
    setShortEdited(!!me.shortName && me.shortName !== autoShortName(me.fullName));
  }, [me.fullName, me.shortName]);

  const auto = autoShortName(fullName);
  const onSave = async () => {
    if (normalizeFullName(fullName).length < 2) return showToast('Vui lòng nhập họ và tên đầy đủ.', 'error');
    setSaving(true);
    const r = await saveMyProfile(fullName, shortEdited ? shortName : '');
    setSaving(false);
    showToast(r.ok ? 'Đã lưu thông tin.' : r.error || 'Không lưu được.', r.ok ? 'success' : 'error');
  };
  const onPassword = async () => {
    const problem = passwordProblem(pw);
    if (problem) return showToast(problem, 'error');
    if (passwordStrength(pw).level === 'weak') return showToast('Mật khẩu còn yếu — thêm chữ hoa, số hoặc dài hơn.', 'error');
    if (pw !== pw2) return showToast('Hai lần nhập chưa giống nhau.', 'error');
    setPwBusy(true);
    const r = await changeMyPassword(pw);
    setPwBusy(false);
    if (r.ok) { showToast('Đã đổi mật khẩu.', 'success'); setPw(''); setPw2(''); setShowPw(false); }
    else showToast(r.error || 'Không đổi được mật khẩu.', 'error');
  };

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-4">
      <div className="flex items-center gap-3">
        <Avatar name={me.fullName || me.email} role={(me.role as AccountRole) || 'owner'} size={44} />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-800">Thông tin của tôi</h3>
          <p className="text-xs text-slate-500">
            {ROLE_INFO[me.role as AccountRole]?.label ?? me.role}
            {me.email && ` · ${me.email.replace(/@(cfobrain|sdt)\.local$/, '')}`}
          </p>
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">Họ và tên (in trên hóa đơn, báo cáo)</span>
          <input value={fullName} onChange={e => setFullName(e.target.value)} maxLength={60} placeholder="Ví dụ: Ngô Thành Du" className={inputCls} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">Tên gọi (lời chào, menu)</span>
          <input
            value={shortEdited ? shortName : auto}
            onChange={e => { setShortName(e.target.value); setShortEdited(true); }}
            maxLength={30}
            placeholder={auto || 'Tự lấy chữ cuối của họ tên'}
            className={inputCls}
          />
        </label>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {(shortEdited ? shortName : auto)
          ? <>Lời chào sẽ là: <b className="text-slate-700">Chào buổi sáng, {shortEdited ? shortName : auto}</b>{shortEdited && <button type="button" onClick={() => setShortEdited(false)} className="ml-2 text-indigo-600 hover:underline">Dùng tên tự động</button>}</>
          : 'Nhập họ và tên — tên gọi sẽ tự lấy chữ cuối.'}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void onSave()} disabled={saving} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
          {saving ? 'Đang lưu…' : 'Lưu thông tin'}
        </button>
        <button type="button" onClick={() => setShowPw(v => !v)} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">
          <KeyRound className="h-3.5 w-3.5" /> Đổi mật khẩu
        </button>
      </div>

      {showPw && (
        <div className="mt-3 grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
          <div>
            <input type="password" value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" placeholder="Mật khẩu mới (từ 8 ký tự)" className={inputCls} />
            <PasswordMeter password={pw} />
          </div>
          <input type="password" value={pw2} onChange={e => setPw2(e.target.value)} autoComplete="new-password" placeholder="Nhập lại mật khẩu mới" className={inputCls} />
          <div className="sm:col-span-2">
            <button type="button" onClick={() => void onPassword()} disabled={pwBusy} className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50">
              {pwBusy ? 'Đang đổi…' : 'Lưu mật khẩu mới'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────── Ô mật khẩu có nút tạo ngẫu nhiên ───────── */

function PasswordField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <div className="relative">
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={e => onChange(e.target.value)}
          autoComplete="new-password"
          placeholder={placeholder ?? 'Từ 8 ký tự'}
          className={`${inputCls} pr-[4.5rem]`}
        />
        <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 gap-0.5">
          <button type="button" title="Tạo mật khẩu ngẫu nhiên" onClick={() => { onChange(generatePassword()); setShow(true); }} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600">
            <Wand2 className="h-4 w-4" />
          </button>
          <button type="button" aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setShow(s => !s)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>
      <PasswordMeter password={value} />
    </div>
  );
}

/** Hộp "đưa mật khẩu cho nhân viên" sau khi tạo / đặt lại. */
function HandoverBox({ login, password, onClose }: { login: string; password: string; onClose: () => void }) {
  const { showToast } = useToast();
  const text = `Tên đăng nhập: ${login}\nMật khẩu tạm: ${password}`;
  return (
    <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="text-sm text-emerald-900">
          <p className="font-semibold">Đã xong — đưa thông tin này cho nhân viên</p>
          <p className="mt-1 font-mono text-xs">Tên đăng nhập: {login}</p>
          <p className="font-mono text-xs">Mật khẩu tạm: {password}</p>
          <p className="mt-1 text-xs text-emerald-700">Lần đăng nhập đầu, nhân viên sẽ được yêu cầu tự đặt mật khẩu riêng. Thông tin này chỉ hiện một lần.</p>
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" onClick={() => { void navigator.clipboard?.writeText(text); showToast('Đã sao chép.', 'success'); }} className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100">
            <Copy className="mr-1 inline h-3.5 w-3.5" />Sao chép
          </button>
          <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-100"><X className="h-4 w-4" /></button>
        </div>
      </div>
    </div>
  );
}

type PanelKind = 'name' | 'role' | 'password' | 'perms' | 'employee' | 'delete';

export default function AccountsTab({ employees = [] }: { employees?: EmployeeLite[] }) {
  const { showToast } = useToast();
  const me = useMyAccount();
  const myRole = (me.role as AccountRole) || 'owner';
  const isOwner = myRole === 'owner';

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [handover, setHandover] = useState<{ login: string; password: string } | null>(null);

  // Tìm kiếm + lọc
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | AccountRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'locked' | 'never'>('all');

  // Form tạo
  const [showForm, setShowForm] = useState(false);
  const [newRole, setNewRole] = useState<AccountRole>('cashier');
  const [newLogin, setNewLogin] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newShort, setNewShort] = useState('');
  const [newShortEdited, setNewShortEdited] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [newEmployee, setNewEmployee] = useState('');

  // Bảng sửa của từng dòng
  const [panel, setPanel] = useState<{ id: string; kind: PanelKind } | null>(null);
  const [editFull, setEditFull] = useState('');
  const [editShort, setEditShort] = useState('');
  const [editShortEdited, setEditShortEdited] = useState(false);
  const [editRole, setEditRole] = useState<AccountRole>('cashier');
  const [editPw, setEditPw] = useState('');
  const [editPerms, setEditPerms] = useState<PermissionSet | null>(null);
  const [editEmployee, setEditEmployee] = useState('');

  // Nhật ký
  const [showAudit, setShowAudit] = useState(false);
  const [audit, setAudit] = useState<AuditEntry[] | null>(null);

  const call = useCallback(async (method: string, path: string, body?: unknown) => {
    const res = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, json } as { ok: boolean; json: Record<string, unknown> & { error?: string } };
  }, []);

  const loadAccounts = useCallback(async () => {
    setIsLoading(true);
    try {
      const r = await call('GET', '/api/auth/accounts');
      if (r.ok) setAccounts((r.json.accounts as Account[]) || []);
      else showToast(r.json.error || 'Không tải được danh sách tài khoản.', 'error');
    } catch {
      showToast('Lỗi kết nối server.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [call, showToast]);

  const loadAudit = useCallback(async () => {
    try {
      const r = await call('GET', '/api/auth/audit?limit=100');
      if (r.ok) setAudit((r.json.entries as AuditEntry[]) || []);
      else showToast(r.json.error || 'Không tải được nhật ký.', 'error');
    } catch {
      showToast('Lỗi kết nối server.', 'error');
    }
  }, [call, showToast]);

  useEffect(() => { void loadAccounts(); }, [loadAccounts]);
  useEffect(() => { if (showAudit) void loadAudit(); }, [showAudit, loadAudit]);

  const empById = useMemo(() => new Map(employees.map(e => [e.id, e])), [employees]);
  const activeEmployees = useMemo(() => employees.filter(e => !e.resignedDate), [employees]);

  /** Thao tác chung: gọi API → báo → tải lại. */
  const act = async (key: string, fn: () => Promise<{ ok: boolean; json: { error?: string } }>, okMsg: string, after?: () => void) => {
    setBusy(key);
    try {
      const r = await fn();
      if (!r.ok) { showToast(r.json.error || 'Thao tác không thành công.', 'error'); return false; }
      showToast(okMsg, 'success');
      after?.();
      void loadAccounts();
      if (showAudit) void loadAudit();
      return true;
    } catch {
      showToast('Lỗi kết nối server.', 'error');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const canManage = (a: Account) => a.id !== me.userId && (isOwner || a.role === 'cashier');

  const counts = useMemo(() => {
    const c = { owner: 0, manager: 0, cashier: 0 };
    accounts.forEach(a => { c[a.role] = (c[a.role] ?? 0) + 1; });
    const locked = accounts.filter(a => a.banned).length;
    return { ...c, locked };
  }, [accounts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('vi');
    return accounts.filter(a => {
      if (roleFilter !== 'all' && a.role !== roleFilter) return false;
      if (statusFilter === 'active' && a.banned) return false;
      if (statusFilter === 'locked' && !a.banned) return false;
      if (statusFilter === 'never' && a.lastSignIn) return false;
      if (!q) return true;
      return [a.fullName, a.shortName, a.email, ROLE_INFO[a.role]?.label].join(' ').toLocaleLowerCase('vi').includes(q);
    });
  }, [accounts, query, roleFilter, statusFilter]);

  const missingCount = accounts.filter(a => a.missingFullName).length;

  const openPanel = (a: Account, kind: PanelKind) => {
    if (panel?.id === a.id && panel.kind === kind) return setPanel(null);
    setPanel({ id: a.id, kind });
    setEditFull(a.fullName);
    setEditShort(a.shortName);
    setEditShortEdited(!!a.shortName && a.shortName !== autoShortName(a.fullName));
    setEditRole(a.role);
    setEditPw('');
    setEditPerms(a.permissions);
    setEditEmployee(a.employeeId ?? '');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (normalizeFullName(newFullName).length < 2) return showToast('Vui lòng nhập họ và tên đầy đủ.', 'error');
    if (!newLogin.trim()) return showToast(newRole === 'cashier' ? 'Vui lòng nhập tên đăng nhập.' : 'Vui lòng nhập email hoặc số điện thoại.', 'error');
    const problem = passwordProblem(newPassword);
    if (problem) return showToast(problem, 'error');
    const body: Record<string, unknown> = {
      password: newPassword, role: newRole, fullName: newFullName,
      shortName: newShortEdited ? newShort : undefined,
      employeeId: newEmployee || undefined,
    };
    if (newRole === 'cashier') body.username = newLogin.trim(); else body.email = newLogin.trim();
    const pw = newPassword;
    const login = newLogin.trim();
    await act('create', () => call('POST', '/api/auth/register', body), 'Đã tạo tài khoản.', () => {
      setHandover({ login, password: pw });
      setShowForm(false);
      setNewLogin(''); setNewFullName(''); setNewShort(''); setNewShortEdited(false); setNewPassword(''); setNewEmployee(''); setNewRole('cashier');
    });
  };

  const newAuto = autoShortName(newFullName);

  return (
    <div className="space-y-4">
      <MyProfileCard />

      {handover && <HandoverBox login={handover.login} password={handover.password} onClose={() => setHandover(null)} />}

      {/* Tiêu đề + hành động */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">Danh sách tài khoản</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {isLoading ? 'Đang tải…' : (
              <>
                {accounts.length} tài khoản
                {accounts.length > 0 && <>: {[counts.owner && `${counts.owner} chủ`, counts.manager && `${counts.manager} quản lý`, counts.cashier && `${counts.cashier} thu ngân`].filter(Boolean).join(', ')}</>}
                {counts.locked > 0 && <> · {counts.locked} đã khóa</>}
              </>
            )}
          </p>
        </div>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => setShowAudit(v => !v)} className={`${btnGhost} ${showAudit ? 'bg-slate-100 text-slate-800' : ''}`} title="Nhật ký thao tác">
            <History className="h-4 w-4" /> Nhật ký
          </button>
          <button type="button" onClick={() => void loadAccounts()} className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600" title="Tải lại">
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={() => setShowForm(v => !v)} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700">
            <Plus className="h-3.5 w-3.5" /> Thêm tài khoản
          </button>
        </div>
      </div>

      {/* Nhật ký */}
      {showAudit && (
        <div className="rounded-2xl border border-slate-100 bg-white p-4">
          <h4 className="text-sm font-semibold text-slate-800">Nhật ký tài khoản</h4>
          {!audit ? <p className="mt-2 text-xs text-slate-400">Đang tải…</p> : audit.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">Chưa có thao tác nào được ghi lại.</p>
          ) : (
            <ul className="mt-2 max-h-72 divide-y divide-slate-50 overflow-y-auto">
              {audit.map(en => (
                <li key={en.id} className="flex items-baseline justify-between gap-3 py-1.5 text-xs">
                  <span className="text-slate-700">{describeAuditEntry(en)}</span>
                  <span className="shrink-0 text-slate-400" title={absTime(en.created_at)}>{relativeTime(en.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Form tạo */}
      {showForm && (
        <form onSubmit={handleCreate} className="space-y-4 rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-800">Tạo tài khoản mới</h4>
            <button type="button" onClick={() => setShowForm(false)} aria-label="Đóng" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-500">Chức vụ</span>
            <div className="grid gap-2 sm:grid-cols-3">
              {ROLES.filter(r => isOwner || r === 'cashier').map(r => (
                <button key={r} type="button" onClick={() => setNewRole(r)}
                  className={`rounded-xl border p-3 text-left transition-colors ${newRole === r ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <span className="text-sm font-semibold text-slate-800">{ROLE_INFO[r].label}</span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{ROLE_INFO[r].desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500">Họ và tên <span className="text-rose-500">*</span></span>
              <input value={newFullName} onChange={e => setNewFullName(e.target.value)} maxLength={60} required placeholder="Ví dụ: Nguyễn Thị Hoa" className={inputCls} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500">Tên gọi (lời chào, menu)</span>
              <input value={newShortEdited ? newShort : newAuto} onChange={e => { setNewShort(e.target.value); setNewShortEdited(true); }} maxLength={30} placeholder="Tự lấy chữ cuối" className={inputCls} />
            </label>
            {newAuto && <p className="-mt-1 text-xs text-slate-500 sm:col-span-2">{newFullName.trim()} → gọi là: <b className="text-slate-700">{newShortEdited && newShort ? newShort : newAuto}</b></p>}
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500">{newRole === 'cashier' ? 'Tên đăng nhập (chữ thường, không dấu)' : 'Email hoặc số điện thoại'}</span>
              <input value={newLogin} onChange={e => setNewLogin(e.target.value)} placeholder={newRole === 'cashier' ? 'vd: hoa.thungan' : 'vd: ten@gmail.com'} className={inputCls} />
            </label>
            <div>
              <span className="mb-1 block text-xs font-medium text-slate-500">Mật khẩu tạm</span>
              <PasswordField value={newPassword} onChange={setNewPassword} />
            </div>
            {activeEmployees.length > 0 && (
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs font-medium text-slate-500">Liên kết với nhân viên trong Nhân sự (không bắt buộc)</span>
                <select value={newEmployee} onChange={e => setNewEmployee(e.target.value)} className={inputCls}>
                  <option value="">— Không liên kết —</option>
                  {activeEmployees.map(emp => <option key={emp.id} value={emp.id}>{emp.name}{emp.position ? ` · ${emp.position}` : ''}</option>)}
                </select>
              </label>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100">Hủy</button>
            <button type="submit" disabled={busy === 'create'} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
              {busy === 'create' && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Tạo tài khoản
            </button>
          </div>
        </form>
      )}

      {/* Nhắc: tài khoản chưa có họ tên */}
      {missingCount > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{missingCount} tài khoản chưa có họ tên (đang hiện tên đăng nhập). Bấm “Điền họ tên” ở từng dòng để hóa đơn và báo cáo hiện đúng tên.</span>
        </div>
      )}

      {/* Tìm kiếm + lọc */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Tìm theo tên hoặc tên đăng nhập…" aria-label="Tìm tài khoản" className={`${inputCls} pl-9`} />
        </div>
        <select value={roleFilter} onChange={e => setRoleFilter(e.target.value as typeof roleFilter)} aria-label="Lọc theo chức vụ" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 outline-none">
          <option value="all">Mọi chức vụ</option>
          {ROLES.map(r => <option key={r} value={r}>{ROLE_INFO[r].label}</option>)}
        </select>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as typeof statusFilter)} aria-label="Lọc theo trạng thái" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 outline-none">
          <option value="all">Mọi trạng thái</option>
          <option value="active">Đang hoạt động</option>
          <option value="locked">Đã khóa</option>
          <option value="never">Chưa từng đăng nhập</option>
        </select>
      </div>

      {/* Danh sách */}
      {isLoading ? (
        <div className="flex items-center justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-slate-300" /></div>
      ) : filtered.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-400">
          {accounts.length === 0 ? 'Chưa có tài khoản nào.' : 'Không có tài khoản phù hợp với bộ lọc.'}
        </p>
      ) : (
        <ul className="space-y-2">
          {filtered.map(a => {
            const mine = a.id === me.userId;
            const manage = canManage(a);
            const stale = !a.banned && isStaleAccount(a.lastSignIn, a.createdAt);
            const emp = a.employeeId ? empById.get(a.employeeId) : undefined;
            const open = panel?.id === a.id ? panel.kind : null;
            const rowBusy = busy?.endsWith(a.id);
            const login = a.email.replace(/@(cfobrain|sdt)\.local$/, '');
            return (
              <li key={a.id} className={`rounded-2xl border bg-white p-3 ${a.banned ? 'border-slate-200 opacity-80' : 'border-slate-100'}`}>
                <div className="flex flex-wrap items-center gap-3">
                  <Avatar name={a.fullName || login} role={a.role} locked={a.banned} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-slate-800">{a.fullName || login}</span>
                      {a.fullName && a.shortName && <span className="text-xs text-slate-400">· gọi là {a.shortName}</span>}
                      {mine && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-600">Bạn</span>}
                      {a.missingFullName && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">Chưa có họ tên</span>}
                      {a.banned && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">Đã khóa</span>}
                      {a.mustChangePassword && !a.banned && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-600">Chờ đặt mật khẩu</span>}
                      {stale && <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-600">Lâu không dùng</span>}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {login}
                      {' · '}
                      <span title={absTime(a.lastSignIn)}>{a.lastSignIn ? `Đăng nhập ${relativeTime(a.lastSignIn)}` : 'Chưa từng đăng nhập'}</span>
                      {emp && <> · <Link2 className="inline h-3 w-3" /> {emp.name}</>}
                    </p>
                  </div>
                  <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${ROLE_COLOR[a.role].chip}`}>{ROLE_INFO[a.role].label}</span>
                </div>

                {/* Hàng nút */}
                {(manage || mine || a.missingFullName) && (
                  <div className="mt-2 flex flex-wrap gap-0.5 border-t border-slate-50 pt-2">
                    {(manage || mine) && (
                      <button type="button" onClick={() => openPanel(a, 'name')} className={`${btnGhost} ${a.missingFullName ? 'bg-amber-50 text-amber-700 hover:bg-amber-100' : ''}`}>
                        <Pencil className="h-3.5 w-3.5" /> {a.missingFullName ? 'Điền họ tên' : 'Sửa tên'}
                      </button>
                    )}
                    {manage && isOwner && <button type="button" onClick={() => openPanel(a, 'role')} className={btnGhost}><ShieldCheck className="h-3.5 w-3.5" /> Chức vụ</button>}
                    {manage && isOwner && a.role !== 'owner' && <button type="button" onClick={() => openPanel(a, 'perms')} className={btnGhost}><Check className="h-3.5 w-3.5" /> Quyền{a.hasCustomPermissions ? ' •' : ''}</button>}
                    {manage && <button type="button" onClick={() => openPanel(a, 'password')} className={btnGhost}><KeyRound className="h-3.5 w-3.5" /> Đặt lại mật khẩu</button>}
                    {manage && activeEmployees.length > 0 && <button type="button" onClick={() => openPanel(a, 'employee')} className={btnGhost}><Link2 className="h-3.5 w-3.5" /> Nhân viên</button>}
                    {manage && (
                      <button type="button" disabled={!!rowBusy} className={btnGhost}
                        onClick={() => void act(`logout-${a.id}`, () => call('POST', `/api/auth/accounts/${a.id}/logout`), 'Đã đăng xuất mọi thiết bị của tài khoản này.')}>
                        <LogOut className="h-3.5 w-3.5" /> Đăng xuất thiết bị
                      </button>
                    )}
                    {manage && (
                      <button type="button" disabled={!!rowBusy} className={`${btnGhost} ${a.banned ? 'text-emerald-600' : ''}`}
                        onClick={() => void act(`ban-${a.id}`, () => call('PATCH', `/api/auth/accounts/${a.id}/ban`, { locked: !a.banned }), a.banned ? 'Đã mở khóa tài khoản.' : 'Đã khóa tài khoản.')}>
                        {a.banned ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />} {a.banned ? 'Mở khóa' : 'Khóa'}
                      </button>
                    )}
                    {manage && !a.lastSignIn && (
                      <button type="button" onClick={() => openPanel(a, 'delete')} className={`${btnGhost} text-rose-500 hover:bg-rose-50 hover:text-rose-600`}><Trash2 className="h-3.5 w-3.5" /> Xóa</button>
                    )}
                  </div>
                )}

                {/* Bảng sửa */}
                {open === 'name' && (
                  <div className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input value={editFull} onChange={e => setEditFull(e.target.value)} maxLength={60} placeholder="Họ và tên đầy đủ" aria-label="Họ và tên" className={inputCls} />
                      <input value={editShortEdited ? editShort : autoShortName(editFull)} onChange={e => { setEditShort(e.target.value); setEditShortEdited(true); }} maxLength={30} placeholder="Tên gọi" aria-label="Tên gọi" className={inputCls} />
                    </div>
                    <p className="text-xs text-slate-500">Gọi là: <b className="text-slate-700">{(editShortEdited ? editShort : autoShortName(editFull)) || '—'}</b></p>
                    <div className="flex gap-2">
                      <button type="button" disabled={busy === `name-${a.id}`} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        onClick={() => {
                          if (normalizeFullName(editFull).length < 2) return showToast('Vui lòng nhập họ và tên đầy đủ.', 'error');
                          if (mine) { void (async () => { setBusy(`name-${a.id}`); const r = await saveMyProfile(editFull, editShortEdited ? editShort : ''); setBusy(null); showToast(r.ok ? 'Đã lưu tên.' : r.error || 'Không lưu được.', r.ok ? 'success' : 'error'); if (r.ok) { setPanel(null); void loadAccounts(); } })(); return; }
                          void act(`name-${a.id}`, () => call('PATCH', `/api/auth/accounts/${a.id}/profile`, { fullName: editFull, shortName: editShortEdited ? editShort : '' }), 'Đã lưu tên.', () => setPanel(null));
                        }}>Lưu</button>
                      <button type="button" onClick={() => setPanel(null)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100">Hủy</button>
                    </div>
                  </div>
                )}

                {open === 'role' && (
                  <div className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3">
                    <div className="grid gap-2 sm:grid-cols-3">
                      {ROLES.map(r => (
                        <button key={r} type="button" onClick={() => setEditRole(r)} className={`rounded-xl border p-2.5 text-left ${editRole === r ? 'border-indigo-300 bg-white' : 'border-slate-200 hover:bg-white'}`}>
                          <span className="text-xs font-semibold text-slate-800">{ROLE_INFO[r].label}</span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{ROLE_INFO[r].desc}</span>
                        </button>
                      ))}
                    </div>
                    {RANK[editRole] > RANK[a.role] && (
                      <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-xs text-amber-800">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        Nâng lên <b>{ROLE_INFO[editRole].label}</b>: {ROLE_INFO[editRole].desc} Chỉ làm khi bạn thật sự tin tưởng người này.
                      </p>
                    )}
                    <div className="flex gap-2">
                      <button type="button" disabled={editRole === a.role || busy === `role-${a.id}`} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        onClick={() => void act(`role-${a.id}`, () => call('PATCH', `/api/auth/accounts/${a.id}/role`, { role: editRole }), 'Đã đổi chức vụ.', () => setPanel(null))}>
                        {RANK[editRole] > RANK[a.role] ? 'Xác nhận nâng quyền' : 'Lưu chức vụ'}
                      </button>
                      <button type="button" onClick={() => setPanel(null)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100">Hủy</button>
                    </div>
                  </div>
                )}

                {open === 'password' && (
                  <div className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3">
                    <PasswordField value={editPw} onChange={setEditPw} placeholder="Mật khẩu tạm mới (từ 8 ký tự)" />
                    <p className="text-xs text-slate-500">Tài khoản sẽ bị đăng xuất khỏi các thiết bị cũ và phải tự đặt lại mật khẩu ở lần đăng nhập sau.</p>
                    <div className="flex gap-2">
                      <button type="button" disabled={busy === `pw-${a.id}`} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        onClick={() => {
                          const problem = passwordProblem(editPw);
                          if (problem) return showToast(problem, 'error');
                          const pw = editPw;
                          void act(`pw-${a.id}`, () => call('PATCH', `/api/auth/accounts/${a.id}/password`, { password: pw }), 'Đã đặt lại mật khẩu.', () => { setPanel(null); setHandover({ login, password: pw }); });
                        }}>Đặt lại mật khẩu</button>
                      <button type="button" onClick={() => setPanel(null)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100">Hủy</button>
                    </div>
                  </div>
                )}

                {open === 'perms' && editPerms && (
                  <div className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Mặc định theo chức vụ {ROLE_INFO[a.role].label}. Bật/tắt riêng cho {a.fullName || login}:</p>
                    <ul className="space-y-1">
                      {PERMISSION_KEYS.map(k => (
                        <li key={k}>
                          <label className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-white">
                            <input type="checkbox" checked={editPerms[k]} onChange={e => setEditPerms({ ...editPerms, [k]: e.target.checked })} className="mt-0.5" />
                            <span><span className="text-xs font-medium text-slate-700">{PERMISSION_LABEL[k].title}</span><span className="block text-[11px] text-slate-500">{PERMISSION_LABEL[k].hint}</span></span>
                          </label>
                        </li>
                      ))}
                    </ul>
                    <div className="flex gap-2">
                      <button type="button" disabled={busy === `perm-${a.id}`} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        onClick={() => void act(`perm-${a.id}`, () => call('PATCH', `/api/auth/accounts/${a.id}/permissions`, { permissions: editPerms }), 'Đã lưu quyền.', () => setPanel(null))}>Lưu quyền</button>
                      <button type="button" className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100"
                        onClick={() => void act(`perm-${a.id}`, () => call('PATCH', `/api/auth/accounts/${a.id}/permissions`, { permissions: null }), 'Đã trả về quyền mặc định.', () => setPanel(null))}>Về mặc định</button>
                      <button type="button" onClick={() => setPanel(null)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100">Hủy</button>
                    </div>
                  </div>
                )}

                {open === 'employee' && (
                  <div className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3">
                    <select value={editEmployee} onChange={e => setEditEmployee(e.target.value)} className={inputCls} aria-label="Nhân viên liên kết">
                      <option value="">— Không liên kết —</option>
                      {activeEmployees.map(emp => <option key={emp.id} value={emp.id}>{emp.name}{emp.position ? ` · ${emp.position}` : ''}</option>)}
                    </select>
                    <div className="flex gap-2">
                      <button type="button" disabled={busy === `emp-${a.id}`} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        onClick={() => void act(`emp-${a.id}`, () => call('PATCH', `/api/auth/accounts/${a.id}/employee`, { employeeId: editEmployee || null }), 'Đã lưu liên kết.', () => setPanel(null))}>Lưu</button>
                      <button type="button" onClick={() => setPanel(null)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100">Hủy</button>
                    </div>
                  </div>
                )}

                {open === 'delete' && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
                    <span className="flex-1">Xóa vĩnh viễn tài khoản chưa từng đăng nhập này? Không thể hoàn tác.</span>
                    <button type="button" disabled={busy === `del-${a.id}`} className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                      onClick={() => void act(`del-${a.id}`, () => call('DELETE', `/api/auth/accounts/${a.id}`), 'Đã xóa tài khoản.', () => setPanel(null))}>Xóa</button>
                    <button type="button" onClick={() => setPanel(null)} className="rounded-lg px-3 py-1.5 font-semibold text-slate-500 hover:bg-white">Hủy</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-[11px] leading-relaxed text-slate-400">
        Tài khoản đã từng đăng nhập không xóa được — hãy khóa để giữ tên trên hóa đơn và nhật ký cũ. Quản lý chỉ thao tác được trên tài khoản thu ngân.
      </p>
    </div>
  );
}
