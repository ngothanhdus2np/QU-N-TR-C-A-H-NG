/**
 * Số liệu cho Màn Kinh doanh (BUSINESS-SCREEN-01) — "Bố cục mới".
 *
 * Hàm thuần (không React, không gọi mạng) để test được; màn hình chỉ việc vẽ.
 * Công thức ghi ở docs/business-knowledge/FORMULAS.md mục 13.
 *
 * Nguồn dữ liệu:
 * - Doanh thu theo ngày: `revenue_records.netRevenue` (đủ lịch sử từ 2023 → so cùng kỳ được).
 *   Ngày nào chưa có dòng doanh thu mà có đơn bán → lấy doanh thu từ đơn (giống Báo cáo bán hàng).
 * - Lãi gộp: đi qua `getSalesProfitRowsByDate()` (cùng hàm Báo cáo bán hàng) trên đơn của tháng.
 *   `revenue_records.grossProfit` các năm cũ không tin được (có tháng âm, giá vốn = 0) nên KHÔNG dùng.
 * - Chi phí: `expense_records` (sổ chi phí) trong tháng.
 * - Mục tiêu: `system_configs.monthly_targets`.
 */
import type {
  ExpenseRecord,
  InventoryTransaction,
  MonthlyTarget,
  MonthlyTargets,
  POSOrder,
  POSProduct,
  RevenueRecord,
  SupplierDebtRecord,
} from '../../types';
import { getSalesProfitRowsByDate } from './reportCalculations';
import { buildModels, dateKey, percentChange } from './overviewMetrics';

/* ============================================================
   Tháng & ngày
   ============================================================ */

export const monthKeyOf = (date: Date) => dateKey(date).slice(0, 7);

export const daysInMonth = (year: number, month1: number) => new Date(year, month1, 0).getDate();

export const parseMonthKey = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return { year: y, month: m };
};

export const shiftMonthKey = (key: string, delta: number) => {
  const { year, month } = parseMonthKey(key);
  const d = new Date(year, month - 1 + delta, 1);
  return monthKeyOf(d);
};

const pad2 = (n: number) => String(n).padStart(2, '0');
const dayKeyOf = (year: number, month1: number, day: number) => `${year}-${pad2(month1)}-${pad2(day)}`;

/* ============================================================
   Doanh thu theo ngày
   ============================================================ */

/** Gộp revenue_records thành bảng ngày → doanh thu thuần (cộng nếu 1 ngày có nhiều dòng). */
export const buildDailyRevenueIndex = (records: RevenueRecord[] = []) => {
  const index = new Map<string, number>();
  for (const record of records) {
    if (!record?.date) continue;
    const key = String(record.date).slice(0, 10);
    index.set(key, (index.get(key) ?? 0) + (Number(record.netRevenue) || 0));
  }
  return index;
};

/** Ngày gần nhất có doanh thu khác 0 (từ revenue_records hoặc đơn bán). '' khi chưa có gì. */
export const latestRevenueDayKey = (index: Map<string, number>, orders: POSOrder[] = []) => {
  let latest = '';
  index.forEach((value, key) => {
    if (value !== 0 && key > latest) latest = key;
  });
  for (const order of orders) {
    if ((order.status || 'completed') !== 'completed' || !order.date) continue;
    const key = dateKey(new Date(order.date));
    if (key > latest) latest = key;
  }
  return latest;
};

/* ============================================================
   Kết quả
   ============================================================ */

export interface YearCompare {
  year: number;
  /** Doanh thu cùng tháng năm đó, từ ngày 1 đến cùng ngày so sánh. */
  sameDays: number;
  /** Doanh thu cả tháng năm đó. */
  fullMonth: number;
  /** % thay đổi của tháng đang xem so với `sameDays`; null khi năm đó không có dữ liệu. */
  changePct: number | null;
  hasData: boolean;
}

