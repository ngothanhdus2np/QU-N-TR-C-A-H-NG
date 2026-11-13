import React, { useMemo, useState, useEffect } from 'react';
import {
  Search,
  Plus,
  X,
  Trash2,
  Star,
  Users,
} from 'lucide-react';
import {
  ListPageLayout,
  ListPageTable,
  ListPagePagination,
  FilterSection,
  FilterDateRange,
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  type TableColumn,
} from '../shared';
import type { POSCustomer, POSOrder, CustomerDebtRecord, AppDataSurgicalUpdate } from '../../types';
import { generateId } from '../../src/lib';
import POSQuickCustomerModal, { type QuickCustomerForm } from '../pos/POSQuickCustomerModal';
import CustomerDetailPage from './CustomerDetailPage';
import { apiService, type CustomerStatRow } from '../../services/apiService';
import { useGlobalSearchHandoff } from '../../hooks/useGlobalSearchHandoff';
import { useToast } from '../ui/Toast';
import { translateError } from '../../services/errorMessages';
import {
  getCustomerDeleteBlock,
  customerDeleteBlockMessage,
  splitDeletableCustomers,
} from '../../src/lib/customerDeleteGuard';

interface Props {
  customers: POSCustomer[];
  customerDebtHistory?: CustomerDebtRecord[];
  onUpdateCustomers: (list: POSCustomer[]) => void;
  onUpdateSurgical?: (updates: AppDataSurgicalUpdate[]) => Promise<void>;
  isLoading?: boolean;
}

const fmt = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 0 });
const parseMoney = (s: string) => {
  const n = parseFloat(s.replace(/\./g, '').replace(/,/g, ''));
  return isNaN(n) ? null : n;
};
const toTime = (value?: string) => {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
};
const inDateRange = (value: string | undefined, from: string, to: string) => {
  const time = toTime(value);
  if (time == null) return false;
  const fromTime = from ? new Date(`${from}T00:00:00`).getTime() : null;
  const toTimeValue = to ? new Date(`${to}T23:59:59`).getTime() : null;
  if (fromTime != null && time < fromTime) return false;
  if (toTimeValue != null && time > toTimeValue) return false;
  return true;
};

const TIER_OPTIONS = ['Tất cả các nhóm', 'Standard', 'Silver', 'Gold', 'Diamond'] as const;
const TIER_BADGE: Record<string, string> = {
  Diamond: 'bg-indigo-100 text-indigo-700',
  Gold: 'bg-amber-100 text-amber-700',
  Silver: 'bg-slate-200 text-slate-600',
  Standard: 'bg-slate-100 text-slate-500',
};

const emptyForm = (): Partial<POSCustomer> => ({
  name: '',
  phone: '',
  email: '',
  address: '',
  notes: '',
  points: 0,
  totalSpent: 0,
  debtAmount: 0,
  tier: 'Standard',
});

const emptyPOSForm = (): QuickCustomerForm => ({
  code: '',
  name: '',
  phone: '',
  group: '',
  birthday: '',
  gender: '',
  address: '',
  province: '',
  district: '',
  ward: '',
  taxCode: '',
  email: '',
  facebook: '',
  notes: '',
});

