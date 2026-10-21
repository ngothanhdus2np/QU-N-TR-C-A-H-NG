/**
 * Công thức 3 màn Tổng quan: Mua hàng & NCC · Nhân viên · Khách hàng
 * (BUSINESS-SCREEN-01 màn 3–5 — kế hoạch docs/02-development/KE-HOACH-3-MAN-TONG-QUAN.md,
 * công thức FORMULAS.md mục 16–18).
 *
 * Thuần tính toán, không gọi mạng. Dùng chung cho máy chủ (bảng tính sẵn) và màn hình.
 */
import type {
  AdvanceRecord,
  AttendanceRecord,
  Employee,
  InventoryTransaction,
  PayrollRecord,
  POSOrder,
  POSProduct,
  SalesRecord,
  ShortageRecord,
  Supplier,
  SupplierDebtRecord,
} from '../../types';
import { addDaysKey, diffDays } from './periods';
import {
  INVENTORY_RULES,
  buildDailyMovements,
  buildModelIndex,
  dayOf,
  normalizeGroupPath,
  soldBetween,
} from './inventoryMetrics';
import { getPayrollSalaryCost } from './staffPerformanceLedger';

export const OVERVIEW_RULES = {
  /** Còn nợ và lần trả gần nhất cách mốc tính hơn chừng này ngày → "Lâu chưa trả". */
  overdueDays: 90,
  /** Nợ nhỏ hơn chừng này (đồng) coi như đã hết nợ. */
  debtEpsilon: 1000,
  /** NCC cần ít nhất chừng này phiếu nhập đã đủ 30 ngày mới xếp hạng bán chạy / ế. */
  supplierMinReceipts: 3,
  /** Số NCC hiện ở mỗi danh sách bán chạy / bị ế. */
  supplierRankSize: 3,
  /** Dải nhắc ghi tên người bán hiện khi % đơn có ghi < ngưỡng này. */
  staffTaggedMinPct: 80,
  /** Khung cao điểm = chừng này giờ liền nhau có nhiều đơn nhất. */
  peakWindowHours: 5,
  /** Giờ có số đơn < % này của giờ đông nhất → "vắng". */
  quietHourPct: 25,
  /** Giờ có ít hơn % này tổng số đơn coi như không mở cửa (không vẽ ở 2 đầu biểu đồ). */
  openHourMinPct: 0.5,
  /** Nhóm hàng cần bán ít nhất chừng này đôi mới xét tỉ lệ trả. */
  returnGroupMinSold: 30,
  /** Phần "khách quay lại" mở khi % đơn có khách ≥ ngưỡng này. */
  repeatCustomerMinPct: 20,
} as const;

const round = (v: number) => Math.round(v);
const isCompleted = (order: POSOrder) => (order.status || 'completed') === 'completed';
const normalizeName = (value?: string | null) => value?.trim().toLowerCase() || '';

/* ============================================================
   NHÀ CUNG CẤP — bảng supplier_month (tính trên máy chủ)
   ============================================================ */

/** Khóa NCC trên phiếu: id nếu có, không thì tên (viết thường). */
export const supplierKeyOf = (supplierId?: string | null, supplierName?: string | null) =>
  supplierId ? `id:${supplierId}` : normalizeName(supplierName) ? `name:${normalizeName(supplierName)}` : 'unknown';

export interface SupplierMonthRow {
  month: string;
  supplier_key: string;
  supplier_id: string | null;
  supplier_name: string;
  receipts: number;
  received_qty: number;
  received_value: number;
  returned_qty: number;
  returned_value: number;
  /** Lô nhập trong tháng: đôi nhập và số bán được trong 30 ngày kể từ ngày nhập. */
  lot_qty: number;
  lot_sold_30d: number;
  lot_complete: boolean;
}

const monthEnd = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};

const txnValue = (txn: InventoryTransaction) => {
  const total = Number(txn.totalAmount);
  if (Number.isFinite(total) && total !== 0) return Math.abs(total);
  return Math.abs(
    (txn.items || []).reduce(
      (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.price) || 0) - (Number(item.discount) || 0),
      0
    )
  );
};
const txnQty = (txn: InventoryTransaction) =>
  (txn.items || []).reduce((sum, item) => sum + Math.abs(Number(item.quantity) || 0), 0);

/**
 * Nhập / trả hàng NCC / lô bán hết theo NCC cho một tháng.
 * `orders` phải phủ từ đầu tháng tới 30 ngày sau cuối tháng (hoặc tới hôm nay) để tính lô.
 */
