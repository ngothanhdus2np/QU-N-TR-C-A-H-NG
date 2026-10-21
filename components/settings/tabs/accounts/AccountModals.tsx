import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Copy, Eye, EyeOff, Loader2, Wand2, X } from 'lucide-react';
import { useToast } from '../../../ui/Toast';
import { changeMyPassword, saveMyProfile } from '../../../../services/myAccount';
import {
  PERMISSION_KEYS, PERMISSION_LABEL, ROLE_INFO, autoShortName, generatePassword, normalizeFullName,
  passwordProblem, passwordStrength, type AccountRole, type PermissionSet,
} from '../../../../src/lib/accountProfile';
import { PasswordMeter } from '../accountsParts';
import { RANK, ROLES, loginOf, type Account, type ApiCall, type EmployeeLite } from './types';

export const inputCls = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-300';
const labelCls = 'mb-1 block text-xs font-medium text-slate-500';

/** Khung popup dùng chung (giống popup của trang Khách hàng). */
export const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode; wide?: boolean }> = ({ title, onClose, children, footer, wide }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label={title} className={`flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ${wide ? 'max-w-2xl' : 'max-w-lg'}`}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">{children}</div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">{footer}</div>
      </div>
    </div>
  );
};

export function PasswordField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <div className="relative">
        <input type={show ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value)} autoComplete="new-password" placeholder={placeholder ?? 'Từ 8 ký tự'} className={`${inputCls} pr-[4.5rem]`} />
        <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 gap-0.5">
          <button type="button" title="Tạo mật khẩu ngẫu nhiên" onClick={() => { onChange(generatePassword()); setShow(true); }} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"><Wand2 className="h-4 w-4" /></button>
          <button type="button" aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setShow(s => !s)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
        </div>
      </div>
      <PasswordMeter password={value} />
    </div>
  );
}

/** Hộp "đưa mật khẩu cho nhân viên" sau khi tạo / đặt lại. */
export function HandoverBox({ login, password, onClose }: { login: string; password: string; onClose: () => void }) {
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
          <button type="button" onClick={() => { void navigator.clipboard?.writeText(text); showToast('Đã sao chép.', 'success'); }} className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"><Copy className="mr-1 inline h-3.5 w-3.5" />Sao chép</button>
          <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-100"><X className="h-4 w-4" /></button>
        </div>
      </div>
    </div>
  );
}