const CustomerListPage: React.FC<Props> = ({
  customers,
  customerDebtHistory = [],
  onUpdateCustomers,
  onUpdateSurgical,
  isLoading = false,
}) => {
  const { showToast } = useToast();
  // Số liệu bán/nợ/giao dịch cuối theo khách hàng — tính sẵn ở server (GET /api/data/customer-stats)
  // thay vì kéo hết pos_orders về client rồi tính bằng JS (nguyên nhân trang này từng chậm hơn
  // hẳn trang Hàng hoá dù ít bản ghi hơn). Xem docs/business-knowledge/FORMULAS.md.
  const [statsMap, setStatsMap] = useState<Map<string, CustomerStatRow>>(new Map());
  const [statsLoading, setStatsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    apiService.fetchCustomerStats().then(rows => {
      if (cancelled) return;
      setStatsMap(new Map(rows.map(r => [r.customerId, r])));
      setStatsLoading(false);
    }).catch(() => { if (!cancelled) setStatsLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('Tất cả các nhóm');
  const [customerType, setCustomerType] = useState<'all' | 'individual' | 'company'>('all');
  const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [createdFrom, setCreatedFrom] = useState('');
  const [createdTo, setCreatedTo] = useState('');
  const [birthdayFrom, setBirthdayFrom] = useState('');
  const [birthdayTo, setBirthdayTo] = useState('');
  const [lastTxnFrom, setLastTxnFrom] = useState('');
  const [lastTxnTo, setLastTxnTo] = useState('');
  const [spentFrom, setSpentFrom] = useState('');
  const [spentTo, setSpentTo] = useState('');
  const [minSpent, setMinSpent] = useState('');
  const [maxSpent, setMaxSpent] = useState('');
  const [minDebt, setMinDebt] = useState('');
  const [maxDebt, setMaxDebt] = useState('');
  const [debtOnlyFilter, setDebtOnlyFilter] = useState(false);
  const [minPoints, setMinPoints] = useState('');
  const [maxPoints, setMaxPoints] = useState('');
  const [deliveryArea, setDeliveryArea] = useState('');
  const [creatorSearch, setCreatorSearch] = useState('');
  const [sortKey, setSortKey] = useState('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  useGlobalSearchHandoff('customers', term => {
    setSearch(term);
    setPage(1);
  });
  const [showAddModal, setShowAddModal] = useState(false);
  const [showPOSModal, setShowPOSModal] = useState(false);
  const [posForm, setPosForm] = useState<QuickCustomerForm>(emptyPOSForm());
  const [editCustomer, setEditCustomer] = useState<POSCustomer | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [detailCustomer, setDetailCustomer] = useState<POSCustomer | null>(null);
  const [formData, setFormData] = useState<Partial<POSCustomer>>(emptyForm());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Đơn hàng chi tiết chỉ fetch cho 1 khách khi mở dòng chi tiết (CustomerDetailPage) — không
  // còn cần kéo toàn bộ orders của shop chỉ để hiển thị lịch sử của 1 khách.
  const [detailOrders, setDetailOrders] = useState<POSOrder[]>([]);
  useEffect(() => {
    const customerId = detailCustomer?.id;
    if (!customerId) { setDetailOrders([]); return; }
    let cancelled = false;
    apiService.fetchOrdersForCustomer(customerId).then(data => {
      if (!cancelled) setDetailOrders(data);
    }).catch(() => { if (!cancelled) setDetailOrders([]); });
    return () => { cancelled = true; };
  }, [detailCustomer?.id]);

  // Stable code map (sorted by id for consistency)
  const codeMap = useMemo(() => {
    const map = new Map<string, string>();
    [...customers]
      .sort((a, b) => a.id.localeCompare(b.id))
      .forEach((c, i) => map.set(c.id, `KH${String(i + 1).padStart(6, '0')}`));
    return map;
  }, [customers]);

  // Per-customer order stats — lấy trực tiếp từ statsMap (đã tổng hợp sẵn ở server)
  const orderStats = useMemo(() => {
    const map = new Map<string, { sold: number; returned: number }>();
    statsMap.forEach((s, id) => map.set(id, { sold: s.sold, returned: s.returned }));
    return map;
  }, [statsMap]);

  // Per-customer debt — server đã merge customer_debt_history và floor tại 0, xem
  // routes/data.ts GET /api/data/customer-stats (công thức khớp debtStats cũ ở đây).
  const debtStats = useMemo(() => {
    const map = new Map<string, number>();
    statsMap.forEach((s, id) => { if (s.debt > 0) map.set(id, s.debt); });
    return map;
  }, [statsMap]);

  const lastTransactionMap = useMemo(() => {
    const map = new Map<string, string>();
    statsMap.forEach((s, id) => { if (s.lastTransactionDate) map.set(id, s.lastTransactionDate); });
    return map;
  }, [statsMap]);

  // Spent-in-range chỉ tính khi user chọn khoảng ngày — gọi lại /api/data/customer-stats kèm
  // date_from/date_to thay vì lọc allOrders trên client.
  const [spentInRangeMap, setSpentInRangeMap] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    if (!spentFrom && !spentTo) { setSpentInRangeMap(new Map()); return; }
    let cancelled = false;
    apiService.fetchCustomerStats(spentFrom, spentTo).then(rows => {
      if (cancelled) return;
      const map = new Map<string, number>();
      rows.forEach(r => { if (r.spentInRange > 0) map.set(r.customerId, r.spentInRange); });
      setSpentInRangeMap(map);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [spentFrom, spentTo]);

  // Filtered + sorted list
  const filtered = useMemo(() => {
    let list = [...customers];
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        c =>
          c.name.toLowerCase().includes(q) ||
          (c.phone || '').includes(q) ||
          (codeMap.get(c.id) || '').toLowerCase().includes(q)
      );
    }
    if (groupFilter !== 'Tất cả các nhóm') list = list.filter(c => c.tier === groupFilter);
    if (customerType !== 'all') {
      list = list.filter(c => {
        const type = c.customerType || (c.taxCode || c.companyName ? 'company' : 'individual');
        return type === customerType;
      });
    }
    if (genderFilter !== 'all') list = list.filter(c => c.gender === genderFilter);
    if (statusFilter !== 'all') {
      list = list.filter(c => (c.status || 'active') === statusFilter);
    }
    if (createdFrom || createdTo) {
      list = list.filter(c => inDateRange(c.createdAt, createdFrom, createdTo));
    }
    if (birthdayFrom || birthdayTo) {
      list = list.filter(c => inDateRange(c.birthday, birthdayFrom, birthdayTo));
    }
    if (lastTxnFrom || lastTxnTo) {
      list = list.filter(c => inDateRange(c.lastVisit || lastTransactionMap.get(c.id), lastTxnFrom, lastTxnTo));
    }
    const minS = parseMoney(minSpent);
    const maxS = parseMoney(maxSpent);
    if (spentFrom || spentTo) {
      // Khi có date range, minSpent/maxSpent áp dụng cho spending trong khoảng — không phải all-time
      list = list.filter(c => {
        const rangeSpent = spentInRangeMap.get(c.id) || 0;
        if (rangeSpent <= 0) return false;
        if (minS != null && rangeSpent < minS) return false;
        if (maxS != null && rangeSpent > maxS) return false;
        return true;
      });
    } else {
      if (minS != null) list = list.filter(c => (orderStats.get(c.id)?.sold ?? 0) >= minS);
      if (maxS != null) list = list.filter(c => (orderStats.get(c.id)?.sold ?? 0) <= maxS);
    }
    if (creatorSearch.trim()) {
      const q = creatorSearch.toLowerCase();
      list = list.filter(c => (c.createdBy || '').toLowerCase().includes(q));
    }

    if (debtOnlyFilter) list = list.filter(c => (debtStats.get(c.id) ?? 0) > 0);
    const minD = parseMoney(minDebt);
    const maxD = parseMoney(maxDebt);
    if (minD != null) list = list.filter(c => (debtStats.get(c.id) ?? 0) >= minD);
    if (maxD != null) list = list.filter(c => (debtStats.get(c.id) ?? 0) <= maxD);

    const minP = parseMoney(minPoints);
    const maxP = parseMoney(maxPoints);
    if (minP != null) list = list.filter(c => c.points >= minP);
    if (maxP != null) list = list.filter(c => c.points <= maxP);

    if (deliveryArea.trim()) {
      const q = deliveryArea.toLowerCase();
      list = list.filter(c => c.address?.toLowerCase().includes(q));
    }

    list.sort((a, b) => {
      let av: string | number = 0,
        bv: string | number = 0;
      if (sortKey === 'name') {
        av = a.name;
        bv = b.name;
      } else if (sortKey === 'phone') {
        av = a.phone;
        bv = b.phone;
      } else if (sortKey === 'debt') {
        av = debtStats.get(a.id) ?? 0;
        bv = debtStats.get(b.id) ?? 0;
      } else if (sortKey === 'spent') {
        av = orderStats.get(a.id)?.sold ?? 0;
        bv = orderStats.get(b.id)?.sold ?? 0;
      } else if (sortKey === 'net') {
        const sa = orderStats.get(a.id);
        const sb = orderStats.get(b.id);
        av = sa ? sa.sold - sa.returned : 0;
        bv = sb ? sb.sold - sb.returned : 0;
      }
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [
    customers,
    search,
    groupFilter,
    customerType,
    genderFilter,
    statusFilter,
    createdFrom,
    createdTo,
    birthdayFrom,
    birthdayTo,
    lastTxnFrom,
    lastTxnTo,
    lastTransactionMap,
    spentFrom,
    spentTo,
    spentInRangeMap,
    creatorSearch,
    minSpent,
    maxSpent,
    debtOnlyFilter,
    minDebt,
    maxDebt,
    minPoints,
    maxPoints,
    deliveryArea,
    sortKey,
    sortDir,
    codeMap,
    orderStats,
    debtStats,
  ]);

  // Summary totals (all filtered, not just current page)
  const totals = useMemo(
    () => ({
      debt: filtered.reduce((s, c) => s + (debtStats.get(c.id) ?? 0), 0),
      spent: filtered.reduce((s, c) => s + (orderStats.get(c.id)?.sold ?? 0), 0),
      net: filtered.reduce((s, c) => {
        const st = orderStats.get(c.id);
        return s + (st ? st.sold - st.returned : 0);
      }, 0),
    }),
    [filtered, orderStats, debtStats]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);
  const hasActiveFilters =
    groupFilter !== 'Tất cả các nhóm' ||
    customerType !== 'all' ||
    genderFilter !== 'all' ||
    statusFilter !== 'all' ||
    !!createdFrom ||
    !!createdTo ||
    !!birthdayFrom ||
    !!birthdayTo ||
    !!lastTxnFrom ||
    !!lastTxnTo ||
    !!spentFrom ||
    !!spentTo ||
    !!minSpent ||
    !!maxSpent ||
    debtOnlyFilter ||
    !!minDebt ||
    !!maxDebt ||
    !!minPoints ||
    !!maxPoints ||
    !!deliveryArea ||
    !!creatorSearch;

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const handleSave = async () => {
    if (!formData.name?.trim()) return;
    if (editCustomer) {
      const updated = customers.map(c =>
        c.id === editCustomer.id ? { ...editCustomer, ...formData } : c
      );
      onUpdateCustomers(updated);
      if (onUpdateSurgical) {
        try {
          await onUpdateSurgical([{ key: 'posCustomers', item: { ...editCustomer, ...formData } }]);
        } catch (err) {
          console.error('[CustomerListPage] handleSave edit failed', err);
        }
      }
      setEditCustomer(null);
    } else {
      const newCustomer: POSCustomer = {
        id: generateId(),
        name: formData.name!,
        phone: formData.phone || '',
        email: formData.email || '',
        address: formData.address || '',
        notes: formData.notes || '',
        points: 0,
        totalSpent: 0,
        debtAmount: 0,
        tier: formData.tier || 'Standard',
        lastVisit: undefined,
        status: 'active',
        customerType: 'individual',
        createdAt: new Date().toISOString(),
      };
      onUpdateCustomers([...customers, newCustomer]);
      if (onUpdateSurgical) {
        try {
          await onUpdateSurgical([{ key: 'posCustomers', item: newCustomer }]);
        } catch (err) {
          console.error('[CustomerListPage] handleSave add failed', err);
        }
      }
    }
    setFormData(emptyForm());
    setShowAddModal(false);
  };

  const handleSaveFromPOS = async () => {
    if (!posForm.name.trim()) return;
    const addressParts = [posForm.address, posForm.ward, posForm.district, posForm.province].filter(Boolean);
    if (editCustomer) {
      const updated: POSCustomer = {
        ...editCustomer,
        name: posForm.name,
        phone: posForm.phone,
        email: posForm.email || undefined,
        address: addressParts.join(', ') || undefined,
        notes: posForm.notes || undefined,
        customerType: posForm.taxCode ? 'company' : editCustomer.customerType || 'individual',
        gender: posForm.gender || undefined,
        birthday: posForm.birthday || undefined,
        taxCode: posForm.taxCode || undefined,
        facebook: posForm.facebook || undefined,
      };
      onUpdateCustomers(customers.map(c => c.id === editCustomer.id ? updated : c));
      if (onUpdateSurgical) {
        try {
          await onUpdateSurgical([{ key: 'posCustomers', item: updated }]);
        } catch (err) {
          console.error('[CustomerListPage] handleSaveFromPOS edit failed', err);
        }
      }
      setEditCustomer(null);
    } else {
      const newCustomer: POSCustomer = {
        id: generateId(),
        name: posForm.name,
        phone: posForm.phone,
        email: posForm.email || undefined,
        address: addressParts.join(', ') || undefined,
        notes: posForm.notes || undefined,
        points: 0,
        totalSpent: 0,
        debtAmount: 0,
        tier: 'Standard',
        status: 'active',
        customerType: posForm.taxCode ? 'company' : 'individual',
        gender: posForm.gender || undefined,
        birthday: posForm.birthday || undefined,
        taxCode: posForm.taxCode || undefined,
        facebook: posForm.facebook || undefined,
        createdAt: new Date().toISOString(),
      };
      onUpdateCustomers([...customers, newCustomer]);
      if (onUpdateSurgical) {
        try {
          await onUpdateSurgical([{ key: 'posCustomers', item: newCustomer }]);
        } catch (err) {
          console.error('[CustomerListPage] handleSaveFromPOS add failed', err);
        }
      }
    }
    setShowPOSModal(false);
    setPosForm(emptyPOSForm());
  };

  // Khách còn nợ / đã có đơn không được xóa (xem src/lib/customerDeleteGuard.ts). Giao diện
  // chặn sớm theo số liệu đã tải; máy chủ chặn lại lần nữa (routes/data.ts) phòng số liệu cũ.
  const debtHistoryCustomerIds = useMemo(
    () => new Set((customerDebtHistory || []).map(r => r.customerId)),
    [customerDebtHistory]
  );
  const deleteTarget = useMemo(
    () => (deleteId ? customers.find(c => c.id === deleteId) ?? null : null),
    [deleteId, customers]
  );
  const deleteBlock = deleteTarget
    ? getCustomerDeleteBlock(deleteTarget, statsMap.get(deleteTarget.id), debtHistoryCustomerIds.has(deleteTarget.id))
    : null;
  const bulkSplit = useMemo(
    () =>
      splitDeletableCustomers(
        customers.filter(c => selectedIds.has(c.id)),
        statsMap,
        debtHistoryCustomerIds
      ),
    [customers, selectedIds, statsMap, debtHistoryCustomerIds]
  );

  const handleDelete = async () => {
    if (!deleteId || statsLoading || deleteBlock) return;
    const id = deleteId;
    setDeleteId(null);
    onUpdateCustomers(customers.filter(c => c.id !== id));
    if (onUpdateSurgical) {
      try {
        await onUpdateSurgical([{ key: 'posCustomers', item: { id }, isDelete: true }]);
      } catch (err) {
        // Máy chủ từ chối (vd khách vừa phát sinh đơn ở máy khác) — updateSurgical đã tự trả
        // khách về danh sách; báo cho người dùng biết thay vì im lặng.
        console.error('[CustomerListPage] handleDelete failed', err);
        showToast(translateError(err, 'Không xóa được khách hàng. Vui lòng thử lại.'), 'error');
      }
    }
  };

  const handleToggleStatus = async (customer: POSCustomer) => {
    const updated: POSCustomer = {
      ...customer,
      status: customer.status === 'inactive' ? 'active' : 'inactive',
    };
    onUpdateCustomers(customers.map(c => (c.id === customer.id ? updated : c)));
    if (onUpdateSurgical) {
      try {
        await onUpdateSurgical([{ key: 'posCustomers', item: updated }]);
      } catch (err) {
        console.error('[CustomerListPage] handleToggleStatus failed', err);
      }
    }
    setDetailCustomer(updated);
  };

  const handleToggleStar = async (customer: POSCustomer) => {
    const newVal = !customer.isStarred;
    const updated = customers.map(c =>
      c.id === customer.id ? { ...c, isStarred: newVal } : c
    );
    onUpdateCustomers(updated);
    if (detailCustomer?.id === customer.id) {
      setDetailCustomer({ ...detailCustomer, isStarred: newVal });
    }
    try {
      await apiService.toggleCustomerStar(customer.id, newVal);
    } catch (err) {
      console.error('[CustomerListPage] toggleStar failed', err);
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    const allOnPage = paginated.map(c => c.id);
    const allSelected = allOnPage.every(id => selectedIds.has(id));
    if (allSelected) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        allOnPage.forEach(id => next.delete(id));
        return next;
      });
    } else {
      setSelectedIds(prev => {
        const next = new Set(prev);
        allOnPage.forEach(id => next.add(id));
        return next;
      });
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0 || statsLoading) return;
    // Chỉ xóa khách xóa được; khách còn nợ / đã có đơn được giữ lại và vẫn đang được chọn.
    const ids = bulkSplit.deletable.map(c => c.id);
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    onUpdateCustomers(customers.filter(c => !idSet.has(c.id)));
    setSelectedIds(new Set(bulkSplit.blocked.map(c => c.id)));
    setDetailCustomer(null);
    if (onUpdateSurgical) {
      try {
        await onUpdateSurgical(ids.map(id => ({ key: 'posCustomers', item: { id }, isDelete: true })));
      } catch (err) {
        console.error('[CustomerListPage] bulkDelete failed', err);
        showToast(translateError(err, 'Không xóa được khách hàng. Vui lòng thử lại.'), 'error');
      }
    }
  };

  const handleBulkChangeGroup = async (tier: POSCustomer['tier']) => {
    if (selectedIds.size === 0) return;
    const updated = customers.map(c =>
      selectedIds.has(c.id) ? { ...c, tier } : c
    );
    onUpdateCustomers(updated);
    if (onUpdateSurgical) {
      try {
        const updates = Array.from(selectedIds).map(id => {
          const c = updated.find(x => x.id === id)!;
          return { key: 'posCustomers' as const, item: c };
        });
        await onUpdateSurgical(updates);
      } catch (err) {
        console.error('[CustomerListPage] bulkChangeGroup failed', err);
      }
    }
    setSelectedIds(new Set());
  };

  const allOnPageSelected = paginated.length > 0 && paginated.every(c => selectedIds.has(c.id));

  // Table columns
  const columns: TableColumn<POSCustomer>[] = [
    {
      key: 'checkbox',
      label: '',
      width: 'w-[44px]',
      align: 'center',
      headerRender: () => (
        <button
          onClick={e => { e.stopPropagation(); handleSelectAll(); }}
          className="flex items-center justify-center w-full"
        >
          <input
            type="checkbox"
            checked={allOnPageSelected}
            onChange={() => {}}
            className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
          />
        </button>
      ),
      render: c => (
        <button
          onClick={e => { e.stopPropagation(); handleToggleSelect(c.id); }}
          className="flex items-center justify-center w-full"
        >
          <input
            type="checkbox"
            checked={selectedIds.has(c.id)}
            onChange={() => {}}
            className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
          />
        </button>
      ),
    },
    {
      key: 'star',
      label: '',
      width: 'w-[44px]',
      align: 'center',
      render: c => (
        <button
          onClick={e => { e.stopPropagation(); handleToggleStar(c); }}
          className="flex items-center justify-center w-full"
        >
          <Star
            className={`w-4 h-4 transition-colors ${
              c.isStarred
                ? 'fill-amber-400 text-amber-400'
                : 'text-slate-300 hover:text-amber-300'
            }`}
          />
        </button>
      ),
    },
    {
      key: 'code',
      label: 'Mã khách hàng',
      width: 'w-[160px]',
      render: c => (
        <span className="text-blue-600 font-normal text-sm">{codeMap.get(c.id) || '—'}</span>
      ),
    },
    {
      key: 'name',
      label: 'Tên khách hàng',
      sortable: true,
      render: c => (
        <div className="flex items-center gap-2">
          <span className="font-normal text-sm text-slate-800">{c.name}</span>
          {c.tier !== 'Standard' && (
            <span
              className={`text-2xs px-1.5 py-0.5 rounded font-medium shrink-0 ${TIER_BADGE[c.tier]}`}
            >
              {c.tier}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'phone',
      label: 'Điện thoại',
      width: 'w-[160px]',
      sortable: true,
      render: c => <span className="text-sm text-slate-600">{c.phone || '—'}</span>,
    },
    {
      key: 'debt',
      label: 'Nợ hiện tại',
      width: 'w-[160px]',
      align: 'right',
      sortable: true,
      render: c => {
        const debt = debtStats.get(c.id) ?? 0;
        return (
          <span
            className={`text-sm font-medium tabular-nums ${debt > 0 ? 'text-rose-600' : 'text-slate-400'}`}
          >
            {fmt(debt)}
          </span>
        );
      },
    },
    {
      key: 'spent',
      label: 'Tổng bán',
      width: 'w-[160px]',
      align: 'right',
      sortable: true,
      render: c => (
        <span className="text-sm tabular-nums text-slate-700">{fmt(orderStats.get(c.id)?.sold ?? 0)}</span>
      ),
    },
    {
      key: 'net',
      label: 'Tổng bán trừ trả hàng',
      width: 'w-[200px]',
      align: 'right',
      sortable: true,
      render: c => {
        const st = orderStats.get(c.id);
        const net = st ? st.sold - st.returned : 0;
        return <span className="text-sm tabular-nums text-slate-700">{fmt(net)}</span>;
      },
    },
  ];

  const pillClass = (active: boolean) =>
    `text-xs px-3 py-1 rounded-full border transition-colors cursor-pointer ${
      active
        ? 'bg-indigo-600 text-white border-indigo-600'
        : 'border-slate-200 text-slate-600 hover:border-blue-300'
    }`;

  const rangeInputs = (
    min: string,
    setMin: (v: string) => void,
    max: string,
    setMax: (v: string) => void
  ) => (
    <div className="space-y-1.5">
      <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden">
        <span className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border-r border-slate-200 shrink-0">
          Từ
        </span>
        <input
          type="text"
          placeholder="Nhập giá trị"
          value={min}
          onChange={e => {
            setMin(e.target.value);
            setPage(1);
          }}
          className="flex-1 px-2.5 py-2 text-xs text-slate-700 placeholder-slate-300 focus:outline-none"
        />
      </div>
      <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden">
        <span className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border-r border-slate-200 shrink-0">
          Tới
        </span>
        <input
          type="text"
          placeholder="Nhập giá trị"
          value={max}
          onChange={e => {
            setMax(e.target.value);
            setPage(1);
          }}
          className="flex-1 px-2.5 py-2 text-xs text-slate-700 placeholder-slate-300 focus:outline-none"
        />
      </div>
    </div>
  );

  const dateRangeInputs = (
    from: string,
    setFrom: (v: string) => void,
    to: string,
    setTo: (v: string) => void
  ) => (
    <FilterDateRange
      startDate={from}
      endDate={to}
      onStartDateChange={date => {
        setFrom(date);
        setPage(1);
      }}
      onEndDateChange={date => {
        setTo(date);
        setPage(1);
      }}
    />
  );

  const sidebar = (
    <div className="flex flex-col overflow-y-auto h-full">
      {/* Nhóm khách hàng */}
      <FilterSection
        title="Nhóm khách hàng"
        action={
          <button
            onClick={() => {
              setFormData(emptyForm());
              setShowAddModal(true);
            }}
            className="text-xs text-blue-600 hover:underline"
          >
            Tạo mới
          </button>
        }
      >
        <select
          value={groupFilter}
          onChange={e => {
            setGroupFilter(e.target.value);
            setPage(1);
          }}
          className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 text-slate-700 bg-white focus:outline-none focus:border-blue-300"
        >
          {TIER_OPTIONS.map(t => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </FilterSection>

      {/* Ngày tạo */}
      <FilterSection title="Ngày tạo">
        {dateRangeInputs(createdFrom, setCreatedFrom, createdTo, setCreatedTo)}
      </FilterSection>

      {/* Người tạo */}
      <FilterSection title="Người tạo">
        <input
          type="text"
          placeholder="Chọn người tạo"
          value={creatorSearch}
          onChange={e => setCreatorSearch(e.target.value)}
          className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 text-slate-700 placeholder-slate-400 focus:outline-none focus:border-blue-300"
        />
      </FilterSection>

      {/* Loại khách hàng */}
      <FilterSection title="Loại khách hàng">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'Tất cả'],
              ['individual', 'Cá nhân'],
              ['company', 'Công ty'],
            ] as const
          ).map(([v, lbl]) => (
            <button
              key={v}
              onClick={() => {
                setCustomerType(v);
                setPage(1);
              }}
              className={pillClass(customerType === v)}
            >
              {lbl}
            </button>
          ))}
        </div>
      </FilterSection>

      {/* Giới tính */}
      <FilterSection title="Giới tính">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'Tất cả'],
              ['male', 'Nam'],
              ['female', 'Nữ'],
            ] as const
          ).map(([v, lbl]) => (
            <button
              key={v}
              onClick={() => {
                setGenderFilter(v);
                setPage(1);
              }}
              className={pillClass(genderFilter === v)}
            >
              {lbl}
            </button>
          ))}
        </div>
      </FilterSection>

      {/* Sinh nhật */}
      <FilterSection title="Sinh nhật">
        {dateRangeInputs(birthdayFrom, setBirthdayFrom, birthdayTo, setBirthdayTo)}
      </FilterSection>

      {/* Ngày giao dịch cuối */}
      <FilterSection title="Ngày giao dịch cuối">
        {dateRangeInputs(lastTxnFrom, setLastTxnFrom, lastTxnTo, setLastTxnTo)}
      </FilterSection>

      {/* Tổng bán */}
      <FilterSection title="Tổng bán">
        <p className="text-xs text-slate-400 mb-1.5">Giá trị</p>
        {rangeInputs(minSpent, setMinSpent, maxSpent, setMaxSpent)}
        <p className="text-xs text-slate-400 mt-3 mb-1.5">Thời gian</p>
        {dateRangeInputs(spentFrom, setSpentFrom, spentTo, setSpentTo)}
      </FilterSection>

      {/* Nợ hiện tại */}
      <FilterSection title="Nợ hiện tại">
        <label className="flex items-center gap-2 cursor-pointer mb-2">
          <input
            type="checkbox"
            checked={debtOnlyFilter}
            onChange={e => { setDebtOnlyFilter(e.target.checked); setPage(1); }}
            className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-400"
          />
          <span className="text-xs text-slate-700">Chỉ khách hàng còn nợ</span>
        </label>
        {rangeInputs(minDebt, setMinDebt, maxDebt, setMaxDebt)}
      </FilterSection>

      {/* Điểm hiện tại */}
      <FilterSection title="Điểm hiện tại">
        {rangeInputs(minPoints, setMinPoints, maxPoints, setMaxPoints)}
      </FilterSection>

      {/* Khu vực giao hàng */}
      <FilterSection title="Khu vực giao hàng">
        <input
          type="text"
          placeholder="Chọn Tỉnh/TP - Quận/Huyện"
          value={deliveryArea}
          onChange={e => {
            setDeliveryArea(e.target.value);
            setPage(1);
          }}
          className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 text-slate-700 placeholder-slate-400 focus:outline-none focus:border-blue-300"
        />
      </FilterSection>

      {/* Trạng thái */}
      <FilterSection title="Trạng thái">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'Tất cả'],
              ['active', 'Đang hoạt động'],
              ['inactive', 'Ngừng hoạt động'],
            ] as const
          ).map(([v, lbl]) => (
            <button
              key={v}
              onClick={() => {
                setStatusFilter(v);
                setPage(1);
              }}
              className={pillClass(statusFilter === v)}
            >
              {lbl}
            </button>
          ))}
        </div>
      </FilterSection>
    </div>
  );

  const [showGroupMenu, setShowGroupMenu] = useState(false);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);

  const toolbar = (
    <div className="flex items-center gap-2 px-4 py-3 bg-white border-b border-slate-100 shrink-0">
      {selectedIds.size > 0 ? (
        <>
          <span className="text-sm font-medium text-indigo-600">
            Đã chọn {selectedIds.size} khách hàng
          </span>
          <div className="flex-1" />
          <div className="relative">
            <button
              onClick={() => setShowGroupMenu(p => !p)}
              className="flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700"
            >
              <Users className="w-4 h-4" />
              Đổi nhóm
            </button>
            {showGroupMenu && (
              <div className="absolute right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-20 py-1 min-w-[140px]">
                {(['Standard', 'Silver', 'Gold', 'Diamond'] as const).map(tier => (
                  <button
                    key={tier}
                    onClick={() => { handleBulkChangeGroup(tier); setShowGroupMenu(false); }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 text-slate-700"
                  >
                    {tier}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={() => setShowBulkDeleteConfirm(true)}
            className="flex items-center gap-1.5 px-3 py-2 text-sm border border-rose-200 rounded-lg hover:bg-rose-50 text-rose-600"
          >
            <Trash2 className="w-4 h-4" />
            Xóa
          </button>
          <button
            onClick={() => setSelectedIds(new Set())}
            className="flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-500"
          >
            <X className="w-4 h-4" />
            Bỏ chọn
          </button>
        </>
      ) : (
        <>
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Theo mã, tên, số điện thoại"
              value={search}
              onChange={e => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-300"
            />
          </div>
          <div className="flex-1" />
          <button
            onClick={() => {
              setPosForm(emptyPOSForm());
              setShowPOSModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Khách hàng
          </button>
        </>
      )}
    </div>
  );

  return (
    <>
      <ListPageLayout
        sidebar={sidebar}
        toolbar={toolbar}
        sidebarTitle="Khách hàng"
        sidebarDescription="Quản lý thông tin và lịch sử mua hàng"
        hasActiveFilters={hasActiveFilters}
        onClearFilters={() => {
          setGroupFilter('Tất cả các nhóm');
          setCustomerType('all');
          setGenderFilter('all');
          setStatusFilter('all');
          setCreatedFrom('');
          setCreatedTo('');
          setBirthdayFrom('');
          setBirthdayTo('');
          setLastTxnFrom('');
          setLastTxnTo('');
          setSpentFrom('');
          setSpentTo('');
          setMinSpent('');
          setMaxSpent('');
          setDebtOnlyFilter(false);
          setMinDebt('');
          setMaxDebt('');
          setMinPoints('');
          setMaxPoints('');
          setDeliveryArea('');
          setCreatorSearch('');
          setPage(1);
        }}
        pagination={
          <ListPagePagination
            currentPage={page}
            totalPages={totalPages}
            pageSize={pageSize}
            totalItems={filtered.length}
            onPageChange={setPage}
            onPageSizeChange={size => {
              setPageSize(size);
              setPage(1);
            }}
            pageSizeOptions={PAGE_SIZE_OPTIONS}
          />
        }
      >
        {/* Totals summary row */}
        {filtered.length > 0 && (
          <div className="flex items-center gap-6 px-5 py-2 bg-white border-b border-slate-100 text-xs text-slate-500">
            <span className="flex-1 text-slate-700 font-medium flex items-center gap-2">
              {filtered.length} khách hàng
              {statsLoading && (
                <span className="text-indigo-500 flex items-center gap-1">
                  <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
                  </svg>
                  Đang tải dữ liệu đầy đủ...
                </span>
              )}
            </span>
            <span>
              Nợ:{' '}
              <strong className={totals.debt > 0 ? 'text-rose-600' : 'text-slate-700'}>
                {fmt(totals.debt)}
              </strong>
            </span>
            <span>
              Tổng bán: <strong className="text-slate-700">{fmt(totals.spent)}</strong>
            </span>
            <span>
              Trừ trả hàng: <strong className="text-slate-700">{fmt(totals.net)}</strong>
            </span>
          </div>
        )}

        <ListPageTable
          columns={columns}
          data={paginated}
          keyExtractor={c => c.id}
          sortKey={sortKey}
          sortDirection={sortDir}
          onSort={handleSort}
          isLoading={isLoading}
          onRowClick={c => setDetailCustomer(prev => (prev?.id === c.id ? null : c))}
          rowClassName={() => 'group'}
          expandedRowId={detailCustomer?.id}
          expandedRowContent={
            detailCustomer ? (
              <CustomerDetailPage
                customer={detailCustomer}
                customerCode={codeMap.get(detailCustomer.id) || '—'}
                orders={detailOrders}
                customerDebtHistory={customerDebtHistory}
                orderStats={orderStats.get(detailCustomer.id)}
                onClose={() => setDetailCustomer(null)}
                onEdit={() => {
                  setPosForm({
                    code: codeMap.get(detailCustomer.id) || '',
                    name: detailCustomer.name,
                    phone: detailCustomer.phone,
                    email: detailCustomer.email || '',
                    address: detailCustomer.address || '',
                    province: '',
                    district: '',
                    ward: '',
                    group: detailCustomer.tier,
                    birthday: '',
                    gender: '',
                    taxCode: '',
                    facebook: '',
                    notes: detailCustomer.notes || '',
                  });
                  setEditCustomer(detailCustomer);
                  setShowPOSModal(true);
                  setDetailCustomer(null);
                }}
                onDelete={() => {
                  setDeleteId(detailCustomer.id);
                  setDetailCustomer(null);
                }}
                onAnalyze={() => {
                  const stats = orderStats.get(detailCustomer.id);
                  window.alert(
                    `Phân tích ${detailCustomer.name}\nTổng bán: ${fmt(stats?.sold ?? 0)}\nTrả hàng: ${fmt(stats?.returned ?? 0)}\nNợ hiện tại: ${fmt(debtStats.get(detailCustomer.id) ?? 0)}`
                  );
                }}
                onToggleStatus={() => handleToggleStatus(detailCustomer)}
                onRecordPayment={async (record) => {
                  if (onUpdateSurgical) {
                    await onUpdateSurgical([{ key: 'customerDebtHistory', item: record }]);
                  }
                }}
                onRecordAdjustment={async (record) => {
                  if (onUpdateSurgical) {
                    await onUpdateSurgical([{ key: 'customerDebtHistory', item: record }]);
                  }
                }}
                onRecordDiscount={async (record) => {
                  if (onUpdateSurgical) {
                    await onUpdateSurgical([{ key: 'customerDebtHistory', item: record }]);
                  }
                }}
              />
            ) : null
          }
          emptyState={
            <div className="text-center py-16 text-slate-400 text-sm">Không có khách hàng</div>
          }
        />
      </ListPageLayout>

      {/* POS-style Add / Edit Customer Modal */}
      <POSQuickCustomerModal
        isOpen={showPOSModal}
        form={posForm}
        onChange={setPosForm}
        title={editCustomer ? 'Chỉnh sửa khách hàng' : 'Thêm khách hàng'}
        onClose={() => {
          setShowPOSModal(false);
          setPosForm(emptyPOSForm());
          setEditCustomer(null);
        }}
        onSave={handleSaveFromPOS}
      />

      {/* Add / Edit Modal */}
      {(showAddModal || editCustomer) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-800">
                {editCustomer ? 'Chỉnh sửa khách hàng' : 'Thêm khách hàng'}
              </h3>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setEditCustomer(null);
                  setFormData(emptyForm());
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-3">
              {(
                [
                  ['name', 'Tên khách hàng *', 'text'],
                  ['phone', 'Số điện thoại', 'tel'],
                  ['email', 'Email', 'email'],
                  ['address', 'Địa chỉ', 'text'],
                  ['notes', 'Ghi chú', 'text'],
                ] as const
              ).map(([field, label, type]) => (
                <div key={field}>
                  <label className="block text-xs text-slate-500 mb-1">{label}</label>
                  <input
                    type={type}
                    value={(formData[field] as string) || ''}
                    onChange={e => setFormData(prev => ({ ...prev, [field]: e.target.value }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-300"
                  />
                </div>
              ))}
              <div>
                <label className="block text-xs text-slate-500 mb-1">Nhóm khách hàng</label>
                <select
                  value={formData.tier || 'Standard'}
                  onChange={e =>
                    setFormData(prev => ({
                      ...prev,
                      tier: e.target.value as POSCustomer['tier'],
                    }))
                  }
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-300"
                >
                  {(['Standard', 'Silver', 'Gold', 'Diamond'] as const).map(t => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex gap-2 px-5 py-4 border-t border-slate-100">
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setEditCustomer(null);
                  setFormData(emptyForm());
                }}
                className="flex-1 py-2 border border-slate-200 rounded-xl text-sm text-slate-600 hover:bg-slate-50"
              >
                Huỷ
              </button>
              <button
                onClick={handleSave}
                disabled={!formData.name?.trim()}
                className="flex-1 py-2 bg-indigo-600 text-white rounded-xl text-sm font-medium hover:bg-indigo-700 disabled:opacity-40"
              >
                {editCustomer ? 'Lưu thay đổi' : 'Thêm khách hàng'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk delete confirm */}
      {showBulkDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6 text-center">
            <div className="w-12 h-12 bg-rose-100 rounded-full flex items-center justify-center mx-auto mb-3">
              <Trash2 className="w-6 h-6 text-rose-600" />
            </div>
            <h3 className="text-base font-semibold text-slate-800 mb-1">
              {statsLoading
                ? 'Đang kiểm tra công nợ và đơn hàng…'
                : bulkSplit.deletable.length > 0
                  ? `Xóa ${bulkSplit.deletable.length} khách hàng?`
                  : 'Không có khách nào xóa được'}
            </h3>
            {!statsLoading && bulkSplit.blocked.length > 0 && (
              <p className="text-sm text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 mb-2 text-left">
                {bulkSplit.blocked.length} khách còn nợ hoặc đã có đơn hàng sẽ được giữ lại. Muốn ẩn
                những khách này, hãy dùng "Ngừng hoạt động".
              </p>
            )}
            {!statsLoading && bulkSplit.deletable.length > 0 && (
              <p className="text-sm text-slate-500 mb-5">Hành động này không thể hoàn tác.</p>
            )}
            <div className="flex gap-2 mt-3">
              <button
                onClick={() => setShowBulkDeleteConfirm(false)}
                className="flex-1 py-2 border border-slate-200 rounded-xl text-sm text-slate-600 hover:bg-slate-50"
              >
                {!statsLoading && bulkSplit.deletable.length === 0 ? 'Đóng' : 'Huỷ'}
              </button>
              {(statsLoading || bulkSplit.deletable.length > 0) && (
                <button
                  onClick={() => { handleBulkDelete(); setShowBulkDeleteConfirm(false); }}
                  disabled={statsLoading}
                  className="flex-1 py-2 bg-rose-600 text-white rounded-xl text-sm font-medium hover:bg-rose-700 disabled:opacity-50"
                >
                  Xóa
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete confirm */}
      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6 text-center">
            <div className="w-12 h-12 bg-rose-100 rounded-full flex items-center justify-center mx-auto mb-3">
              <Trash2 className="w-6 h-6 text-rose-600" />
            </div>
            {statsLoading ? (
              <>
                <h3 className="text-base font-semibold text-slate-800 mb-1">Đang kiểm tra công nợ và đơn hàng…</h3>
                <p className="text-sm text-slate-500 mb-5">Vui lòng chờ một chút.</p>
                <button
                  onClick={() => setDeleteId(null)}
                  className="w-full py-2 border border-slate-200 rounded-xl text-sm text-slate-600 hover:bg-slate-50"
                >
                  Huỷ
                </button>
              </>
            ) : deleteBlock ? (
              <>
                <h3 className="text-base font-semibold text-slate-800 mb-1">Không xóa được khách này</h3>
                <p className="text-sm text-slate-600 mb-5">{customerDeleteBlockMessage(deleteBlock)}</p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setDeleteId(null)}
                    className="flex-1 py-2 border border-slate-200 rounded-xl text-sm text-slate-600 hover:bg-slate-50"
                  >
                    Đóng
                  </button>
                  {deleteTarget && deleteTarget.status !== 'inactive' && (
                    <button
                      onClick={() => {
                        const target = deleteTarget;
                        setDeleteId(null);
                        void handleToggleStatus(target);
                      }}
                      className="flex-1 py-2 bg-slate-800 text-white rounded-xl text-sm font-medium hover:bg-slate-900"
                    >
                      Ngừng hoạt động
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <h3 className="text-base font-semibold text-slate-800 mb-1">Xóa khách hàng?</h3>
                <p className="text-sm text-slate-500 mb-5">Hành động này không thể hoàn tác.</p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setDeleteId(null)}
                    className="flex-1 py-2 border border-slate-200 rounded-xl text-sm text-slate-600 hover:bg-slate-50"
                  >
                    Huỷ
                  </button>
                  <button
                    onClick={handleDelete}
                    className="flex-1 py-2 bg-rose-600 text-white rounded-xl text-sm font-medium hover:bg-rose-700"
                  >
                    Xóa
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default CustomerListPage;