export const buildSupplierMonthRows = (
  products: POSProduct[],
  orders: POSOrder[],
  transactions: InventoryTransaction[],
  month: string,
  todayKey: string
): SupplierMonthRow[] => {
  const start = `${month}-01`;
  const end = monthEnd(month);
  const modelIndex = buildModelIndex(products);
  const imports = transactions.filter(t => t.type === 'Import');
  const movements = buildDailyMovements(orders, imports, modelIndex);
  const rows = new Map<string, SupplierMonthRow>();
  const rowOf = (txn: InventoryTransaction) => {
    const key = supplierKeyOf(txn.supplierId, txn.supplierName);
    let row = rows.get(key);
    if (!row) {
      row = {
        month,
        supplier_key: key,
        supplier_id: txn.supplierId || null,
        supplier_name: txn.supplierName?.trim() || '',
        receipts: 0,
        received_qty: 0,
        received_value: 0,
        returned_qty: 0,
        returned_value: 0,
        lot_qty: 0,
        lot_sold_30d: 0,
        lot_complete: addDaysKey(end, INVENTORY_RULES.sellThroughDays) <= todayKey,
      };
      rows.set(key, row);
    }
    if (!row.supplier_name && txn.supplierName) row.supplier_name = txn.supplierName.trim();
    return row;
  };

  for (const txn of transactions) {
    if (!txn.date || txn.status === 'cancelled' || txn.status === 'draft') continue;
    if (txn.type !== 'Import' && txn.type !== 'PurchaseReturn') continue;
    const day = dayOf(txn.date);
    if (day < start || day > end) continue;
    const row = rowOf(txn);
    if (txn.type === 'PurchaseReturn') {
      row.returned_qty += txnQty(txn);
      row.returned_value += txnValue(txn);
      continue;
    }
    row.receipts += 1;
    row.received_qty += txnQty(txn);
    row.received_value += txnValue(txn);
    for (const item of txn.items || []) {
      const qty = Number(item.quantity) || 0;
      const key = modelIndex.get(item.productId) ?? (item.sku ? modelIndex.get(item.sku) : undefined);
      if (!key || qty <= 0) continue;
      const sold = soldBetween(movements, key, day, addDaysKey(day, INVENTORY_RULES.sellThroughDays - 1));
      row.lot_qty += qty;
      row.lot_sold_30d += Math.max(0, Math.min(qty, sold));
    }
  }

  return Array.from(rows.values()).map(r => ({
    ...r,
    received_value: round(r.received_value),
    returned_value: round(r.returned_value),
  }));
};

/**
 * Tiền nhập (− trả hàng NCC) của các phiếu có ngày trong [fromKey, toKey] — dùng cho kỳ mà app đã tải đủ phiếu.
 * `covered` = false khi phiếu cũ nhất app đang có còn mới hơn đầu kỳ (phải đọc bảng tháng thay thế).
 */
export const sumPurchasesInRange = (transactions: InventoryTransaction[], fromKey: string, toKey: string) => {
  let oldest = '';
  let total = 0;
  let receipts = 0;
  for (const txn of transactions) {
    if (!txn.date) continue;
    const day = dayOf(txn.date);
    if (!oldest || day < oldest) oldest = day;
    if (txn.type !== 'Import' && txn.type !== 'PurchaseReturn') continue;
    if (txn.status === 'cancelled' || txn.status === 'draft') continue;
    if (day < fromKey || day > toKey) continue;
    if (txn.type === 'Import') {
      total += txnValue(txn);
      receipts += 1;
    } else total -= txnValue(txn);
  }
  return { total: round(total), receipts, covered: Boolean(oldest) && oldest <= fromKey };
};

/**
 * Ô "Tiền nhập trong kỳ": tính thẳng từ phiếu nếu app đã tải đủ phiếu của kỳ; không thì cộng bảng tháng (tháng trọn).
 * Dùng chung trang Mua hàng & NCC và Tổng quan chính.
 */
export const computePurchaseSpend = (
  transactions: InventoryTransaction[],
  monthRows: SupplierMonthInput[],
  months: string[],
  fromKey: string,
  toKey: string
): { total: number; wholeMonths: boolean; ok: boolean } => {
  const direct = sumPurchasesInRange(transactions, fromKey, toKey);
  if (direct.covered) return { total: direct.total, wholeMonths: false, ok: true };
  const total = buildPurchaseMonths(monthRows, [], months).reduce((sum, x) => sum + x.purchase, 0);
  return { total, wholeMonths: true, ok: monthRows.length > 0 };
};

/**
 * Ô "Nhân viên bán được": tổng doanh số các nhân viên trong kỳ và % trên doanh thu cửa hàng (chỉ khi số bán hàng đã phủ hết kỳ).
 * Dùng chung trang Nhân viên và Tổng quan chính.
 */