export interface CumulativeSeries {
  year: number;
  /** Doanh thu cộng dồn theo ngày, phần tử i = ngày i+1. */
  points: number[];
}

export interface MonthBar {
  month: number;
  /** Doanh thu tháng; null = chưa có dữ liệu tháng đó. */
  values: Record<number, number | null>;
}

export interface ExpenseLine {
  category: string;
  amount: number;
}

export type PaceStatus = 'ahead' | 'on-track' | 'behind' | 'no-target';

export interface BusinessSummary {
  monthKey: string;
  year: number;
  month: number;
  daysInMonth: number;
  /** Ngày cuối được tính ("đến cùng ngày"): hôm nay / ngày cuối có dữ liệu / ngày cuối tháng. */
  compareDay: number;
  isCurrentMonth: boolean;
  /** Ngày gần nhất có dữ liệu bán hàng trên toàn hệ thống ('YYYY-MM-DD' hoặc ''). */
  latestDataDay: string;

  revenue: number;
  target: MonthlyTarget | null;
  /** 'saved' = người dùng tự đặt; 'last-year' = tự lấy bằng cả tháng cùng kỳ năm trước; null = không có. */
  targetSource: 'saved' | 'last-year' | null;
  targetProgressPct: number | null;
  timeProgressPct: number;
  pace: PaceStatus;
  /** Doanh thu cần mỗi ngày còn lại để đạt mục tiêu (chỉ tháng hiện tại). */
  neededPerDay: number | null;
  daysLeft: number;

  compares: YearCompare[];
  ytd: { current: number; previous: number; changePct: number | null; hasPrevious: boolean };

  cumulative: CumulativeSeries[];
  /** Dự kiến cả tháng = doanh thu hiện có + phần còn lại của năm trước × (nhịp năm nay / nhịp năm trước). */
  projection: { value: number; lastYearRemaining: number } | null;

  months: MonthBar[];
  barYears: number[];

  profit: {
    /** Có tính được lãi gộp không (đã có đơn của tháng). */
    available: boolean;
    grossProfit: number;
    salesRevenue: number;
    marginPct: number | null;
    targetMarginPct: number | null;
    /** Lãi gộp cộng dồn theo ngày (để tìm ngày qua hòa vốn). */
    dailyProfit: number[];
  };

  expenses: {
    lines: ExpenseLine[];
    total: number;
    count: number;
  };

  netProfit: number | null;
  breakEven: {
    /** Doanh thu cần để đủ chi phí tháng = chi phí / biên lãi gộp. */
    revenueNeeded: number | null;
    /** Ngày (1–31) lãi gộp cộng dồn vượt chi phí tháng; null nếu chưa qua. */
    passedDay: number | null;
  };
}

export interface BusinessInput {
  monthKey: string;
  now: Date;
  revenueRecords: RevenueRecord[];
  /** Đơn của tháng đang xem (hoặc rộng hơn) — dùng tính lãi gộp. */
  orders: POSOrder[];
  /** Đơn đã có đủ cho cả tháng chưa (false → không tính lãi gộp, tránh số thiếu). */
  ordersCoverMonth: boolean;
  products: POSProduct[];
  inventoryTransactions?: InventoryTransaction[];
  expenses?: ExpenseRecord[];
  targets?: MonthlyTargets;
}

const PACE_TOLERANCE_PCT = 3;

