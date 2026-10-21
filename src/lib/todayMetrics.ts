import type { InventoryTransaction, POSOrder, POSProduct, RevenueRecord } from '../../types';
import { buildModelKeyIndex } from './overviewMetrics';
import { addDaysKey, diffDays, shiftPeriod, shiftYearsKey, type Period } from './periods';
import { calcOrderRevenue, getOrderStatus, getSalesProfitRowsByDate } from './reportCalculations';

/**
 * Các ô số của trang Tổng quan chính (OVERVIEW-TODAY-01): Doanh thu, Giá vốn, Trả hàng, Lợi nhuận, Số hóa đơn,
 * mỗi ô so với kỳ liền trước (hôm qua…) và cùng kỳ 1–3 năm trước. Cùng cách tính với màn Kinh doanh:
 *   Doanh thu thuần = Doanh thu − Trả hàng; Lợi nhuận tạm tính = Doanh thu thuần − Giá vốn = Lãi gộp của màn Kinh doanh.
 * Công thức ghi ở docs/business-knowledge/FORMULAS.md mục 24.
 */

export interface SalesFigures {
  /** Doanh thu bán hàng (sau giảm giá, TRƯỚC khi trừ trả hàng). */
  revenue: number;
  /** Giá trị hàng khách trả lại. */
  returns: number;
  /** Doanh thu thuần = revenue − returns. */
  net: number;
  /** Giá vốn hàng bán đã trừ giá vốn hàng trả; null khi không có số (kỳ cũ chưa có giá vốn). */
  cogs: number | null;
  /** = net − cogs; null khi cogs null. */
  profit: number | null;
  /** Số hóa đơn bán (không tính đơn trả); null khi chưa biết. */
  orders: number | null;
}

export const EMPTY_FIGURES: SalesFigures = { revenue: 0, returns: 0, net: 0, cogs: 0, profit: 0, orders: 0 };