export const computeStaffSales = (
  rows: { sales: number }[],
  dailyRevenue: Map<string, number>,
  fromKey: string,
  toKey: string,
  latestDay: string
): { staffSales: number; storeRevenue: number; revenueCovers: boolean; staffSalesPct: number | null } => {
  const staffSales = rows.reduce((sum, r) => sum + r.sales, 0);
  let storeRevenue = 0;
  dailyRevenue.forEach((v, day) => {
    if (day >= fromKey && day <= toKey) storeRevenue += v;
  });
  const revenueCovers = Boolean(latestDay) && latestDay >= toKey;
  return { staffSales, storeRevenue, revenueCovers, staffSalesPct: revenueCovers && storeRevenue > 0 ? (staffSales / storeRevenue) * 100 : null };
};

/* ============================================================
   NHÀ CUNG CẤP — nợ (tính trên màn hình từ sổ nợ)
   ============================================================ */

export interface SupplierDebtLine {
  key: string;
  supplierId: string | null;
  name: string;
  debt: number;
  lastPayment: string | null;
  /** Ngày bắt đầu tính "chưa trả": lần trả gần nhất, không có thì phiếu nợ cũ nhất. */
  since: string | null;
  daysSince: number | null;
  overdue: boolean;
}

export interface SupplierDebtSummary {
  lines: SupplierDebtLine[];
  total: number;
  count: number;
  overdueTotal: number;
  overdueCount: number;
  /** Ngày "chưa trả" lâu nhất trong các NCC lâu chưa trả. */
  oldestSince: string | null;
}

/** Còn nợ = nhập + điều chỉnh − trả − chiết khấu (đúng cách trang Nhà cung cấp tính). */
export const buildSupplierDebts = (
  suppliers: Supplier[],
  debts: SupplierDebtRecord[],
  anchorDay: string
): SupplierDebtSummary => {
  const byId = new Map(suppliers.map(s => [s.id, s]));
  const byName = new Map<string, Supplier>();
  for (const s of suppliers) {
    if (normalizeName(s.name)) byName.set(normalizeName(s.name), s);
    if (normalizeName(s.code)) byName.set(normalizeName(s.code), s);
  }
  const acc = new Map<string, { supplierId: string | null; name: string; debt: number; lastPayment: string | null; firstPurchase: string | null }>();
  for (const d of debts) {
    const supplier = (d.supplierId && byId.get(d.supplierId)) || byName.get(normalizeName(d.supplierName));
    const key = supplier ? supplier.id : supplierKeyOf(d.supplierId, d.supplierName);
    const entry = acc.get(key) ?? {
      supplierId: supplier?.id ?? d.supplierId ?? null,
      name: supplier?.name || d.supplierName || 'Không rõ nhà cung cấp',
      debt: 0,
      lastPayment: null,
      firstPurchase: null,
    };
    const amount = Number(d.amount) || 0;
    const day = d.date ? dayOf(d.date) : null;
    if (d.type === 'purchase' || d.type === 'adjustment') entry.debt += amount;
    else entry.debt -= amount;
    if (day && d.type === 'payment' && (!entry.lastPayment || day > entry.lastPayment)) entry.lastPayment = day;
    if (day && d.type === 'purchase' && (!entry.firstPurchase || day < entry.firstPurchase)) entry.firstPurchase = day;
    acc.set(key, entry);
  }

  const lines: SupplierDebtLine[] = [];
  acc.forEach((e, key) => {
    if (e.debt < OVERVIEW_RULES.debtEpsilon) return;
    const since = e.lastPayment ?? e.firstPurchase;
    const daysSince = since ? diffDays(since, anchorDay) : null;
    lines.push({
      key,
      supplierId: e.supplierId,
      name: e.name,
      debt: round(e.debt),
      lastPayment: e.lastPayment,
      since,
      daysSince,
      overdue: daysSince !== null && daysSince > OVERVIEW_RULES.overdueDays,
    });
  });
  lines.sort((a, b) => b.debt - a.debt);
  const overdue = lines.filter(l => l.overdue);
  const oldestSince = overdue.reduce<string | null>((min, l) => (l.since && (!min || l.since < min) ? l.since : min), null);
  return {
    lines,
    total: lines.reduce((s, l) => s + l.debt, 0),
    count: lines.length,
    overdueTotal: overdue.reduce((s, l) => s + l.debt, 0),
    overdueCount: overdue.length,
    oldestSince,
  };
};

/** Dòng supplier_month đọc từ API (số có thể là chuỗi). */
export type SupplierMonthInput = Partial<Record<keyof SupplierMonthRow, unknown>>;

export interface SupplierStat {
  key: string;
  supplierId: string | null;
  name: string;
  purchase: number;
  receipts: number;
  lotQty: number;
  lotSold: number;
  /** % bán hết 30 ngày; null khi chưa đủ phiếu. */
  sellThroughPct: number | null;
}