export const buildBusinessSummary = (input: BusinessInput): BusinessSummary => {
  const { monthKey, now, orders, ordersCoverMonth, products, inventoryTransactions } = input;
  const { year, month } = parseMonthKey(monthKey);
  const dim = daysInMonth(year, month);
  const todayKey = dateKey(now);
  const isCurrentMonth = monthKeyOf(now) === monthKey;

  const recordIndex = buildDailyRevenueIndex(input.revenueRecords);
  const latestDataDay = latestRevenueDayKey(recordIndex, orders);

  // ---- Lãi gộp + doanh thu theo đơn (cùng hàm Báo cáo bán hàng) ----
  const monthStartKey = dayKeyOf(year, month, 1);
  const monthEndKey = dayKeyOf(year, month, dim);
  const profitRows = getSalesProfitRowsByDate(
    orders,
    products,
    { startDate: monthStartKey, endDate: monthEndKey },
    { status: 'completed' },
    inventoryTransactions
  );
  const orderRevenueByDay: number[] = [];
  const orderProfitByDay: number[] = [];
  for (let i = 0; i < dim; i++) {
    orderRevenueByDay.push(profitRows[i]?.revenue ?? 0);
    orderProfitByDay.push(profitRows[i]?.profit ?? 0);
  }

  /** Doanh thu 1 ngày: ưu tiên revenue_records; ngày chưa có dòng thì lấy từ đơn của tháng đang xem. */
  const revenueOn = (y: number, m: number, d: number) => {
    const key = dayKeyOf(y, m, d);
    const fromRecord = recordIndex.get(key);
    if (fromRecord !== undefined) return fromRecord;
    if (y === year && m === month) return orderRevenueByDay[d - 1] ?? 0;
    return 0;
  };

  const monthHasData = (y: number, m: number) => {
    const days = daysInMonth(y, m);
    for (let d = 1; d <= days; d++) if (revenueOn(y, m, d) !== 0) return true;
    return false;
  };

  // ---- Ngày so sánh ----
  let compareDay = dim;
  if (isCurrentMonth) {
    compareDay = now.getDate();
  } else if (latestDataDay && latestDataDay >= monthStartKey && latestDataDay <= monthEndKey) {
    compareDay = Number(latestDataDay.slice(8, 10));
  } else if (monthStartKey > todayKey) {
    compareDay = 0;
  }

  const sumRange = (y: number, m: number, fromDay: number, toDay: number) => {
    const days = daysInMonth(y, m);
    let total = 0;
    for (let d = fromDay; d <= Math.min(toDay, days); d++) total += revenueOn(y, m, d);
    return total;
  };

  const revenue = sumRange(year, month, 1, compareDay);

  // ---- So cùng kỳ 2 năm trước ----
  const compares: YearCompare[] = [1, 2].map(back => {
    const y = year - back;
    const hasData = monthHasData(y, month);
    const sameDays = sumRange(y, month, 1, compareDay);
    const fullMonth = sumRange(y, month, 1, 31);
    return {
      year: y,
      sameDays,
      fullMonth,
      hasData,
      changePct: hasData && compareDay > 0 ? percentChange(revenue, sameDays) : null,
    };
  });

  // ---- Mục tiêu ----
  // Chưa đặt mục tiêu → mặc định = doanh thu cả tháng cùng kỳ năm trước (nếu năm trước có dữ liệu).
  const rawTarget = input.targets?.[monthKey];
  const savedTarget = rawTarget && Number(rawTarget.revenue) > 0 ? rawTarget : null;
  const lastYearFull = compares[0].hasData ? compares[0].fullMonth : 0;
  const target: MonthlyTarget | null = savedTarget ?? (lastYearFull > 0 ? { revenue: lastYearFull } : null);
  const targetSource: BusinessSummary['targetSource'] = savedTarget ? 'saved' : target ? 'last-year' : null;
  const timeProgressPct = dim > 0 ? (compareDay / dim) * 100 : 0;
  const targetProgressPct = target ? (revenue / target.revenue) * 100 : null;
  let pace: PaceStatus = 'no-target';
  if (targetProgressPct !== null) {
    const gap = targetProgressPct - timeProgressPct;
    pace = gap > PACE_TOLERANCE_PCT ? 'ahead' : gap < -PACE_TOLERANCE_PCT ? 'behind' : 'on-track';
  }
  const daysLeft = isCurrentMonth ? dim - compareDay : 0;
  const neededPerDay =
    target && isCurrentMonth && daysLeft > 0 ? Math.max(0, target.revenue - revenue) / daysLeft : null;

  // ---- Lũy kế năm đến cùng ngày ----
  let ytdCurrent = 0;
  let ytdPrevious = 0;
  for (let m = 1; m <= month; m++) {
    const lastDay = m === month ? compareDay : 31;
    ytdCurrent += sumRange(year, m, 1, lastDay);
    ytdPrevious += sumRange(year - 1, m, 1, lastDay);
  }
  const hasPreviousYtd = ytdPrevious > 0;

  // ---- Đường cộng dồn ----
  const cumulativeFor = (y: number, upto: number): number[] => {
    const points: number[] = [];
    let running = 0;
    for (let d = 1; d <= upto; d++) {
      running += revenueOn(y, month, d);
      points.push(running);
    }
    return points;
  };
  const cumulative: CumulativeSeries[] = [{ year, points: cumulativeFor(year, compareDay) }];
  compares.forEach(c => {
    if (c.hasData) cumulative.push({ year: c.year, points: cumulativeFor(c.year, daysInMonth(c.year, month)) });
  });

  // ---- Dự kiến cả tháng (chỉ khi tháng chưa hết) ----
  let projection: BusinessSummary['projection'] = null;
  const lastYear = compares[0];
  if (compareDay > 0 && compareDay < dim && lastYear.hasData && lastYear.sameDays > 0) {
    const lastYearRemaining = Math.max(0, lastYear.fullMonth - lastYear.sameDays);
    const rhythm = revenue / lastYear.sameDays;
    projection = { value: revenue + lastYearRemaining * rhythm, lastYearRemaining };
  }

  // ---- 12 tháng × 3 năm ----
  const barYears = [year - 2, year - 1, year];
  const months: MonthBar[] = [];
  for (let m = 1; m <= 12; m++) {
    const values: Record<number, number | null> = {};
    barYears.forEach(y => {
      const startKey = dayKeyOf(y, m, 1);
      if (startKey > todayKey) {
        values[y] = null;
        return;
      }
      values[y] = monthHasData(y, m) ? sumRange(y, m, 1, 31) : null;
    });
    months.push({ month: m, values });
  }

  // ---- Lãi gộp ----
  const profitDays = Math.max(0, compareDay);
  let grossProfit = 0;
  let salesRevenue = 0;
  const dailyProfit: number[] = [];
  for (let i = 0; i < profitDays; i++) {
    grossProfit += orderProfitByDay[i];
    salesRevenue += orderRevenueByDay[i];
    dailyProfit.push(orderProfitByDay[i]);
  }
  const profitAvailable = ordersCoverMonth && salesRevenue > 0;
  const marginPct = profitAvailable ? (grossProfit / salesRevenue) * 100 : null;
  const targetMarginPct =
    target?.grossMarginPct !== undefined && Number(target.grossMarginPct) > 0 ? Number(target.grossMarginPct) : null;

  // ---- Chi phí tháng (sổ chi phí) ----
  const byCategory = new Map<string, number>();
  let expenseCount = 0;
  for (const expense of input.expenses ?? []) {
    if (!expense?.date || String(expense.date).slice(0, 7) !== monthKey) continue;
    const amount = Number(expense.amount) || 0;
    if (amount === 0) continue;
    const category = (expense.category || 'Khác').trim() || 'Khác';
    byCategory.set(category, (byCategory.get(category) ?? 0) + amount);
    expenseCount += 1;
  }
  const lines = Array.from(byCategory.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);
  const expenseTotal = lines.reduce((sum, line) => sum + line.amount, 0);

  const netProfit = profitAvailable && expenseCount > 0 ? grossProfit - expenseTotal : null;

  let passedDay: number | null = null;
  if (profitAvailable && expenseTotal > 0) {
    let running = 0;
    for (let i = 0; i < dailyProfit.length; i++) {
      running += dailyProfit[i];
      if (running >= expenseTotal) {
        passedDay = i + 1;
        break;
      }
    }
  }
  const revenueNeeded =
    profitAvailable && expenseTotal > 0 && marginPct !== null && marginPct > 0
      ? expenseTotal / (marginPct / 100)
      : null;

  return {
    monthKey,
    year,
    month,
    daysInMonth: dim,
    compareDay,
    isCurrentMonth,
    latestDataDay,
    revenue,
    target,
    targetSource,
    targetProgressPct,
    timeProgressPct,
    pace,
    neededPerDay,
    daysLeft,
    compares,
    ytd: {
      current: ytdCurrent,
      previous: ytdPrevious,
      changePct: hasPreviousYtd ? percentChange(ytdCurrent, ytdPrevious) : null,
      hasPrevious: hasPreviousYtd,
    },
    cumulative,
    projection,
    months,
    barYears,
    profit: {
      available: profitAvailable,
      grossProfit,
      salesRevenue,
      marginPct,
      targetMarginPct,
      dailyProfit,
    },
    expenses: { lines, total: expenseTotal, count: expenseCount },
    netProfit,
    breakEven: { revenueNeeded, passedDay },
  };
};

