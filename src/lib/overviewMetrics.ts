/**
 * Số liệu cho màn Tổng quan mới (LAYOUT-SIDEBAR-01, giai đoạn 1).
 *
 * Toàn bộ là hàm thuần (không React, không gọi mạng) để test được và để màn hình chỉ việc vẽ.
 * Doanh thu / lãi gộp KHÔNG tự tính lại mà đi qua `getSalesProfitRowsByDate()` — cùng hàm với
 * Báo cáo bán hàng — để số trên Tổng quan luôn khớp số trong báo cáo.
 *
 * Công thức được ghi lại ở docs/business-knowledge/FORMULAS.md mục 9.
 */
import type { AppAlert, InventoryTransaction, POSOrder, POSProduct } from '../../types';
import { getSalesProfitRowsByDate } from './reportCalculations';

/* ============================================================
   Ngày tháng
   ============================================================ */

export const dateKey = (date: Date) => date.toLocaleDateString('en-CA');

export const addDays = (date: Date, days: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const WEEKDAY_LONG = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

export const weekdayLong = (date: Date) => WEEKDAY_LONG[date.getDay()];

export const greetingFor = (date: Date) => {
  const hour = date.getHours();
  if (hour < 11) return 'Chào buổi sáng';
  if (hour < 14) return 'Chào buổi trưa';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
};

/** "Ngô Thành Du" → "Du" (tên gọi = từ cuối). Email hoặc chuỗi rỗng → '' (không chào bằng email). */
export const givenName = (fullName?: string | null): string => {
  const t = (fullName ?? '').trim();
  if (!t || t.includes('@')) return '';
  const parts = t.split(/\s+/);
  return parts[parts.length - 1] ?? '';
};

/** "Chào buổi chiều, Du" — chưa biết tên thì chỉ "Chào buổi chiều". */
export const greetingWithName = (date: Date, fullName?: string | null): string => {
  const name = givenName(fullName);
  return name ? `${greetingFor(date)}, ${name}` : greetingFor(date);
};

/** Như greetingWithName nhưng nhận sẵn tên gọi (không cắt thêm): "Chào buổi chiều, Anh Du". */
export const greetingWithShortName = (date: Date, shortName?: string | null): string => {
  const name = (shortName ?? '').trim();
  return name && !name.includes('@') ? `${greetingFor(date)}, ${name}` : greetingFor(date);
};

/* ============================================================
   Định dạng tiền
   ============================================================ */

/** 8_450_000 → { value: '8,45', unit: 'triệu' }; dưới 1 triệu giữ nguyên số đồng. */
export const formatMoneyShort = (amount: number): { value: string; unit: string } => {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  const fmt = (n: number) =>
    n.toLocaleString('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: n >= 100 ? 0 : n >= 10 ? 1 : 2 });
  if (abs >= 1_000_000_000) return { value: sign + fmt(abs / 1_000_000_000), unit: 'tỷ' };
  if (abs >= 1_000_000) return { value: sign + fmt(abs / 1_000_000), unit: 'triệu' };
  return { value: sign + Math.round(abs).toLocaleString('vi-VN'), unit: 'đ' };
};

export const formatMoneyInline = (amount: number) => {
  const { value, unit } = formatMoneyShort(amount);
  return unit === 'đ' ? `${value}đ` : `${value} ${unit}`;
};

/** Phần trăm thay đổi; null khi kỳ so sánh = 0 (không chia được, không bịa số). */
export const percentChange = (current: number, previous: number): number | null =>
  previous > 0 ? ((current - previous) / previous) * 100 : null;

/* ============================================================
   Doanh thu & lãi gộp
   ============================================================ */

export interface DayRevenue {
  key: string;
  /** Nhãn ngắn dưới cột: "T6 9", ngày cuối là "Hôm nay". */
  label: string;
  revenue: number;
  profit: number;
}

export interface RevenueSummary {
  today: number;
  todayOrders: number;
  todayReturns: number;
  /** Cùng thứ tuần trước — so "thứ Năm với thứ Năm" vì bán lẻ có nhịp theo tuần. */
  sameWeekdayLastWeek: number;
  todayChangePct: number | null;
  last7: DayRevenue[];
  last7Total: number;
  prev7Total: number;
  last7ChangePct: number | null;
  monthRevenue: number;
  monthProfit: number;
  monthMarginPct: number | null;
  /** null khi dữ liệu đã tải không phủ hết tháng trước (đơn chỉ tải sẵn 60 ngày gần nhất). */
  prevMonthMarginPct: number | null;
  /** Tỷ trọng doanh thu Thứ Bảy + Chủ nhật trong 28 ngày qua. */
  weekendSharePct: number | null;
}

const isCompleted = (order: POSOrder) => (order.status || 'completed') === 'completed';

export const earliestOrderKey = (orders: POSOrder[]) => {
  let earliest = '';
  for (const order of orders) {
    if (!order.date) continue;
    const key = order.date.slice(0, 10);
    if (!earliest || key < earliest) earliest = key;
  }
  return earliest;
};

export const buildRevenueSummary = (
  orders: POSOrder[],
  products: POSProduct[],
  now: Date,
  inventoryTransactions?: InventoryTransaction[]
): RevenueSummary => {
  const todayKey = dateKey(now);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
  const windowStart = new Date(
    Math.min(prevMonthStart.getTime(), addDays(now, -27).getTime(), addDays(now, -13).getTime())
  );

  const rows = getSalesProfitRowsByDate(
    orders,
    products,
    { startDate: dateKey(windowStart), endDate: todayKey },
    { status: 'completed' },
    inventoryTransactions
  );
  // getSalesProfitRowsByDate trả hàng theo thứ tự ngày, mỗi ngày một hàng (kể cả ngày 0 đồng).
  const byKey = new Map<string, { revenue: number; profit: number }>();
  rows.forEach((row, index) => {
    byKey.set(dateKey(addDays(windowStart, index)), { revenue: row.revenue, profit: row.profit });
  });
  const revenueOn = (key: string) => byKey.get(key)?.revenue ?? 0;

  const todayCompleted = orders.filter(o => isCompleted(o) && o.date?.slice(0, 10) === todayKey);

  const last7: DayRevenue[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const day = addDays(now, -offset);
    const key = dateKey(day);
    const entry = byKey.get(key) ?? { revenue: 0, profit: 0 };
    last7.push({
      key,
      label: offset === 0 ? 'Hôm nay' : `${WEEKDAY_SHORT[day.getDay()]} ${day.getDate()}`,
      revenue: entry.revenue,
      profit: entry.profit,
    });
  }
  const last7Total = last7.reduce((sum, d) => sum + d.revenue, 0);
  let prev7Total = 0;
  for (let offset = 13; offset >= 7; offset--) prev7Total += revenueOn(dateKey(addDays(now, -offset)));

  let monthRevenue = 0;
  let monthProfit = 0;
  let prevRevenue = 0;
  let prevProfit = 0;
  const monthStartKey = dateKey(monthStart);
  const prevStartKey = dateKey(prevMonthStart);
  const prevEndKey = dateKey(prevMonthEnd);
  byKey.forEach((value, key) => {
    if (key >= monthStartKey && key <= todayKey) {
      monthRevenue += value.revenue;
      monthProfit += value.profit;
    } else if (key >= prevStartKey && key <= prevEndKey) {
      prevRevenue += value.revenue;
      prevProfit += value.profit;
    }
  });
  const earliest = earliestOrderKey(orders);
  const prevMonthCovered = Boolean(earliest) && earliest <= prevStartKey;

  let weekend = 0;
  let total28 = 0;
  for (let offset = 27; offset >= 0; offset--) {
    const day = addDays(now, -offset);
    const revenue = revenueOn(dateKey(day));
    total28 += revenue;
    if (day.getDay() === 0 || day.getDay() === 6) weekend += revenue;
  }

  const today = revenueOn(todayKey);
  const sameWeekdayLastWeek = revenueOn(dateKey(addDays(now, -7)));

  return {
    today,
    todayOrders: todayCompleted.filter(o => !o.isReturn).length,
    todayReturns: todayCompleted.filter(o => o.isReturn).length,
    sameWeekdayLastWeek,
    todayChangePct: percentChange(today, sameWeekdayLastWeek),
    last7,
    last7Total,
    prev7Total,
    last7ChangePct: percentChange(last7Total, prev7Total),
    monthRevenue,
    monthProfit,
    monthMarginPct: monthRevenue > 0 ? (monthProfit / monthRevenue) * 100 : null,
    prevMonthMarginPct: prevMonthCovered && prevRevenue > 0 ? (prevProfit / prevRevenue) * 100 : null,
    weekendSharePct: total28 > 0 ? (weekend / total28) * 100 : null,
  };
};

/* ============================================================
   Tồn kho theo mã & sức khỏe kệ
   ============================================================ */

/**
 * Quy tắc size của Phúc Sang: mỗi mã (mỗi màu) nhập 5 đôi.
 * Còn 4–5 đôi = đủ size; 3 đôi = thiếu vài size; 1–2 đôi = gãy size; 0 = hết hàng.
 */
export const SIZE_RULE = { fullMin: 4, partialMin: 3, brokenMin: 1 } as const;

export type StockStatus = 'full' | 'partial' | 'broken' | 'out';

export const classifyStock = (stock: number): StockStatus => {
  const qty = Number.isFinite(stock) ? stock : 0;
  if (qty >= SIZE_RULE.fullMin) return 'full';
  if (qty >= SIZE_RULE.partialMin) return 'partial';
  if (qty >= SIZE_RULE.brokenMin) return 'broken';
  return 'out';
};

export interface ModelStock {
  /** id sản phẩm cha nếu có biến thể, ngược lại id chính nó. */
  key: string;
  sku: string;
  name: string;
  location: string;
  group: string;
  stock: number;
  importPrice: number;
  status: StockStatus;
  createdAt?: string;
}

/** "Giày dép >> Sandal >> Sandal nữ" → "Sandal nữ". */
export const leafCategory = (path?: string) => {
  if (!path) return '';
  const parts = path
    .split(/>>|>/)
    .map(part => part.trim())
    .filter(Boolean);
  return parts[parts.length - 1] ?? '';
};

/**
 * Gộp sản phẩm thành "mã" để áp quy tắc size:
 * - Mẫu chia size thành biến thể (vài mẫu ít ỏi) → cộng tồn các biến thể về mã cha,
 *   nếu không mỗi size 1 đôi sẽ bị tính nhầm là gãy size.
 * - Bỏ dịch vụ và hàng ngừng kinh doanh.
 */
export const buildModels = (products: POSProduct[]): ModelStock[] => {
  const byId = new Map(products.map(product => [product.id, product]));
  const models = new Map<string, ModelStock>();

  for (const product of products) {
    if (product.status === 'Inactive' || product.productType === 'Dịch vụ') continue;
    if (product.isParent) continue; // dòng cha chỉ là tiêu đề, tồn nằm ở biến thể
    const parent = product.parentId ? byId.get(product.parentId) : undefined;
    const key = parent ? parent.id : product.id;
    const source = parent ?? product;
    const existing = models.get(key);
    const stock = Number(product.stock) || 0;
    if (existing) {
      existing.stock += stock;
      if (!existing.location && product.location) existing.location = product.location.trim();
      continue;
    }
    models.set(key, {
      key,
      sku: source.sku || product.sku || '',
      name: source.name || product.name || '',
      location: (source.location || product.location || '').trim(),
      group: leafCategory(source.categoryPath || product.categoryPath) || 'Chưa phân nhóm',
      stock,
      importPrice: Number(source.importPrice || product.importPrice) || 0,
      status: 'out',
      createdAt: source.createdAt || product.createdAt,
    });
  }

  return Array.from(models.values()).map(model => ({ ...model, status: classifyStock(model.stock) }));
};

/** Bản đồ productId / sku → key của mã, để cộng số bán theo mã. */
export const buildModelKeyIndex = (products: POSProduct[]) => {
  const byId = new Map(products.map(product => [product.id, product]));
  const index = new Map<string, string>();
  for (const product of products) {
    const parent = product.parentId ? byId.get(product.parentId) : undefined;
    const key = parent ? parent.id : product.id;
    index.set(product.id, key);
    if (product.sku) index.set(product.sku, key);
  }
  return index;
};

/** Số đôi đã bán theo mã kể từ `sinceKey` (chỉ đơn bán đã hoàn thành, không trừ phiếu trả). */
export const buildSoldByModel = (
  orders: POSOrder[],
  modelIndex: Map<string, string>,
  sinceKey: string
) => {
  const sold = new Map<string, number>();
  for (const order of orders) {
    if (!isCompleted(order) || order.isReturn || !order.date) continue;
    if (order.date.slice(0, 10) < sinceKey) continue;
    for (const item of order.items || []) {
      const key = modelIndex.get(item.productId) ?? modelIndex.get(item.sku);
      if (!key) continue;
      sold.set(key, (sold.get(key) ?? 0) + (Number(item.quantity) || 0));
    }
  }
  return sold;
};

export type ShelfStatus = 'full' | 'partial' | 'broken';

export interface ShelfHealth {
  key: string;
  label: string;
  /** Nhãn ngắn trên ô lưới: "12", "07", hoặc 3 ký tự đầu. */
  short: string;
  models: ModelStock[];
  displayed: number;
  full: number;
  partial: number;
  broken: number;
  status: ShelfStatus;
  /** Nhóm hàng chiếm nhiều mã nhất trên kệ — để ghi "Kệ 12 · Sandal nữ". */
  mainGroup: string;
}

export interface ShelfHealthResult {
  shelves: ShelfHealth[];
  /** 'location': theo ô "Vị trí" của hàng hóa; 'group': chưa gán vị trí → tạm theo nhóm hàng. */
  groupedBy: 'location' | 'group';
  /** Số mã đang bày nhưng chưa gán vị trí (chỉ có nghĩa khi groupedBy = 'location'). */
  unassigned: number;
  totals: { displayed: number; full: number; partial: number; broken: number; out: number };
}

/** Ngưỡng tô màu kệ (FORMULAS.md 9.3). */
export const SHELF_THRESHOLDS = { brokenRatio: 0.3, notFullRatio: 0.2 } as const;

export const shelfStatusOf = (displayed: number, partial: number, broken: number): ShelfStatus => {
  if (displayed <= 0) return 'full';
  if (broken / displayed >= SHELF_THRESHOLDS.brokenRatio) return 'broken';
  if ((broken + partial) / displayed >= SHELF_THRESHOLDS.notFullRatio) return 'partial';
  return 'full';
};

export const shortShelfLabel = (label: string) => {
  const digits = label.match(/\d+/);
  if (digits) return digits[0].length === 1 ? `0${digits[0]}` : digits[0].slice(0, 3);
  return label.trim().slice(0, 3).toUpperCase();
};

const naturalCompare = (a: string, b: string) =>
  a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' });

export const buildShelfHealth = (models: ModelStock[]): ShelfHealthResult => {
  const displayedModels = models.filter(model => model.stock > 0);
  const withLocation = displayedModels.filter(model => model.location);
  // Đa số mã đã gán vị trí → chia theo kệ thật; còn lại tạm chia theo nhóm hàng cho có ích.
  const groupedBy: 'location' | 'group' =
    displayedModels.length > 0 && withLocation.length / displayedModels.length >= 0.5
      ? 'location'
      : 'group';

  const buckets = new Map<string, ModelStock[]>();
  let unassigned = 0;
  for (const model of displayedModels) {
    const bucketKey = groupedBy === 'location' ? model.location : model.group;
    if (!bucketKey) {
      unassigned += 1;
      continue;
    }
    const list = buckets.get(bucketKey) ?? [];
    list.push(model);
    buckets.set(bucketKey, list);
  }

  const shelves: ShelfHealth[] = Array.from(buckets.entries())
    .map(([label, list]) => {
      const full = list.filter(m => m.status === 'full').length;
      const partial = list.filter(m => m.status === 'partial').length;
      const broken = list.filter(m => m.status === 'broken').length;
      const groupCount = new Map<string, number>();
      list.forEach(m => groupCount.set(m.group, (groupCount.get(m.group) ?? 0) + 1));
      const mainGroup =
        Array.from(groupCount.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
      return {
        key: label,
        label,
        short: shortShelfLabel(label),
        models: list,
        displayed: list.length,
        full,
        partial,
        broken,
        status: shelfStatusOf(list.length, partial, broken),
        mainGroup,
      };
    })
    .sort((a, b) => naturalCompare(a.label, b.label));

  return {
    shelves,
    groupedBy,
    unassigned: groupedBy === 'location' ? unassigned : 0,
    totals: {
      displayed: displayedModels.length,
      full: models.filter(m => m.status === 'full').length,
      partial: models.filter(m => m.status === 'partial').length,
      broken: models.filter(m => m.status === 'broken').length,
      out: models.filter(m => m.status === 'out').length,
    },
  };
};

/* ============================================================
   Việc cần xử lý (giai đoạn 1: tính tại chỗ, chưa có bảng "việc")
   ============================================================ */

export type ActionTone = 'accent' | 'amber' | 'info' | 'neutral';

export interface ActionFact {
  label: string;
  value: string;
}

export interface ActionItem {
  id: string;
  kind: 'shelf' | 'slow' | 'alert' | 'sync';
  title: string;
  subtitle: string;
  tag: { label: string; tone: ActionTone };
  impact: 'high' | 'normal';
  /** Trang mở khi bấm vào việc. */
  target?: string;
  /** Chi tiết cho thẻ mở rộng đầu danh sách. */
  detail?: {
    question: string;
    facts: ActionFact[];
    why: string;
    source: string;
    primaryLabel: string;
    primaryTarget: string;
    secondaryLabel?: string;
    secondaryTarget?: string;
  };
}

export const SLOW_MOVING_DAYS = 45;
/** Mã gãy size được coi là "bán chạy" khi bán từ 2 đôi trở lên trong 14 ngày. */
export const BESTSELLER_MIN_SOLD_14D = 2;

const ALERT_TARGET: Record<AppAlert['type'], string> = {
  low_stock: 'goods',
  overdue_debt: 'suppliers',
  revenue_drop: 'report-sales',
};

export interface ActionInput {
  models: ModelStock[];
  shelves: ShelfHealthResult;
  orders: POSOrder[];
  products: POSProduct[];
  inventoryTransactions?: InventoryTransaction[];
  alerts?: AppAlert[];
  offlinePendingCount?: number;
  now: Date;
}

const lastImportByProduct = (transactions: InventoryTransaction[] = []) => {
  const last = new Map<string, string>();
  for (const txn of transactions) {
    if (txn.type !== 'Import' || !txn.date) continue;
    const key = txn.date.slice(0, 10);
    for (const item of txn.items || []) {
      const prev = last.get(item.productId);
      if (!prev || key > prev) last.set(item.productId, key);
    }
  }
  return last;
};

export const buildActionItems = (input: ActionInput): ActionItem[] => {
  const { models, shelves, orders, products, inventoryTransactions, alerts = [], now } = input;
  const modelIndex = buildModelKeyIndex(products);
  const sold7 = buildSoldByModel(orders, modelIndex, dateKey(addDays(now, -6)));
  const sold14 = buildSoldByModel(orders, modelIndex, dateKey(addDays(now, -13)));
  const items: ActionItem[] = [];

  // 1) Kệ gãy size nhiều — quyết định nhập hàng là của chủ cửa hàng.
  shelves.shelves
    .filter(shelf => shelf.status === 'broken')
    .sort((a, b) => b.broken - a.broken)
    .slice(0, 3)
    .forEach(shelf => {
      const brokenModels = shelf.models.filter(m => m.status === 'broken');
      const soldWeek = brokenModels.reduce((sum, m) => sum + (sold7.get(m.key) ?? 0), 0);
      const onShelf = brokenModels.reduce((sum, m) => sum + m.stock, 0);
      const bestsellers = brokenModels.filter(
        m => (sold14.get(m.key) ?? 0) >= BESTSELLER_MIN_SOLD_14D
      ).length;
      const dailyRate = soldWeek / 7;
      const daysLeft = dailyRate > 0 ? Math.max(1, Math.round(onShelf / dailyRate)) : null;
      const where = shelves.groupedBy === 'location' ? shelf.label : `Nhóm ${shelf.label}`;
      const title =
        shelves.groupedBy === 'location' && shelf.mainGroup && shelf.mainGroup !== 'Chưa phân nhóm'
          ? `${where} · ${shelf.mainGroup}`
          : where;
      items.push({
        id: `shelf:${shelf.key}`,
        kind: 'shelf',
        title,
        subtitle: `${shelf.broken}/${shelf.displayed} mã gãy size (còn 1–2 đôi)${
          bestsellers ? ` · ${bestsellers} mã bán chạy` : ''
        }`,
        tag: { label: bestsellers ? 'Ảnh hưởng lớn' : 'Nhập hàng', tone: bestsellers ? 'accent' : 'amber' },
        impact: bestsellers ? 'high' : 'normal',
        target: 'goods',
        detail: {
          question: `Có nên nhập lại ${bestsellers || shelf.broken} mã ${
            bestsellers ? 'bán chạy ' : ''
          }đang gãy size ở ${where}?`,
          facts: [
            { label: 'Bán 7 ngày', value: `${soldWeek} đôi` },
            { label: 'Còn trên kệ', value: `${onShelf} đôi` },
            { label: 'Dự kiến hết', value: daysLeft ? `~${daysLeft} ngày` : 'Chưa bán' },
            { label: 'Mã bán chạy', value: `${bestsellers} mã` },
          ],
          why: 'Nhập hàng là quyết định chi tiền — CFO Brain chỉ đề xuất, chủ cửa hàng duyệt.',
          source: 'Tồn kho hiện tại · bán hàng 14 ngày',
          primaryLabel: 'Tạo phiếu nhập',
          primaryTarget: 'goods-purchase',
          secondaryLabel: 'Xem hàng hóa',
          secondaryTarget: 'goods',
        },
      });
    });

  // 2) Cảnh báo có sẵn của hệ thống (/api/alerts): tồn thấp, nợ NCC quá hạn, doanh thu giảm.
  alerts.forEach(alert => {
    items.push({
      id: `alert:${alert.id}`,
      kind: 'alert',
      title: alert.title,
      subtitle: alert.message,
      tag:
        alert.severity === 'critical'
          ? { label: 'Ảnh hưởng lớn', tone: 'accent' }
          : { label: 'Cảnh báo', tone: 'amber' },
      impact: alert.severity === 'critical' ? 'high' : 'normal',
      target: ALERT_TARGET[alert.type],
    });
  });

  // 3) Thao tác bán hàng chưa đồng bộ lên máy chủ.
  if ((input.offlinePendingCount ?? 0) > 0) {
    items.push({
      id: 'sync:offline',
      kind: 'sync',
      title: `${input.offlinePendingCount} thao tác chưa đồng bộ`,
      subtitle: 'Dữ liệu đang nằm trên máy này — bấm đồng bộ để đẩy lên máy chủ',
      tag: { label: 'Đồng bộ', tone: 'amber' },
      impact: 'high',
    });
  }

  // 4) Hàng chậm: còn hàng nhưng 45 ngày không bán đôi nào.
  //    Chỉ xét khi đơn đã tải phủ đủ 45 ngày, và mã đã có trong kho ít nhất 45 ngày
  //    (theo ngày tạo, hoặc lần nhập gần nhất) — tránh báo nhầm hàng mới về.
  const earliest = earliestOrderKey(orders);
  const slowSince = dateKey(addDays(now, -(SLOW_MOVING_DAYS - 1)));
  if (earliest && earliest <= slowSince) {
    const sold45 = buildSoldByModel(orders, modelIndex, slowSince);
    const lastImport = lastImportByProduct(inventoryTransactions);
    const slow = models.filter(model => {
      if (model.stock <= 0 || (sold45.get(model.key) ?? 0) > 0) return false;
      const since = model.createdAt?.slice(0, 10) || lastImport.get(model.key) || '';
      return Boolean(since) && since <= slowSince;
    });
    if (slow.length) {
      const pairs = slow.reduce((sum, m) => sum + m.stock, 0);
      const capital = slow.reduce((sum, m) => sum + m.stock * m.importPrice, 0);
      const examples = slow
        .slice()
        .sort((a, b) => b.stock * b.importPrice - a.stock * a.importPrice)
        .slice(0, 2)
        .map(m => m.sku || m.name)
        .join(', ');
      items.push({
        id: 'slow:45',
        kind: 'slow',
        title: `${slow.length} mã ${SLOW_MOVING_DAYS} ngày chưa bán`,
        subtitle: `Đang giữ ${pairs} đôi · ${formatMoneyInline(capital)} tiền vốn${
          examples ? ` · ví dụ ${examples}` : ''
        }`,
        tag: { label: 'Hàng chậm', tone: 'neutral' },
        impact: 'normal',
        target: 'goods',
      });
    }
  }

  const order: Record<ActionItem['kind'], number> = { shelf: 0, sync: 1, alert: 2, slow: 3 };
  return items.sort(
    (a, b) =>
      (a.impact === 'high' ? 0 : 1) - (b.impact === 'high' ? 0 : 1) || order[a.kind] - order[b.kind]
  );
};

/* ============================================================
   Gợi ý cải thiện (giai đoạn 1: theo quy tắc, có ghi nguồn — chưa dùng AI)
   ============================================================ */

export interface Insight {
  text: string;
  source: string;
  actionLabel: string;
  target: string;
}

export const buildInsight = (
  models: ModelStock[],
  revenue: Pick<RevenueSummary, 'weekendSharePct'>
): Insight | null => {
  const displayed = models.filter(m => m.stock > 0);
  const broken = displayed.filter(m => m.status === 'broken');
  if (displayed.length < 10 || broken.length < 3) return null;

  const total = new Map<string, number>();
  const brokenBy = new Map<string, number>();
  displayed.forEach(m => total.set(m.group, (total.get(m.group) ?? 0) + 1));
  broken.forEach(m => brokenBy.set(m.group, (brokenBy.get(m.group) ?? 0) + 1));

  let best: { group: string; brokenShare: number; modelShare: number; gap: number } | null = null;
  brokenBy.forEach((count, group) => {
    if (count < 3 || group === 'Chưa phân nhóm') return;
    const brokenShare = count / broken.length;
    const modelShare = (total.get(group) ?? 0) / displayed.length;
    const gap = brokenShare - modelShare;
    if (brokenShare >= 0.25 && gap > 0.1 && (!best || gap > best.gap)) {
      best = { group, brokenShare, modelShare, gap };
    }
  });
  if (!best) return null;
  const pick = best as { group: string; brokenShare: number; modelShare: number };

  const pct = (n: number) => Math.round(n * 100);
  let text = `Nhóm ${pick.group} chiếm ${pct(pick.brokenShare)}% số mã gãy size nhưng chỉ ${pct(
    pick.modelShare
  )}% tổng số mã đang bày.`;
  let source = 'Tồn kho hiện tại';
  if (revenue.weekendSharePct !== null && revenue.weekendSharePct >= 35) {
    text += ` Thứ Bảy và Chủ nhật mang về ${Math.round(
      revenue.weekendSharePct
    )}% doanh thu 4 tuần qua — nên bổ sung size nhóm này trước cuối tuần.`;
    source += ' · Bán hàng 28 ngày';
  }
  return { text, source, actionLabel: `Xem nhóm ${pick.group}`, target: 'goods' };
};