const n = (v: unknown) => Number(v) || 0;

/** Khớp khóa NCC trên phiếu nhập (id / tên) với danh sách NCC → id NCC (nếu khớp). */
export const supplierIdResolver = (suppliers: Supplier[]) => {
  const ids = new Set(suppliers.map(s => s.id));
  const byName = new Map<string, Supplier>();
  for (const s of suppliers) {
    if (normalizeName(s.name)) byName.set(normalizeName(s.name), s);
    if (normalizeName(s.code)) byName.set(normalizeName(s.code), s);
  }
  return (row: { supplier_id?: unknown; supplier_name?: unknown }) => {
    const id = row.supplier_id ? String(row.supplier_id) : '';
    if (id && ids.has(id)) return id;
    return byName.get(normalizeName(String(row.supplier_name || '')))?.id ?? null;
  };
};

/**
 * Cộng supplier_month theo NCC:
 * - `purchase` = tiền nhập − tiền trả NCC trong các tháng [fromMonth, toMonth];
 * - lô bán hết chỉ tính các tháng đã đủ 30 ngày trong [lotFromMonth, toMonth].
 */
export const aggregateSuppliers = (
  rows: SupplierMonthInput[],
  suppliers: Supplier[],
  range: { fromMonth: string; toMonth: string; lotFromMonth: string }
): SupplierStat[] => {
  const resolve = supplierIdResolver(suppliers);
  const nameOf = new Map(suppliers.map(s => [s.id, s.name]));
  const acc = new Map<string, SupplierStat>();
  for (const row of rows) {
    const month = String(row.month || '');
    if (month < range.lotFromMonth && month < range.fromMonth) continue;
    if (month > range.toMonth) continue;
    const id = resolve(row);
    const key = id ?? String(row.supplier_key || 'unknown');
    const stat = acc.get(key) ?? {
      key,
      supplierId: id,
      name: (id && nameOf.get(id)) || String(row.supplier_name || '') || 'Không rõ nhà cung cấp',
      purchase: 0,
      receipts: 0,
      lotQty: 0,
      lotSold: 0,
      sellThroughPct: null,
    };
    if (month >= range.fromMonth) stat.purchase += n(row.received_value) - n(row.returned_value);
    if (month >= range.lotFromMonth && row.lot_complete === true) {
      stat.receipts += n(row.receipts);
      stat.lotQty += n(row.lot_qty);
      stat.lotSold += n(row.lot_sold_30d);
    }
    acc.set(key, stat);
  }
  return Array.from(acc.values()).map(s => ({
    ...s,
    purchase: round(s.purchase),
    sellThroughPct:
      s.receipts >= OVERVIEW_RULES.supplierMinReceipts && s.lotQty > 0 ? (s.lotSold / s.lotQty) * 100 : null,
  }));
};

/** 3 NCC bán chạy nhất / bị ế nhất (chỉ NCC đủ phiếu). */
export const rankSuppliers = (stats: SupplierStat[]) => {
  const ranked = stats.filter(s => s.sellThroughPct !== null).sort((a, b) => b.sellThroughPct! - a.sellThroughPct!);
  const size = OVERVIEW_RULES.supplierRankSize;
  const fast = ranked.slice(0, size);
  const slow = ranked.slice(size).reverse().slice(0, size);
  return { fast, slow, ranked: ranked.length };
};

export interface PurchaseMonth {
  month: string;
  purchase: number;
  /** Giá vốn hàng bán ra; null = tháng chưa tính. */
  cogs: number | null;
}

/** Tiền nhập (trừ trả NCC) và giá vốn bán ra theo tháng. */
export const buildPurchaseMonths = (
  supplierRows: SupplierMonthInput[],
  monthGroups: { month?: unknown; cogs?: unknown; source?: unknown }[],
  months: string[]
): PurchaseMonth[] => {
  const purchase = new Map<string, number>();
  for (const row of supplierRows) {
    const m = String(row.month || '');
    purchase.set(m, (purchase.get(m) ?? 0) + n(row.received_value) - n(row.returned_value));
  }
  const cogs = new Map<string, number>();
  for (const row of monthGroups) {
    if (row.source && row.source !== 'app') continue;
    const m = String(row.month || '');
    cogs.set(m, (cogs.get(m) ?? 0) + n(row.cogs));
  }
  return months.map(month => ({
    month,
    purchase: round(purchase.get(month) ?? 0),
    cogs: cogs.has(month) ? round(cogs.get(month)!) : null,
  }));
};

/* ============================================================
   KHÁCH HÀNG — bảng order_month_stats + tính trực tiếp cho kỳ ngắn
   ============================================================ */