/* ============================================================
   Tiền đang nằm ở đâu
   ============================================================ */

export interface MoneyPosition {
  /** Tiền nằm trong hàng = Σ tồn × giá nhập (mã còn hàng). */
  stockValue: number;
  /** Số ngày bán hết ≈ tiền trong hàng / giá vốn bán ra bình quân 1 ngày; null khi chưa tính được. */
  stockDays: number | null;
  /** Còn nợ nhà cung cấp = Σ(nhập + điều chỉnh − trả − chiết khấu), không âm. */
  supplierDebt: number;
  /** Số NCC đang còn nợ > 0. */
  suppliersOwed: number;
}

export const buildMoneyPosition = (
  products: POSProduct[],
  supplierDebts: SupplierDebtRecord[] = [],
  avgDailyCogs: number | null
): MoneyPosition => {
  const models = buildModels(products);
  const stockValue = models.reduce((sum, m) => sum + (m.stock > 0 ? m.stock * m.importPrice : 0), 0);

  const bySupplier = new Map<string, number>();
  for (const debt of supplierDebts) {
    const key = debt.supplierId || debt.supplierName || '?';
    const amount = Number(debt.amount) || 0;
    const signed =
      debt.type === 'purchase' || debt.type === 'adjustment' ? amount : -amount; // payment, discount
    bySupplier.set(key, (bySupplier.get(key) ?? 0) + signed);
  }
  let supplierDebt = 0;
  let suppliersOwed = 0;
  bySupplier.forEach(value => {
    if (value > 0) {
      supplierDebt += value;
      suppliersOwed += 1;
    }
  });

  return {
    stockValue,
    stockDays: avgDailyCogs && avgDailyCogs > 0 ? stockValue / avgDailyCogs : null,
    supplierDebt,
    suppliersOwed,
  };
};

