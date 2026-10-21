import React, { useState } from 'react';
import { Check, Edit2, Lock, LogOut, Trash2, Unlock, X } from 'lucide-react';
import {
  PERMISSION_KEYS, PERMISSION_LABEL, ROLE_INFO, describeAuditEntry, isStaleAccount, relativeTime,
} from '../../../../src/lib/accountProfile';
import { Avatar, ROLE_COLOR } from '../accountsParts';
import { absTime, loginOf, type Account, type AuditEntry, type EmployeeLite } from './types';

const TABS = [
  { id: 'info', label: 'Thông tin' },
  { id: 'perms', label: 'Quyền' },
  { id: 'audit', label: 'Nhật ký' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const FieldRow: React.FC<{ label: string; value?: React.ReactNode }> = ({ label, value }) => (
  <div className="border-b border-slate-100 py-3">
    <p className="mb-0.5 text-xs text-slate-400">{label}</p>
    <p className={`text-[14px] ${value ? 'text-slate-800' : 'text-slate-400'}`}>{value || 'Chưa có'}</p>
  </div>
);

interface Props {
  account: Account;
  mine: boolean;
  canManage: boolean;
  isOwner: boolean;
  employee?: EmployeeLite;
  audit: AuditEntry[] | null;
  busy: boolean;
  onClose: () => void;
  onEdit: () => void;
  onToggleLock: () => void;
  onLogoutDevices: () => void;
  onDelete: () => void;
}

/** Trang chi tiết tài khoản — mở ngay dưới dòng, cùng kiểu với chi tiết khách hàng. */
const AccountDetail: React.FC<Props> = ({ account: a, mine, canManage, isOwner, employee, audit, busy, onClose, onEdit, onToggleLock, onLogoutDevices, onDelete }) => {
  const [tab, setTab] = useState<TabId>('info');
  const stale = !a.banned && isStaleAccount(a.lastSignIn, a.createdAt);
  const myAudit = (audit ?? []).filter(e => e.record_id === a.id);
  const status = a.banned ? 'Đã khóa' : a.mustChangePassword ? 'Chờ đặt mật khẩu' : 'Đang hoạt động';

  return (
    <div className="animate-in slide-in-from-top-2 bg-white duration-200">
      <div className="rounded-t-lg border-b border-slate-200 bg-white">
        <div className="flex items-center px-4">
          {TABS.map(t => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)}
              className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm font-normal transition-colors ${tab === t.id ? 'border-indigo-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
              {t.label}
            </button>
          ))}
          <div className="flex-1" />
          <button type="button" onClick={onClose} aria-label="Đóng chi tiết" className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"><X className="h-4 w-4" /></button>
        </div>
      </div>

      <div className="max-h-[600px] overflow-auto bg-slate-50">
        {tab === 'info' && (
          <div className="space-y-3 p-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex gap-5">
                <Avatar name={a.fullName || loginOf(a.email)} role={a.role} locked={a.banned} size={80} />
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-3">
                    <h2 className="text-[18px] font-bold text-slate-900">{a.fullName || loginOf(a.email)}</h2>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${ROLE_COLOR[a.role].chip}`}>{ROLE_INFO[a.role].label}</span>
                    {mine && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-600">Bạn</span>}
                  </div>
                  <div className="mb-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    <span>Tên gọi: <span className="text-slate-700">{a.shortName || '—'}</span></span>
                    <span className="text-slate-300">|</span>
                    <span>Ngày tạo: <span className="text-slate-700">{absTime(a.createdAt)}</span></span>
                    <span className="text-slate-300">|</span>
                    <span>Trạng thái: <span className={a.banned ? 'text-rose-600' : 'text-slate-700'}>{status}</span></span>
                  </div>
                  {a.missingFullName && <p className="text-xs text-amber-700">Chưa có họ tên — bấm “Sửa” để điền, hóa đơn và báo cáo mới hiện đúng tên.</p>}
                  {stale && <p className="text-xs text-orange-600">Lâu không đăng nhập — cân nhắc khóa nếu không còn dùng.</p>}
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="grid grid-cols-3 gap-x-6">
                <FieldRow label="Tên đăng nhập" value={loginOf(a.email)} />
                <FieldRow label="Chức vụ" value={ROLE_INFO[a.role].label} />
                <FieldRow label="Đăng nhập gần nhất" value={a.lastSignIn ? <>{relativeTime(a.lastSignIn)}<span className="block text-xs text-slate-400">{absTime(a.lastSignIn)}</span></> : 'Chưa từng đăng nhập'} />
                <FieldRow label="Nhân viên liên kết" value={employee ? `${employee.name}${employee.position ? ` · ${employee.position}` : ''}` : null} />
                <FieldRow label="Mật khẩu" value={a.mustChangePassword ? 'Đang chờ nhân viên tự đặt' : 'Đã tự đặt'} />
                <div />
              </div>
              <FieldRow label="Chức vụ này được làm gì" value={ROLE_INFO[a.role].desc} />
            </div>
          </div>
        )}

        {tab === 'perms' && (
          <div className="p-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="mb-2 text-xs text-slate-500">
                {a.role === 'owner' ? 'Chủ cửa hàng luôn có đủ quyền.' : a.hasCustomPermissions ? 'Quyền đã được tùy chỉnh riêng cho tài khoản này.' : `Đang dùng quyền mặc định của chức vụ ${ROLE_INFO[a.role].label}.`}
                {isOwner && a.role !== 'owner' && !mine && ' Bấm “Sửa” để đổi.'}
              </p>
              <ul className="divide-y divide-slate-100">
                {PERMISSION_KEYS.map(k => (
                  <li key={k} className="flex items-center justify-between gap-3 py-2.5">
                    <span><span className="text-sm text-slate-800">{PERMISSION_LABEL[k].title}</span><span className="block text-xs text-slate-400">{PERMISSION_LABEL[k].hint}</span></span>
                    {a.permissions[k]
                      ? <span className="flex items-center gap-1 text-xs font-medium text-emerald-600"><Check className="h-4 w-4" />Được</span>
                      : <span className="flex items-center gap-1 text-xs text-slate-400"><X className="h-4 w-4" />Không</span>}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {tab === 'audit' && (
          <div className="p-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              {!audit ? <p className="text-xs text-slate-400">Đang tải…</p> : myAudit.length === 0 ? <p className="text-xs text-slate-400">Chưa có thao tác nào được ghi lại cho tài khoản này.</p> : (
                <ul className="divide-y divide-slate-100">
                  {myAudit.map(e => (
                    <li key={e.id} className="flex items-baseline justify-between gap-3 py-2 text-xs">
                      <span className="text-slate-700">{describeAuditEntry(e)}</span>
                      <span className="shrink-0 text-slate-400" title={absTime(e.created_at)}>{relativeTime(e.created_at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-6 py-3">
        {canManage && !a.lastSignIn ? (
          <button type="button" onClick={onDelete} disabled={busy} className="flex items-center gap-1.5 text-sm text-slate-500 transition-colors hover:text-rose-600 disabled:opacity-50"><Trash2 className="h-4 w-4" />Xóa</button>
        ) : <span className="text-xs text-slate-400">{canManage ? 'Đã từng đăng nhập — chỉ khóa, không xóa được.' : ''}</span>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {(canManage || mine) && (
            <button type="button" onClick={onEdit} className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white transition-colors hover:bg-indigo-700"><Edit2 className="h-3.5 w-3.5" />Sửa</button>
          )}
          {canManage && (
            <>
              <button type="button" onClick={onLogoutDevices} disabled={busy} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50"><LogOut className="h-3.5 w-3.5" />Đăng xuất thiết bị</button>
              <button type="button" onClick={onToggleLock} disabled={busy} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50">
                {a.banned ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}{a.banned ? 'Mở khóa' : 'Khóa tài khoản'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default AccountDetail;