export interface OrderStats {
  orders: number;
  revenue: number;
  pairs: number;
  return_orders: number;
  return_amount: number;
  with_customer: number;
  with_staff: number;
  /** 24 ô: số đơn theo giờ (0–23). */
  by_hour: number[];
  /** 7 ô: số đơn theo thứ (0 = Chủ nhật … 6 = Thứ 7). */
  by_weekday: number[];
  /** Nhóm hàng → đôi bán / đôi trả. */
  groups: Record<string, { sold: number; returned: number }>;
}

export interface OrderMonthRow extends OrderStats {
  month: string;
}

export const emptyOrderStats = (): OrderStats => ({
  orders: 0,
  revenue: 0,
  pairs: 0,
  return_orders: 0,
  return_amount: 0,
  with_customer: 0,
  with_staff: 0,
  by_hour: Array(24).fill(0),
  by_weekday: Array(7).fill(0),
  groups: {},
});

/** Đơn có ghi người bán (kể cả chủ cửa hàng) — không tính đơn để trống / 'unknown'. */
const hasStaff = (order: POSOrder) => {
  const ids = [order.staffId, ...(order.items || []).map(i => i.salespersonId)];
  return ids.some(id => id && id !== 'unknown');
};

/** Số đơn, giờ, thứ, đổi trả… của các đơn có ngày trong [fromKey, toKey]. Không lưu gì về khách ngoài số đếm. */
export const buildOrderStats = (orders: POSOrder[], products: POSProduct[], fromKey: string, toKey: string): OrderStats => {
  const byId = new Map(products.map(p => [p.id, p]));
  const bySku = new Map(products.filter(p => p.sku).map(p => [p.sku, p]));
  const groupOf = (productId: string, sku: string) => {
    const product = byId.get(productId) ?? bySku.get(sku);
    const parent = product?.parentId ? byId.get(product.parentId) : undefined;
    return normalizeGroupPath((parent ?? product)?.categoryPath || product?.categoryPath);
  };
  const stats = emptyOrderStats();
  for (const order of orders) {
    if (!isCompleted(order) || !order.date) continue;
    const day = dayOf(order.date);
    if (day < fromKey || day > toKey) continue;
    const amount = Number(order.finalAmount ?? order.totalAmount) || 0;
    if (order.isReturn) {
      stats.return_orders += 1;
      stats.return_amount += Math.abs(Number(order.refundAmount) || amount);
      for (const item of order.items || []) {
        const g = groupOf(item.productId, item.sku);
        const entry = stats.groups[g] ?? { sold: 0, returned: 0 };
        entry.returned += Math.abs(Number(item.quantity) || 0);
        stats.groups[g] = entry;
      }
      continue;
    }
    stats.orders += 1;
    stats.revenue += amount;
    if (order.customerId) stats.with_customer += 1;
    if (hasStaff(order)) stats.with_staff += 1;
    const when = new Date(order.date.length === 10 ? `${order.date}T12:00:00` : order.date);
    if (!Number.isNaN(when.getTime())) {
      stats.by_hour[when.getHours()] += 1;
      stats.by_weekday[when.getDay()] += 1;
    }
    for (const item of order.items || []) {
      if (item.lineType === 'return') continue;
      const qty = Math.max(0, Number(item.quantity) || 0);
      stats.pairs += qty;
      const g = groupOf(item.productId, item.sku);
      const entry = stats.groups[g] ?? { sold: 0, returned: 0 };
      entry.sold += qty;
      stats.groups[g] = entry;
    }
  }
  stats.revenue = round(stats.revenue);
  stats.return_amount = round(stats.return_amount);
  return stats;
};

export const buildOrderMonthRow = (orders: POSOrder[], products: POSProduct[], month: string): OrderMonthRow => ({
  month,
  ...buildOrderStats(orders, products, `${month}-01`, monthEnd(month)),
});

const toArray = (v: unknown, size: number) => {
  const arr = Array.isArray(v) ? v.map(x => Number(x) || 0) : [];
  return Array.from({ length: size }, (_, i) => arr[i] ?? 0);
};

/** Cộng nhiều dòng order_month_stats (đọc từ API) thành một bộ số. */
export const sumOrderStats = (rows: Partial<Record<keyof OrderStats, unknown>>[]): OrderStats => {
  const total = emptyOrderStats();
  for (const row of rows) {
    total.orders += n(row.orders);
    total.revenue += n(row.revenue);
    total.pairs += n(row.pairs);
    total.return_orders += n(row.return_orders);
    total.return_amount += n(row.return_amount);
    total.with_customer += n(row.with_customer);
    total.with_staff += n(row.with_staff);
    toArray(row.by_hour, 24).forEach((v, i) => (total.by_hour[i] += v));
    toArray(row.by_weekday, 7).forEach((v, i) => (total.by_weekday[i] += v));
    const groups = (row.groups && typeof row.groups === 'object' ? row.groups : {}) as Record<string, { sold?: unknown; returned?: unknown }>;
    for (const [g, v] of Object.entries(groups)) {
      const entry = total.groups[g] ?? { sold: 0, returned: 0 };
      entry.sold += n(v?.sold);
      entry.returned += n(v?.returned);
      total.groups[g] = entry;
    }
  }
  return total;
};