/** Giá vốn bán ra bình quân 1 ngày trong tháng đang xem (doanh thu đơn − lãi gộp) / số ngày. */
export const averageDailyCogs = (summary: BusinessSummary): number | null => {
  if (!summary.profit.available || summary.compareDay <= 0) return null;
  const cogs = summary.profit.salesRevenue - summary.profit.grossProfit;
  return cogs > 0 ? cogs / summary.compareDay : null;
};

/* ============================================================
   Vì sao biên lãi thấp — theo nhóm hàng (ước tính)
   ============================================================ */

export interface GroupMargin {
  group: string;
  revenue: number;
  /** Giá vốn ước tính = số lượng × giá nhập (item.importPrice nếu có, không thì giá nhập hiện tại). */
  cost: number;
  marginPct: number | null;
  sharePct: number;
}

/**
 * Lãi gộp theo nhóm hàng (cấp cuối của categoryPath) cho các đơn bán hoàn thành trong tháng,
 * đến hết ngày `uptoDay`. Chỉ dùng để tìm NGUYÊN NHÂN (nhóm nào kéo biên xuống) — con số lãi gộp
 * chính thức vẫn lấy từ getSalesProfitRowsByDate. Bỏ phiếu trả cho gọn (ghi rõ trong FORMULAS 13).
 */