const dayOfOrder = (order: POSOrder) => {
  const raw = String(order.date || '');
  if (raw.length === 10) return raw;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const completed = (order: POSOrder) => getOrderStatus(order) === 'completed';

/** Giá trị hàng trả (phiếu trả đã hoàn thành) trong [start, end]. */
export const returnsOfOrders = (orders: POSOrder[], start: string, end: string): number => {
  let total = 0;
  for (const order of orders) {
    if (!order.isReturn || !completed(order)) continue;
    const key = dayOfOrder(order);
    if (key < start || key > end) continue;
    total += Math.abs(Number(order.totalAmount) || 0);
  }
  return total;
};

/** Số hóa đơn bán (không tính đơn trả) đã hoàn thành trong [start, end]. */
export const countSaleOrders = (orders: POSOrder[], start: string, end: string): number => {
  let n = 0;
  for (const order of orders) {
    if (order.isReturn || !completed(order)) continue;
    const key = dayOfOrder(order);
    if (key >= start && key <= end) n += 1;
  }
  return n;
};

/** Từ đơn trong app: cùng hàm với Báo cáo bán hàng / màn Kinh doanh nên khớp số lãi gộp. */
export const figuresFromOrders = (
  orders: POSOrder[],
  products: POSProduct[],
  inventoryTransactions: InventoryTransaction[] | undefined,
  start: string,
  end: string
): SalesFigures => {
  if (start > end) return { ...EMPTY_FIGURES };
  const rows = getSalesProfitRowsByDate(orders, products, { startDate: start, endDate: end }, { status: 'completed' }, inventoryTransactions);
  const net = rows.reduce((s, r) => s + r.revenue, 0); // đã trừ trả hàng
  const cogs = rows.reduce((s, r) => s + r.cogs, 0); // đã trừ giá vốn hàng trả
  const returns = returnsOfOrders(orders, start, end);
  return {
    revenue: net + returns,
    returns,
    net,
    cogs,
    profit: net - cogs,
    orders: countSaleOrders(orders, start, end),
  };
};

/**
 * Số 6 ô của TỪNG NGÀY trong [start, end] (ngày không có đơn thì không có mặt trong kết quả).
 * Cộng các ngày lại = đúng `figuresFromOrders` của cả kỳ (doanh thu, trả hàng, giá vốn, số hóa đơn) — dùng cho bảng tổng theo ngày
 * ở máy chủ (routes/salesDaySummary.ts, OVERVIEW-SERVER-02).
 */
export const figuresByDay = (
  orders: POSOrder[],
  products: POSProduct[],
  inventoryTransactions: InventoryTransaction[] | undefined,
  start: string,
  end: string
): Map<string, SalesFigures> => {
  const out = new Map<string, SalesFigures>();
  if (start > end) return out;
  const days: string[] = [];
  for (let k = start; k <= end; k = addDaysKey(k, 1)) days.push(k);
  const rows = getSalesProfitRowsByDate(orders, products, { startDate: start, endDate: end }, { status: 'completed' }, inventoryTransactions);
  const aligned = rows.length === days.length;
  const returnsByDay = new Map<string, number>();
  const countByDay = new Map<string, number>();
  for (const order of orders) {
    if (!completed(order)) continue;
    const key = dayOfOrder(order);
    if (key < start || key > end) continue;
    if (order.isReturn) returnsByDay.set(key, (returnsByDay.get(key) ?? 0) + Math.abs(Number(order.totalAmount) || 0));
    else countByDay.set(key, (countByDay.get(key) ?? 0) + 1);
  }
  days.forEach((day, i) => {
    // Hàng báo cáo xếp đúng thứ tự ngày; nếu lệch (múi giờ lạ) thì tính riêng từng ngày cho chắc.
    const f = aligned
      ? (() => {
          const returns = returnsByDay.get(day) ?? 0;
          const net = rows[i].revenue;
          return { revenue: net + returns, returns, net, cogs: rows[i].cogs, profit: net - rows[i].cogs, orders: countByDay.get(day) ?? 0 } as SalesFigures;
        })()
      : figuresFromOrders(orders, products, inventoryTransactions, day, day);
    if (f.revenue !== 0 || f.returns !== 0 || f.net !== 0 || (f.cogs ?? 0) !== 0 || (f.orders ?? 0) !== 0) out.set(day, f);
  });
  return out;
};

/** Từ bảng doanh thu KiotViet (revenue_records) — dùng cho kỳ cũ ngoài số đơn app đã tải. */
export const figuresFromRecords = (records: RevenueRecord[], start: string, end: string): SalesFigures | null => {
  let gross = 0;
  let discount = 0;
  let returns = 0;
  let cogs = 0;
  let profit = 0;
  let any = false;
  for (const r of records) {
    const key = String(r.date || '').slice(0, 10);
    if (key < start || key > end) continue;
    gross += Number(r.totalGrossRevenue) || 0;
    discount += Number(r.discount) || 0;
    returns += Number(r.returnsValue) || 0;
    cogs += Number(r.totalCogs) || 0;
    profit += Number(r.grossProfit) || 0;
    any = true;
  }
  const revenue = gross - discount;
  if (!any || (revenue === 0 && returns === 0)) return null;
  // Kỳ chưa nhập giá vốn: không bịa lợi nhuận.
  const hasCost = cogs > 0 || profit !== 0;
  return {
    revenue,
    returns,
    net: revenue - returns,
    cogs: hasCost ? cogs : null,
    profit: hasCost ? revenue - returns - cogs : null,
    orders: null,
  };
};

/* ============================================================
   Kỳ so sánh
   ============================================================ */

export type CompareKey = 'prev' | 'ly' | 'ly2' | 'ly3';
export interface CompareRange {
  key: CompareKey;
  label: string;
  start: string;
  end: string;
}

const PREV_LABEL: Record<string, string> = {
  day: 'Hôm qua',
  week: 'Tuần trước',
  month: 'Tháng trước',
  quarter: 'Quý trước',
  lunarMonth: 'Tháng âm trước',
  lunarYear: 'Năm âm trước',
  custom: 'Kỳ liền trước',
};

/**
 * Kỳ liền trước + cùng kỳ 1, 2 và 3 năm trước, cắt "đến cùng ngày" với `cutoff` (ngày cuối được tính của kỳ đang xem).
 * Cùng kỳ năm trước = cùng ngày dương lịch (không theo thứ). Kỳ năm: không có "kỳ liền trước" vì trùng cùng kỳ năm trước.
 */
export const buildCompareRanges = (period: Period, cutoff: string, todayKey: string): CompareRange[] => {
  if (!cutoff) return [];
  const out: CompareRange[] = [];
  const offset = diffDays(period.start, cutoff);

  if (period.kind !== 'year') {
    if (period.kind === 'day') {
      const d = addDaysKey(period.start, -1);
      out.push({ key: 'prev', label: PREV_LABEL.day, start: d, end: d });
    } else {
      const prev = shiftPeriod(period, -1, todayKey);
      if (prev) {
        const end = addDaysKey(prev.start, offset);
        out.push({ key: 'prev', label: PREV_LABEL[period.kind] ?? 'Kỳ liền trước', start: prev.start, end: end > prev.end ? prev.end : end });
      }
    }
  }
  const year = Number(period.start.slice(0, 4));
  ([1, 2, 3] as const).forEach(back => {
    out.push({
      key: back === 1 ? 'ly' : back === 2 ? 'ly2' : 'ly3',
      label: `Cùng kỳ ${year - back}`,
      start: shiftYearsKey(period.start, -back),
      end: shiftYearsKey(cutoff, -back),
    });
  });
  return out;
};

/** % thay đổi; null khi kỳ so sánh không có số (hoặc bằng 0). */
export const deltaPct = (current: number | null, previous: number | null): number | null =>
  current === null || previous === null || previous <= 0 ? null : ((current - previous) / previous) * 100;

/* ============================================================
   Top sản phẩm bán chạy (theo mã cha, như KiotViet)
   ============================================================ */

export interface TopModel {
  key: string;
  name: string;
  sku: string;
  revenue: number;
  quantity: number;
}

export const topSellingModels = (
  orders: POSOrder[],
  products: POSProduct[],
  start: string,
  end: string,
  by: 'revenue' | 'quantity',
  limit = 10
): TopModel[] => {
  const byId = new Map(products.map(p => [p.id, p]));
  const bySku = new Map(products.filter(p => p.sku).map(p => [p.sku, p]));
  const index = buildModelKeyIndex(products);
  const acc = new Map<string, TopModel>();

  for (const order of orders) {
    if (!completed(order)) continue;
    const key = dayOfOrder(order);
    if (key < start || key > end) continue;
    const sign = order.isReturn ? -1 : 1;
    for (const item of order.items || []) {
      const product = byId.get(item.productId) ?? bySku.get(item.sku);
      const modelKey = index.get(item.productId) ?? index.get(item.sku) ?? item.productId ?? item.sku;
      if (!modelKey) continue;
      const modelProduct = byId.get(modelKey) ?? product;
      const qty = Math.abs(Number(item.quantity) || 0);
      const line =
        Math.abs(Number(item.total)) || Math.max(0, qty * (Number(item.price) || 0) - Math.abs(Number(item.discount) || 0));
      const row = acc.get(modelKey) ?? {
        key: modelKey,
        name: modelProduct?.name || item.name || modelKey,
        sku: modelProduct?.sku || item.sku || '',
        revenue: 0,
        quantity: 0,
      };
      row.revenue += sign * line;
      row.quantity += sign * qty;
      acc.set(modelKey, row);
    }
  }
  return Array.from(acc.values())
    .filter(r => (by === 'revenue' ? r.revenue : r.quantity) > 0)
    .sort((a, b) => (by === 'revenue' ? b.revenue - a.revenue : b.quantity - a.quantity))
    .slice(0, limit);
};

/* ============================================================
   Biểu đồ doanh thu (Theo ngày / giờ / thứ)
   ============================================================ */

/** Doanh thu theo giờ 0–23 (đơn bán +, phiếu trả −) trong [start, end]. */
export const revenueByHour = (orders: POSOrder[], start: string, end: string): number[] => {
  const hours = new Array<number>(24).fill(0);
  for (const order of orders) {
    if (!completed(order)) continue;
    const key = dayOfOrder(order);
    if (key < start || key > end) continue;
    const when = new Date(String(order.date).length === 10 ? `${order.date}T12:00:00` : order.date);
    if (Number.isNaN(when.getTime())) continue;
    const amount = order.isReturn
      ? -Math.abs(Number(order.totalAmount) || 0)
      : Math.abs(Number(order.finalAmount ?? order.totalAmount) || 0);
    hours[when.getHours()] += amount;
  }
  return hours;
};

/** Doanh thu theo thứ: ô 0 = Thứ 2 … ô 6 = Chủ nhật. */
export const revenueByWeekday = (daily: Map<string, number>, start: string, end: string): number[] => {
  const days = new Array<number>(7).fill(0);
  for (let k = start; k <= end; k = addDaysKey(k, 1)) {
    const v = daily.get(k);
    if (v === undefined) continue;
    const [y, m, d] = k.split('-').map(Number);
    const wd = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // 0 = Thứ 2
    days[wd] += v;
  }
  return days;
};

/** Doanh thu thuần từng ngày từ đơn app (đơn bán sau giảm giá, trừ phiếu trả) — bù cho ngày bảng KiotViet chưa có dòng. */
export const netRevenueByDay = (orders: POSOrder[]): Map<string, number> => {
  const out = new Map<string, number>();
  for (const order of orders) {
    if (!completed(order)) continue;
    const key = dayOfOrder(order);
    out.set(key, (out.get(key) ?? 0) + calcOrderRevenue(order));
  }
  return out;
};