export interface CustomerBehavior {
  orders: number;
  avgOrder: number | null;
  pairsPerOrder: number | null;
  returnPct: number | null;
  withCustomerPct: number | null;
  withStaffPct: number | null;
  hours: { hour: number; orders: number; peak: boolean; quiet: boolean }[];
  peak: { from: number; to: number; pct: number } | null;
  weekdays: { day: number; label: string; orders: number }[];
  busiestWeekdays: number[];
  returnGroups: { group: string; sold: number; returned: number; pct: number }[];
}

export const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** Hiển thị giờ mở cửa: cắt 2 đầu các giờ gần như không có đơn (< 0,5% tổng), tối thiểu 6h–22h. */
export const buildCustomerBehavior = (stats: OrderStats): CustomerBehavior => {
  const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);
  const hourCounts = stats.by_hour;
  const maxHour = Math.max(0, ...hourCounts);
  const window = OVERVIEW_RULES.peakWindowHours;
  let peak: CustomerBehavior['peak'] = null;
  if (stats.orders > 0) {
    let best = -1;
    for (let start = 0; start + window <= 24; start++) {
      const sum = hourCounts.slice(start, start + window).reduce((s, v) => s + v, 0);
      if (sum > best) {
        best = sum;
        peak = { from: start, to: start + window - 1, pct: (sum / stats.orders) * 100 };
      }
    }
  }
  const open = (v: number) => v > 0 && v >= (stats.orders * OVERVIEW_RULES.openHourMinPct) / 100;
  let first = hourCounts.findIndex(open);
  let last = 23 - [...hourCounts].reverse().findIndex(open);
  if (first < 0) {
    first = 6;
    last = 22;
  }
  first = Math.min(first, 6);
  last = Math.max(last, 22);
  const hours = [];
  for (let h = first; h <= last; h++) {
    const orders = hourCounts[h];
    hours.push({
      hour: h,
      orders,
      peak: Boolean(peak && h >= peak.from && h <= peak.to),
      quiet: maxHour > 0 && orders > 0 && orders < (maxHour * OVERVIEW_RULES.quietHourPct) / 100,
    });
  }
  // Thứ 2 → Chủ nhật.
  const order = [1, 2, 3, 4, 5, 6, 0];
  const weekdays = order.map(d => ({ day: d, label: WEEKDAY_SHORT[d], orders: stats.by_weekday[d] }));
  const busiestWeekdays =
    stats.orders > 0 ? [...weekdays].sort((a, b) => b.orders - a.orders).slice(0, 2).map(w => w.day) : [];
  const returnGroups = Object.entries(stats.groups)
    .filter(([, v]) => v.sold >= OVERVIEW_RULES.returnGroupMinSold && v.returned > 0)
    .map(([group, v]) => ({ group, sold: v.sold, returned: v.returned, pct: (v.returned / v.sold) * 100 }))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 3);
  return {
    orders: stats.orders,
    avgOrder: stats.orders > 0 ? stats.revenue / stats.orders : null,
    pairsPerOrder: stats.orders > 0 ? stats.pairs / stats.orders : null,
    returnPct: pct(stats.return_orders, stats.orders),
    withCustomerPct: pct(stats.with_customer, stats.orders),
    withStaffPct: pct(stats.with_staff, stats.orders),
    hours,
    peak,
    weekdays,
    busiestWeekdays,
    returnGroups,
  };
};

/** Các khung giờ để gợi ý xếp người: liền nhau cùng loại (đông / vắng / vừa). */
export const staffingHints = (behavior: CustomerBehavior) => {
  const segments: { from: number; to: number; kind: 'peak' | 'quiet' | 'normal' }[] = [];
  for (const h of behavior.hours) {
    if (h.orders === 0) continue;
    const kind = h.peak ? 'peak' : h.quiet ? 'quiet' : 'normal';
    const last = segments[segments.length - 1];
    if (last && last.kind === kind && last.to === h.hour - 1) last.to = h.hour;
    else segments.push({ from: h.hour, to: h.hour, kind });
  }
  return segments;
};

/* ============================================================
   NHÂN VIÊN
   ============================================================ */