export const buildGroupMargins = (
  orders: POSOrder[],
  products: POSProduct[],
  monthKey: string,
  uptoDay: number
): GroupMargin[] => {
  const byId = new Map(products.map(p => [p.id, p]));
  const bySku = new Map(products.filter(p => p.sku).map(p => [p.sku, p]));
  const groupOf = (product?: POSProduct) => {
    if (!product) return 'Chưa phân nhóm';
    const parent = product.parentId ? byId.get(product.parentId) : undefined;
    const path = (parent ?? product).categoryPath || product.categoryPath;
    const parts = (path || '').split(/>>|>/).map(x => x.trim()).filter(Boolean);
    return parts[parts.length - 1] || 'Chưa phân nhóm';
  };
  const endKey = `${monthKey}-${pad2(Math.max(1, uptoDay))}`;
  const acc = new Map<string, { revenue: number; cost: number }>();
  for (const order of orders) {
    if ((order.status || 'completed') !== 'completed' || order.isReturn || !order.date) continue;
    const key = dateKey(new Date(order.date));
    if (key.slice(0, 7) !== monthKey || key > endKey) continue;
    for (const item of order.items || []) {
      if (item.lineType === 'return') continue;
      const product = byId.get(item.productId) ?? bySku.get(item.sku);
      const qty = Number(item.quantity) || 0;
      const revenue = Number(item.total) || (Number(item.price) || 0) * qty - (Number(item.discount) || 0);
      const unitCost = Number(item.importPrice) || Number(product?.importPrice) || 0;
      const group = groupOf(product);
      const entry = acc.get(group) ?? { revenue: 0, cost: 0 };
      entry.revenue += revenue;
      entry.cost += unitCost * qty;
      acc.set(group, entry);
    }
  }
  const total = Array.from(acc.values()).reduce((s, g) => s + g.revenue, 0);
  return Array.from(acc.entries())
    .map(([group, g]) => ({
      group,
      revenue: g.revenue,
      cost: g.cost,
      marginPct: g.revenue > 0 ? ((g.revenue - g.cost) / g.revenue) * 100 : null,
      sharePct: total > 0 ? (g.revenue / total) * 100 : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);
};

export interface MarginInsight {
  group: string;
  sharePct: number;
  groupMarginPct: number;
  /** Biên lãi gộp (ước tính) nếu bỏ nhóm này ra. */
  marginWithoutPct: number;
}

/** Nhóm chiếm ≥ 10% doanh thu mà biên thấp hơn biên chung ≥ 8 điểm — nhóm thấp nhất được chọn. */
export const findMarginDrag = (groups: GroupMargin[]): MarginInsight | null => {
  const revenue = groups.reduce((s, g) => s + g.revenue, 0);
  const cost = groups.reduce((s, g) => s + g.cost, 0);
  if (revenue <= 0) return null;
  const overall = ((revenue - cost) / revenue) * 100;
  const candidates = groups.filter(
    g => g.group !== 'Chưa phân nhóm' && g.sharePct >= 10 && g.marginPct !== null && g.marginPct <= overall - 8
  );
  if (!candidates.length) return null;
  const worst = candidates.sort((a, b) => (a.marginPct ?? 0) - (b.marginPct ?? 0))[0];
  const restRevenue = revenue - worst.revenue;
  if (restRevenue <= 0) return null;
  return {
    group: worst.group,
    sharePct: worst.sharePct,
    groupMarginPct: worst.marginPct ?? 0,
    marginWithoutPct: ((restRevenue - (cost - worst.cost)) / restRevenue) * 100,
  };
};