const Btn: React.FC<{ busy?: boolean; primary?: boolean; onClick?: () => void; type?: 'button' | 'submit'; children: React.ReactNode }> = ({ busy, primary, onClick, type = 'button', children }) => (
  <button type={type} onClick={onClick} disabled={busy}
    className={primary ? 'flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700 disabled:opacity-50' : 'rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100'}>
    {busy && primary && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{children}
  </button>
);

/* ───────── Tạo tài khoản ───────── */

export function CreateAccountModal({ isOwner, employees, call, onClose, onCreated }: {
  isOwner: boolean; employees: EmployeeLite[]; call: ApiCall; onClose: () => void; onCreated: (login: string, password: string) => void;
}) {
  const { showToast } = useToast();
  const [role, setRole] = useState<AccountRole>('cashier');
  const [login, setLogin] = useState('');
  const [fullName, setFullName] = useState('');
  const [short, setShort] = useState('');
  const [shortEdited, setShortEdited] = useState(false);
  const [password, setPassword] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [busy, setBusy] = useState(false);
  const auto = autoShortName(fullName);
  const shown = shortEdited ? short : auto;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (normalizeFullName(fullName).length < 2) return showToast('Vui lòng nhập họ và tên đầy đủ.', 'error');
    if (!login.trim()) return showToast(role === 'cashier' ? 'Vui lòng nhập tên đăng nhập.' : 'Vui lòng nhập email hoặc số điện thoại.', 'error');
    const problem = passwordProblem(password);
    if (problem) return showToast(problem, 'error');
    const body: Record<string, unknown> = { password, role, fullName, shortName: shortEdited ? short : undefined, employeeId: employeeId || undefined };
    if (role === 'cashier') body.username = login.trim(); else body.email = login.trim();
    setBusy(true);
    try {
      const r = await call('POST', '/api/auth/register', body);
      if (!r.ok) return showToast(r.json.error || 'Không thể tạo tài khoản.', 'error');
      showToast('Đã tạo tài khoản.', 'success');
      onCreated(login.trim(), password);
    } catch {
      showToast('Lỗi kết nối server.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Thêm tài khoản" onClose={onClose} wide footer={<><Btn onClick={onClose}>Hủy</Btn><Btn primary type="button" busy={busy} onClick={() => void submit({ preventDefault() { /* */ } } as React.FormEvent)}>Tạo tài khoản</Btn></>}>
      <div>
        <span className={labelCls}>Chức vụ</span>
        <div className="grid gap-2 sm:grid-cols-3">
          {ROLES.filter(r => isOwner || r === 'cashier').map(r => (
            <button key={r} type="button" onClick={() => setRole(r)} className={`rounded-xl border p-3 text-left transition-colors ${role === r ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
              <span className="text-sm font-semibold text-slate-800">{ROLE_INFO[r].label}</span>
              <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{ROLE_INFO[r].desc}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className={labelCls}>Họ và tên <span className="text-rose-500">*</span></span>
          <input value={fullName} onChange={e => setFullName(e.target.value)} maxLength={60} placeholder="Ví dụ: Nguyễn Thị Hoa" className={inputCls} autoFocus /></label>
        <label className="block"><span className={labelCls}>Tên gọi (lời chào, menu)</span>
          <input value={shown} onChange={e => { setShort(e.target.value); setShortEdited(true); }} maxLength={30} placeholder="Tự lấy chữ cuối" className={inputCls} /></label>
        {shown && <p className="-mt-1 text-xs text-slate-500 sm:col-span-2">{fullName.trim()} → gọi là: <b className="text-slate-700">{shown}</b></p>}
        <label className="block"><span className={labelCls}>{role === 'cashier' ? 'Tên đăng nhập (chữ thường, không dấu)' : 'Email hoặc số điện thoại'}</span>
          <input value={login} onChange={e => setLogin(e.target.value)} placeholder={role === 'cashier' ? 'vd: hoa.thungan' : 'vd: ten@gmail.com'} className={inputCls} /></label>
        <div><span className={labelCls}>Mật khẩu tạm</span><PasswordField value={password} onChange={setPassword} /></div>
        {employees.length > 0 && (
          <label className="block sm:col-span-2"><span className={labelCls}>Liên kết với nhân viên trong Nhân sự (không bắt buộc)</span>
            <select value={employeeId} onChange={e => setEmployeeId(e.target.value)} className={inputCls}>
              <option value="">— Không liên kết —</option>
              {employees.map(emp => <option key={emp.id} value={emp.id}>{emp.name}{emp.position ? ` · ${emp.position}` : ''}</option>)}
            </select></label>
        )}
      </div>
    </Modal>
  );
}

/* ───────── Sửa tài khoản ───────── */

export function EditAccountModal({ account, isOwner, mine, employees, call, onClose, onSaved, onPasswordReset }: {
  account: Account; isOwner: boolean; mine: boolean; employees: EmployeeLite[]; call: ApiCall; onClose: () => void;
  onSaved: () => void; onPasswordReset: (login: string, password: string) => void;
}) {
  const { showToast } = useToast();
  const [fullName, setFullName] = useState(account.fullName);
  const [short, setShort] = useState(account.shortName);
  const [shortEdited, setShortEdited] = useState(!!account.shortName && account.shortName !== autoShortName(account.fullName));
  const [role, setRole] = useState<AccountRole>(account.role);
  const [employeeId, setEmployeeId] = useState(account.employeeId ?? '');
  const [perms, setPerms] = useState<PermissionSet>(account.permissions);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const canRole = isOwner && !mine;
  const canPerms = isOwner && !mine && account.role !== 'owner';
  const canEmployee = !mine && employees.length > 0;
  const auto = autoShortName(fullName);
  const shown = shortEdited ? short : auto;
  const raising = RANK[role] > RANK[account.role];
  const permsChanged = useMemo(() => PERMISSION_KEYS.some(k => perms[k] !== account.permissions[k]), [perms, account.permissions]);

  const save = async () => {
    if (normalizeFullName(fullName).length < 2) return showToast('Vui lòng nhập họ và tên đầy đủ.', 'error');
    if (password) {
      const problem = passwordProblem(password);
      if (problem) return showToast(problem, 'error');
      if (mine && passwordStrength(password).level === 'weak') return showToast('Mật khẩu còn yếu — thêm chữ hoa, số hoặc dài hơn.', 'error');
    }
    setBusy(true);
    try {
      const fail = (msg?: string) => { showToast(msg || 'Không lưu được.', 'error'); return false; };
      const nameChanged = normalizeFullName(fullName) !== account.fullName || shown !== account.shortName;
      if (nameChanged) {
        if (mine) { const r = await saveMyProfile(fullName, shortEdited ? short : ''); if (!r.ok) return fail(r.error); }
        else { const r = await call('PATCH', `/api/auth/accounts/${account.id}/profile`, { fullName, shortName: shortEdited ? short : '' }); if (!r.ok) return fail(r.json.error); }
      }
      if (canRole && role !== account.role) { const r = await call('PATCH', `/api/auth/accounts/${account.id}/role`, { role }); if (!r.ok) return fail(r.json.error); }
      if (canEmployee && employeeId !== (account.employeeId ?? '')) { const r = await call('PATCH', `/api/auth/accounts/${account.id}/employee`, { employeeId: employeeId || null }); if (!r.ok) return fail(r.json.error); }
      if (canPerms && permsChanged) { const r = await call('PATCH', `/api/auth/accounts/${account.id}/permissions`, { permissions: perms }); if (!r.ok) return fail(r.json.error); }
      if (password) {
        if (mine) { const r = await changeMyPassword(password); if (!r.ok) return fail(r.error); }
        else { const r = await call('PATCH', `/api/auth/accounts/${account.id}/password`, { password }); if (!r.ok) return fail(r.json.error); onPasswordReset(loginOf(account.email), password); }
      }
      showToast('Đã lưu thay đổi.', 'success');
      onSaved();
      return true;
    } catch {
      showToast('Lỗi kết nối server.', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Sửa tài khoản — ${account.fullName || loginOf(account.email)}`} onClose={onClose} wide footer={<><Btn onClick={onClose}>Hủy</Btn><Btn primary busy={busy} onClick={() => void save()}>{raising ? 'Lưu và nâng quyền' : 'Lưu thay đổi'}</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className={labelCls}>Họ và tên <span className="text-rose-500">*</span></span>
          <input value={fullName} onChange={e => setFullName(e.target.value)} maxLength={60} placeholder="Họ và tên đầy đủ" className={inputCls} /></label>
        <label className="block"><span className={labelCls}>Tên gọi (lời chào, menu)</span>
          <input value={shown} onChange={e => { setShort(e.target.value); setShortEdited(true); }} maxLength={30} placeholder="Tự lấy chữ cuối" className={inputCls} /></label>
        <p className="-mt-1 text-xs text-slate-500 sm:col-span-2">Gọi là: <b className="text-slate-700">{shown || '—'}</b>{shortEdited && <button type="button" onClick={() => setShortEdited(false)} className="ml-2 text-indigo-600 hover:underline">Dùng tên tự động</button>}</p>
        <div className="sm:col-span-2"><span className={labelCls}>Tên đăng nhập</span><p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">{loginOf(account.email)}</p></div>
      </div>

      {canRole && (
        <div>
          <span className={labelCls}>Chức vụ</span>
          <div className="grid gap-2 sm:grid-cols-3">
            {ROLES.map(r => (
              <button key={r} type="button" onClick={() => setRole(r)} className={`rounded-xl border p-2.5 text-left ${role === r ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                <span className="text-xs font-semibold text-slate-800">{ROLE_INFO[r].label}</span>
                <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{ROLE_INFO[r].desc}</span>
              </button>
            ))}
          </div>
          {raising && <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-xs text-amber-800"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />Nâng lên <b>{ROLE_INFO[role].label}</b>: {ROLE_INFO[role].desc} Chỉ làm khi bạn thật sự tin tưởng người này.</p>}
        </div>
      )}

      {canEmployee && (
        <label className="block"><span className={labelCls}>Liên kết nhân viên trong Nhân sự</span>
          <select value={employeeId} onChange={e => setEmployeeId(e.target.value)} className={inputCls}>
            <option value="">— Không liên kết —</option>
            {employees.map(emp => <option key={emp.id} value={emp.id}>{emp.name}{emp.position ? ` · ${emp.position}` : ''}</option>)}
          </select></label>
      )}

      {canPerms && (
        <div>
          <span className={labelCls}>Quyền chi tiết (mặc định theo chức vụ {ROLE_INFO[account.role].label})</span>
          <ul className="space-y-1 rounded-xl bg-slate-50 p-2">
            {PERMISSION_KEYS.map(k => (
              <li key={k}><label className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-white">
                <input type="checkbox" checked={perms[k]} onChange={e => setPerms({ ...perms, [k]: e.target.checked })} className="mt-0.5" />
                <span><span className="text-xs font-medium text-slate-700">{PERMISSION_LABEL[k].title}</span><span className="block text-[11px] text-slate-500">{PERMISSION_LABEL[k].hint}</span></span>
              </label></li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <span className={labelCls}>{mine ? 'Đổi mật khẩu của tôi' : 'Đặt lại mật khẩu'} (để trống nếu không đổi)</span>
        <PasswordField value={password} onChange={setPassword} placeholder="Mật khẩu mới (từ 8 ký tự)" />
        {!mine && password && <p className="mt-1 text-xs text-slate-500">Tài khoản sẽ bị đăng xuất khỏi các thiết bị cũ và phải tự đặt lại mật khẩu ở lần đăng nhập sau.</p>}
      </div>
    </Modal>
  );
}