export interface StaffMonth {
  month: string;
  /** Σ (thực nhận + tạm ứng) — cùng định nghĩa bảng hiệu suất nhân viên. */
  payroll: number;
  hasPayroll: boolean;
  staffSales: number;
  storeRevenue: number;
  /** Doanh thu cửa hàng đã có đủ tới cuối tháng chưa. */
  revenueComplete: boolean;
  payrollPct: number | null;
  staffSalesPct: number | null;
  /** 1 đồng lương mang về bao nhiêu đồng bán. */
  salesPerSalary: number | null;
}

export const buildStaffMonths = (input: {
  months: string[];
  payroll: PayrollRecord[];
  sales: SalesRecord[];
  dailyRevenue: Map<string, number>;
  /** Ngày cuối có số liệu bán hàng. */
  latestDay: string;
}): StaffMonth[] =>
  input.months.map(month => {
    const rows = input.payroll.filter(p => p.month === month);
    const payroll = rows.reduce((s, p) => s + getPayrollSalaryCost(p), 0);
    const staffSales = input.sales
      .filter(s => String(s.date || '').startsWith(month))
      .reduce((s, r) => s + (Number(r.salesAmount) || 0), 0);
    let storeRevenue = 0;
    input.dailyRevenue.forEach((v, day) => {
      if (day.startsWith(month)) storeRevenue += v;
    });
    const revenueComplete = Boolean(input.latestDay) && input.latestDay >= monthEnd(month);
    return {
      month,
      payroll: round(payroll),
      hasPayroll: rows.length > 0,
      staffSales: round(staffSales),
      storeRevenue: round(storeRevenue),
      revenueComplete,
      payrollPct: revenueComplete && storeRevenue > 0 && rows.length > 0 ? (payroll / storeRevenue) * 100 : null,
      staffSalesPct: revenueComplete && storeRevenue > 0 ? (staffSales / storeRevenue) * 100 : null,
      salesPerSalary: payroll > 0 ? staffSales / payroll : null,
    };
  });

/** Tháng mặc định: tháng gần nhất có bảng lương VÀ đủ số bán hàng tới cuối tháng; không có thì tháng gần nhất có bảng lương. */
export const defaultStaffMonth = (payroll: PayrollRecord[], latestDay: string, fallback: string) => {
  const months = Array.from(new Set(payroll.map(p => p.month).filter(Boolean))).sort().reverse();
  return months.find(m => latestDay && latestDay >= monthEnd(m)) ?? months[0] ?? fallback;
};

export type AttendanceMark = 'work' | 'leave' | 'absent' | 'none';

const markOfStatus = (status: AttendanceRecord['status']): AttendanceMark =>
  status === 'Present' || status === 'Holiday' ? 'work' : status === 'AuthorizedLeave' ? 'leave' : 'absent';

/** Ngày → trạng thái chấm công của 1 nhân viên (1 ngày có nhiều dòng: "đi làm" thắng). */
const attendanceMarks = (attendance: AttendanceRecord[], employeeId: string, fromKey: string, toKey: string) => {
  const marks = new Map<string, AttendanceMark>();
  for (const a of attendance) {
    if (a.employeeId !== employeeId) continue;
    const day = String(a.date || '').slice(0, 10);
    if (day < fromKey || day > toKey) continue;
    const mark = markOfStatus(a.status);
    if (marks.get(day) !== 'work') marks.set(day, mark);
  }
  return marks;
};

/** Lịch chấm công 1 tháng của 1 nhân viên. */
export const buildAttendanceDays = (attendance: AttendanceRecord[], employeeId: string, month: string) => {
  const marks = attendanceMarks(attendance, employeeId, `${month}-01`, monthEnd(month));
  const lastDay = Number(monthEnd(month).slice(8, 10));
  return Array.from({ length: lastDay }, (_, i) => {
    const key = `${month}-${String(i + 1).padStart(2, '0')}`;
    return { day: i + 1, mark: marks.get(key) ?? ('none' as AttendanceMark) };
  });
};

export interface StaffRow {
  employeeId: string;
  name: string;
  /** Trong kỳ [fromKey, toKey]. */
  workDays: number;
  sales: number;
  advance: number;
  shortage: number;
  advanceCount: number;
  shortageCount: number;
  /** Cộng các THÁNG lương của kỳ (lương tính theo tháng); null = chưa có bảng lương. */
  salaryCost: number | null;
  netPay: number | null;
}

/**
 * Từng nhân viên trong kỳ: ngày công, doanh số, tạm ứng, thiếu hụt tính đúng khoảng ngày;
 * lương cộng các tháng `payrollMonths` (các tháng kỳ chạm tới).
 */
