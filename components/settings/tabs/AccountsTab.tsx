import { createPortal } from 'react-dom';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { History, Loader2, Plus, RefreshCw } from 'lucide-react';
import { useToast } from '../../ui/Toast';
import { getAuthHeaders } from '../../../services/apiService';
import { useMyAccount } from '../../../services/myAccount';
import { ROLE_INFO, describeAuditEntry, isStaleAccount, relativeTime, type AccountRole } from '../../../src/lib/accountProfile';
import { ListPagePagination, ListPageTable, ListPageToolbar, DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS, type TableColumn } from '../../shared';
import { SETTINGS_FOOTER_SLOT_ID } from '../settingsFooterSlot';
import { Avatar, ROLE_COLOR } from './accountsParts';
import AccountDetail from './accounts/AccountDetail';
import { CreateAccountModal, EditAccountModal, HandoverBox, Modal } from './accounts/AccountModals';
import { absTime, loginOf, type Account, type ApiCall, type AuditEntry, type EmployeeLite } from './accounts/types';

type SortKey = 'name' | 'role' | 'lastSignIn';
const ROLE_ORDER: Record<AccountRole, number> = { owner: 0, manager: 1, cashier: 2 };
const selectCls = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 outline-none';

/** Cài đặt › Quản lý tài khoản — danh sách kiểu trang Khách hàng: bấm dòng để xem chi tiết, Sửa trong chi tiết. */
export default function AccountsTab({ employees = [] }: { employees?: EmployeeLite[] }) {
  const { showToast } = useToast();
  const me = useMyAccount();
  const isOwner = me.role === 'owner';

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [handover, setHandover] = useState<{ login: string; password: string } | null>(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | AccountRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'locked' | 'never'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('role');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [showAllAudit, setShowAllAudit] = useState(false);
  const [audit, setAudit] = useState<AuditEntry[] | null>(null);
  const [footerSlot, setFooterSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setFooterSlot(document.getElementById(SETTINGS_FOOTER_SLOT_ID)); return () => setFooterSlot(null); }, []);

  const call: ApiCall = useCallback(async (method, path, body) => {
    const res = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, json };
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
      const r = await call('GET', '/api/auth/audit?limit=200');
      if (r.ok) setAudit((r.json.entries as AuditEntry[]) || []);
    } catch { /* nhật ký không chặn trang */ }
  }, [call]);

  useEffect(() => { void loadAccounts(); }, [loadAccounts]);
  // Nhật ký tải khi mở chi tiết / nhật ký chung lần đầu
  useEffect(() => { if ((detailId || showAllAudit) && !audit) void loadAudit(); }, [detailId, showAllAudit, audit, loadAudit]);

  const empById = useMemo(() => new Map(employees.map(e => [e.id, e])), [employees]);
  const activeEmployees = useMemo(() => employees.filter(e => !e.resignedDate), [employees]);
  const canManage = (a: Account) => a.id !== me.userId && (isOwner || a.role === 'cashier');

  const refreshAll = useCallback(() => { void loadAccounts(); void loadAudit(); }, [loadAccounts, loadAudit]);

  const act = async (fn: () => ReturnType<ApiCall>, okMsg: string, after?: () => void) => {
    setBusy(true);
    try {
      const r = await fn();
      if (!r.ok) return showToast(r.json.error || 'Thao tác không thành công.', 'error');
      showToast(okMsg, 'success');
      after?.();
      refreshAll();
    } catch {
      showToast('Lỗi kết nối server.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const counts = useMemo(() => {
    const c = { owner: 0, manager: 0, cashier: 0 };
    accounts.forEach(a => { c[a.role] = (c[a.role] ?? 0) + 1; });
    return { ...c, locked: accounts.filter(a => a.banned).length, missing: accounts.filter(a => a.missingFullName).length };
  }, [accounts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('vi');
    const list = accounts.filter(a => {
      if (roleFilter !== 'all' && a.role !== roleFilter) return false;
      if (statusFilter === 'active' && a.banned) return false;
      if (statusFilter === 'locked' && !a.banned) return false;
      if (statusFilter === 'never' && a.lastSignIn) return false;
      return !q || [a.fullName, a.shortName, a.email, ROLE_INFO[a.role]?.label].join(' ').toLocaleLowerCase('vi').includes(q);
    });
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((x, y) => {
      if (sortKey === 'role') return (ROLE_ORDER[x.role] - ROLE_ORDER[y.role]) * dir || (x.fullName || x.email).localeCompare(y.fullName || y.email, 'vi');
      if (sortKey === 'lastSignIn') return ((Date.parse(x.lastSignIn || '') || 0) - (Date.parse(y.lastSignIn || '') || 0)) * dir;
      return (x.fullName || x.email).localeCompare(y.fullName || y.email, 'vi') * dir;
    });
  }, [accounts, search, roleFilter, statusFilter, sortKey, sortDir]);

  useEffect(() => setPage(1), [search, roleFilter, statusFilter, pageSize]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleSort = (key: string) => {
    const k = key as SortKey;
    if (k === sortKey) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(k); setSortDir('asc'); }
  };

  const columns: TableColumn<Account>[] = [
    {
      key: 'name', label: 'Họ và tên', sortable: true,
      render: a => (
        <div className="flex items-center gap-3 py-0.5">
          <Avatar name={a.fullName || loginOf(a.email)} role={a.role} locked={a.banned} size={36} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`truncate text-sm font-medium ${a.banned ? 'text-slate-400' : 'text-slate-800'}`}>{a.fullName || loginOf(a.email)}</span>
              {a.id === me.userId && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-600">Bạn</span>}
              {a.missingFullName && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">Chưa có họ tên</span>}
            </div>
            {a.fullName && a.shortName && <p className="text-xs text-slate-400">gọi là {a.shortName}</p>}
          </div>
        </div>
      ),
    },
    { key: 'login', label: 'Tên đăng nhập', render: a => <span className="block max-w-[9rem] truncate text-sm text-slate-600" title={loginOf(a.email)}>{loginOf(a.email)}</span> },
    { key: 'role', label: 'Chức vụ', sortable: true, render: a => <span className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${ROLE_COLOR[a.role].chip}`}>{ROLE_INFO[a.role].label}</span> },
    {
      key: 'status', label: 'Trạng thái', align: 'center',
      render: a => a.banned
        ? <span className="whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500">Đã khóa</span>
        : a.mustChangePassword
          ? <span className="whitespace-nowrap rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-600">Chờ mật khẩu</span>
          : isStaleAccount(a.lastSignIn, a.createdAt)
            ? <span className="whitespace-nowrap rounded-full bg-orange-50 px-2.5 py-0.5 text-[11px] font-semibold text-orange-600">Lâu không dùng</span>
            : <span className="whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600">Hoạt động</span>,
    },
    { key: 'lastSignIn', label: 'Đăng nhập cuối', sortable: true, render: a => <span className="text-sm text-slate-500" title={absTime(a.lastSignIn)}>{a.lastSignIn ? relativeTime(a.lastSignIn) : 'Chưa từng'}</span> },
  ];

  const detail = accounts.find(a => a.id === detailId) ?? null;
  const editing = accounts.find(a => a.id === editId) ?? null;
  const deleting = accounts.find(a => a.id === deleteId) ?? null;

  return (
    <div className="space-y-4">
      {handover && <HandoverBox login={handover.login} password={handover.password} onClose={() => setHandover(null)} />}

      <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
        <ListPageToolbar
          searchTerm={search}
          onSearchChange={setSearch}
          searchPlaceholder="Tìm theo tên hoặc tên đăng nhập…"
          rightActions={
            <>
              <button type="button" onClick={() => setShowAllAudit(true)} className="flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-slate-100"><History className="h-4 w-4" />Nhật ký</button>
              <button type="button" onClick={refreshAll} title="Tải lại" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} /></button>
              <button type="button" onClick={() => setShowCreate(true)} className="flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700"><Plus className="h-4 w-4" />Thêm tài khoản</button>
            </>
          }
        />

        {!isLoading && accounts.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-slate-100 bg-white px-5 py-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700">
              {accounts.length} tài khoản: {[counts.owner && `${counts.owner} chủ`, counts.manager && `${counts.manager} quản lý`, counts.cashier && `${counts.cashier} thu ngân`].filter(Boolean).join(', ')}
            </span>
            {counts.locked > 0 && <span>{counts.locked} đã khóa</span>}
            {counts.missing > 0 && <span className="text-amber-700">{counts.missing} chưa có họ tên — mở dòng rồi bấm “Sửa” để điền</span>}
            <span className="ml-auto flex items-center gap-2">
              <select value={roleFilter} onChange={e => setRoleFilter(e.target.value as typeof roleFilter)} aria-label="Lọc theo chức vụ" className={selectCls}>
                <option value="all">Mọi chức vụ</option>
                {(['owner', 'manager', 'cashier'] as AccountRole[]).map(r => <option key={r} value={r}>{ROLE_INFO[r].label}</option>)}
              </select>
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as typeof statusFilter)} aria-label="Lọc theo trạng thái" className={selectCls}>
                <option value="all">Mọi trạng thái</option>
                <option value="active">Đang hoạt động</option>
                <option value="locked">Đã khóa</option>
                <option value="never">Chưa từng đăng nhập</option>
              </select>
            </span>
          </div>
        )}

        <div className="overflow-auto">
          <ListPageTable
            columns={columns}
            data={paginated}
            keyExtractor={a => a.id}
            sortKey={sortKey}
            sortDirection={sortDir}
            onSort={handleSort}
            isLoading={isLoading}
            onRowClick={a => setDetailId(prev => (prev === a.id ? null : a.id))}
            expandedRowId={detail?.id}
            expandedRowContent={
              detail ? (
                <AccountDetail
                  key={detail.id}
                  account={detail}
                  mine={detail.id === me.userId}
                  canManage={canManage(detail)}
                  isOwner={isOwner}
                  employee={detail.employeeId ? empById.get(detail.employeeId) : undefined}
                  audit={audit}
                  busy={busy}
                  onClose={() => setDetailId(null)}
                  onEdit={() => setEditId(detail.id)}
                  onToggleLock={() => void act(() => call('PATCH', `/api/auth/accounts/${detail.id}/ban`, { locked: !detail.banned }), detail.banned ? 'Đã mở khóa tài khoản.' : 'Đã khóa tài khoản.')}
                  onLogoutDevices={() => void act(() => call('POST', `/api/auth/accounts/${detail.id}/logout`), 'Đã đăng xuất mọi thiết bị của tài khoản này.')}
                  onDelete={() => setDeleteId(detail.id)}
                />
              ) : null
            }
            emptyState={<p className="text-sm text-slate-400">{accounts.length === 0 ? 'Chưa có tài khoản nào.' : 'Không có tài khoản phù hợp với bộ lọc.'}</p>}
          />
        </div>

      </div>

      {/* Phân trang nằm ở khung riêng cố định dưới đáy trang Cài đặt */}
      {footerSlot && createPortal(
        <ListPagePagination
          currentPage={page}
          totalPages={totalPages}
          pageSize={pageSize}
          totalItems={filtered.length}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
        />,
        footerSlot
      )}

      <p className="text-[11px] leading-relaxed text-slate-400">
        Tài khoản đã từng đăng nhập không xóa được — hãy khóa để giữ tên trên hóa đơn và nhật ký cũ. Quản lý chỉ thao tác được trên tài khoản thu ngân.
      </p>

      {showCreate && (
        <CreateAccountModal isOwner={isOwner} employees={activeEmployees} call={call} onClose={() => setShowCreate(false)}
          onCreated={(login, password) => { setShowCreate(false); setHandover({ login, password }); refreshAll(); }} />
      )}

      {editing && (
        <EditAccountModal key={editing.id} account={editing} isOwner={isOwner} mine={editing.id === me.userId} employees={activeEmployees} call={call}
          onClose={() => setEditId(null)} onSaved={() => { setEditId(null); refreshAll(); }}
          onPasswordReset={(login, password) => setHandover({ login, password })} />
      )}

      {deleting && (
        <Modal title="Xóa tài khoản" onClose={() => setDeleteId(null)}
          footer={<>
            <button type="button" onClick={() => setDeleteId(null)} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">Hủy</button>
            <button type="button" disabled={busy} onClick={() => void act(() => call('DELETE', `/api/auth/accounts/${deleting.id}`), 'Đã xóa tài khoản.', () => { setDeleteId(null); setDetailId(null); })}
              className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm text-white hover:bg-rose-700 disabled:opacity-50">{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Xóa</button>
          </>}>
          <p className="text-sm text-slate-600">Xóa vĩnh viễn tài khoản <b>{deleting.fullName || loginOf(deleting.email)}</b>? Tài khoản chưa từng đăng nhập nên xóa được; thao tác này không thể hoàn tác.</p>
        </Modal>
      )}

      {showAllAudit && (
        <Modal title="Nhật ký tài khoản" wide onClose={() => setShowAllAudit(false)} footer={<button type="button" onClick={() => setShowAllAudit(false)} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">Đóng</button>}>
          {!audit ? <p className="text-sm text-slate-400">Đang tải…</p> : audit.length === 0 ? <p className="text-sm text-slate-400">Chưa có thao tác nào được ghi lại.</p> : (
            <ul className="divide-y divide-slate-100">
              {audit.map(e => (
                <li key={e.id} className="flex items-baseline justify-between gap-3 py-2 text-xs">
                  <span className="text-slate-700">{describeAuditEntry(e)}</span>
                  <span className="shrink-0 text-slate-400" title={absTime(e.created_at)}>{relativeTime(e.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}
    </div>
  );
}