export const buildStaffRows = (input: {
  fromKey: string;
  toKey: string;
  payrollMonths: string[];
  employees: Employee[];
  payroll: PayrollRecord[];
  attendance: AttendanceRecord[];
  sales: SalesRecord[];
  advances: AdvanceRecord[];
  shortages: ShortageRecord[];
}): StaffRow[] => {
  const { fromKey, toKey } = input;
  const inRange = (d?: string) => {
    const day = String(d || '').slice(0, 10);
    return day >= fromKey && day <= toKey;
  };
  const months = new Set(input.payrollMonths);
  const pays = input.payroll.filter(p => months.has(p.month));
  const ids = new Set<string>();
  pays.forEach(p => ids.add(p.employeeId));
  input.attendance.filter(a => inRange(a.date)).forEach(a => ids.add(a.employeeId));
  input.sales.filter(s => inRange(s.date)).forEach(s => ids.add(s.employeeId));
  input.employees
    .filter(e => (!e.resignedDate || String(e.resignedDate).slice(0, 10) >= fromKey) && (!e.joinDate || String(e.joinDate).slice(0, 10) <= toKey))
    .forEach(e => ids.add(e.id));
  const empById = new Map(input.employees.map(e => [e.id, e]));
  const rows: StaffRow[] = [];
  ids.forEach(id => {
    if (!id) return;
    const own = pays.filter(p => p.employeeId === id);
    const marks = attendanceMarks(input.attendance, id, fromKey, toKey);
    const adv = input.advances.filter(a => a.employeeId === id && inRange(a.date));
    const sho = input.shortages.filter(s => s.employeeId === id && inRange(s.date));
    const name =
      empById.get(id)?.name || own[0]?.employeeName || input.attendance.find(a => a.employeeId === id)?.employeeName || 'Nhân viên';
    rows.push({
      employeeId: id,
      name,
      workDays: Array.from(marks.values()).filter(m => m === 'work').length,
      sales: round(input.sales.filter(s => s.employeeId === id && inRange(s.date)).reduce((s, r) => s + (Number(r.salesAmount) || 0), 0)),
      advance: round(adv.reduce((s, a) => s + (Number(a.amount) || 0), 0)),
      shortage: round(sho.reduce((s, a) => s + (Number(a.amount) || 0), 0)),
      advanceCount: adv.length,
      shortageCount: sho.length,
      salaryCost: own.length ? own.reduce((s, p) => s + getPayrollSalaryCost(p), 0) : null,
      netPay: own.length ? round(own.reduce((s, p) => s + (Number(p.netPay) || 0), 0)) : null,
    });
  });
  // Nhân viên không có gì trong kỳ (vd đã nghỉ nhưng chưa ghi ngày nghỉ) → bỏ.
  return rows
    .filter(r => r.workDays > 0 || r.sales > 0 || r.salaryCost !== null || r.advanceCount > 0 || r.shortageCount > 0)
    .sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name, 'vi'));
};

/** Cộng nhiều tháng lương thành 1 bộ số cho kỳ (chỉ tính % khi mọi tháng đã đủ số bán). */
export const sumStaffMonths = (months: StaffMonth[]) => {
  const withPay = months.filter(x => x.hasPayroll);
  const payroll = withPay.reduce((s, x) => s + x.payroll, 0);
  const staffSales = withPay.reduce((s, x) => s + x.staffSales, 0);
  const revenue = withPay.reduce((s, x) => s + x.storeRevenue, 0);
  const complete = withPay.length > 0 && withPay.every(x => x.revenueComplete);
  return {
    months: withPay.map(x => x.month),
    hasPayroll: withPay.length > 0,
    payroll,
    payrollPct: complete && revenue > 0 ? (payroll / revenue) * 100 : null,
    salesPerSalary: payroll > 0 ? staffSales / payroll : null,
    revenueComplete: complete,
  };
};

/** Các tháng YYYY-MM mà khoảng [fromKey, toKey] chạm tới. */
export const monthsBetween = (fromKey: string, toKey: string) => {
  const out: string[] = [];
  for (let m = fromKey.slice(0, 7); m <= toKey.slice(0, 7) && out.length < 60; m = shiftMonth(m, 1)) out.push(m);
  return out;
};

/** Danh sách tháng YYYY-MM kết thúc ở `toMonth`, dài `count`. */
export const monthsEndingAt = (toMonth: string, count: number) => {
  const out: string[] = [];
  let [y, m] = toMonth.split('-').map(Number);
  for (let i = 0; i < count; i++) {
    out.unshift(`${y}-${String(m).padStart(2, '0')}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return out;
};

export const shiftMonth = (month: string, delta: number) => {
  let [y, m] = month.split('-').map(Number);
  m += delta;
  while (m < 1) {
    m += 12;
    y -= 1;
  }
  while (m > 12) {
    m -= 12;
    y += 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
};

export const monthLabel = (month: string) => `tháng ${Number(month.slice(5, 7))}/${month.slice(0, 4)}`;
