/**
 * Số liệu cho Màn Kinh doanh (BUSINESS-SCREEN-01, theo kỳ: BUSINESS-PERIOD-01) — "Bố cục mới".
 *
 * Hàm thuần (không React, không gọi mạng) để test được; màn hình chỉ việc vẽ.
 * Công thức ghi ở docs/business-knowledge/FORMULAS.md mục 13.
 *
 * Nguồn dữ liệu:
 * - Doanh thu theo ngày: nếu đơn của kỳ đã tải đủ thì lấy từ đơn (calcOrderRevenue).
 *   Ngày chỉ có số báo cáo tổng, không có hóa đơn, không tính vào doanh thu của kỳ đó
 *   và được đếm ở `undocumentedDays`. Kỳ so sánh / năm cũ vẫn đọc `revenue_records`
 *   vì lịch sử dài không nằm hết trong đơn đã tải.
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
import {
  addDaysKey,
  comparePeriodsOf,
  daysBetweenInclusive,
  isMonthAlignedPeriod,
  monthsOfPeriod,
  shiftYearsKey,
  type ComparePeriod,
  type Period,
} from './periods';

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
   Kết quả theo kỳ (ngày / tuần / tháng / quý / năm / âm lịch / tự chọn)
   ============================================================ */

export interface PeriodCompare {
  key: ComparePeriod['key'];
  label: string;
  start: string;
  end: string;
  /** Doanh thu kỳ so sánh từ đầu kỳ đến ngày tương ứng ("đến cùng ngày"). */
  sameDays: number;
  /** Doanh thu cả kỳ so sánh. */
  full: number;
  changePct: number | null;
  hasData: boolean;
}

export interface CumulativeSeries {
  label: string;
  /** Doanh thu cộng dồn, phần tử i = ngày thứ i+1 của kỳ. */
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
export type TargetSource = 'saved' | 'last-year' | 'mixed' | null;

export interface BusinessSummary {
  period: Period;
  /** Ngày cuối được tính ("đến cùng ngày"): hôm nay / ngày cuối có dữ liệu / ngày cuối kỳ. '' nếu kỳ ở tương lai. */
  cutoff: string;
  elapsedDays: number;
  totalDays: number;
  /** Hôm nay nằm trong kỳ. */
  isCurrent: boolean;
  latestDataDay: string;
  /** Ngày trong kỳ đã có dòng sổ nhưng không có hóa đơn. Chỉ đếm khi đơn của kỳ đã tải đủ. */
  undocumentedDays: number;

  revenue: number;
  target: MonthlyTarget | null;
  targetSource: TargetSource;
  targetProgressPct: number | null;
  timeProgressPct: number;
  pace: PaceStatus;
  neededPerDay: number | null;
  daysLeft: number;

  compares: PeriodCompare[];
  ytd: { current: number; previous: number; changePct: number | null; hasPrevious: boolean };

  /** Đường cộng dồn: [kỳ đang xem, ...các kỳ so sánh có dữ liệu]. Rỗng với kỳ 1 ngày. */
  cumulative: CumulativeSeries[];
  /** Doanh thu theo giờ (kỳ 1 ngày): kỳ đang xem và cùng thứ tuần trước. */
  hourly: { current: number[]; compare: number[] | null; compareLabel: string } | null;
  projection: { value: number; remainingLastYear: number; compareLabel: string } | null;

  months: MonthBar[];
  barYears: number[];

  profit: {
    available: boolean;
    grossProfit: number;
    salesRevenue: number;
    marginPct: number | null;
    targetMarginPct: number | null;
    dailyProfit: number[];
  };

  /** Chi phí chỉ tính cho kỳ tròn tháng (tháng / quý / năm dương). */
  expensesApplicable: boolean;
  expenses: { lines: ExpenseLine[]; total: number; count: number };
  netProfit: number | null;
  breakEven: { revenueNeeded: number | null; passedDay: number | null; passedDate: string | null };
}

export interface BusinessInput {
  period: Period;
  now: Date;
  revenueRecords: RevenueRecord[];
  /** Đơn bao phủ kỳ đang xem (với kỳ 1 ngày: thêm 7 ngày trước để so theo giờ). */
  orders: POSOrder[];
  /** Đã có đủ đơn của kỳ chưa (false → không tính lãi gộp, tránh số thiếu). */
  ordersCoverPeriod: boolean;
  products: POSProduct[];
  inventoryTransactions?: InventoryTransaction[];
  expenses?: ExpenseRecord[];
  targets?: MonthlyTargets;
}

const PACE_TOLERANCE_PCT = 3;

/** Doanh thu 1 đơn để vẽ theo giờ: đơn bán +, phiếu trả −. */
const orderSignedAmount = (order: POSOrder) => {
  const amount = Math.abs(Number(order.finalAmount) || 0);
  return order.isReturn ? -amount : amount;
};

export const buildBusinessSummary = (input: BusinessInput): BusinessSummary => {
  const { period, now, orders, ordersCoverPeriod, products, inventoryTransactions } = input;
  const todayKey = dateKey(now);
  const recordIndex = buildDailyRevenueIndex(input.revenueRecords);
  const latestDataDay = latestRevenueDayKey(recordIndex, orders);
  const isCurrent = period.start <= todayKey && todayKey <= period.end;
  const totalDays = daysBetweenInclusive(period.start, period.end);

  // ---- Ngày cuối được tính ----
  let cutoff = period.end < todayKey ? period.end : todayKey;
  // Dữ liệu dừng giữa kỳ (vd chưa nhập KiotViet) → chỉ tính đến ngày cuối có dữ liệu, kể cả kỳ đang chạy,
  // để so cùng kỳ không đem 10 ngày có số so với 100 ngày.
  if (latestDataDay && latestDataDay >= period.start && latestDataDay < cutoff) cutoff = latestDataDay;
  if (period.start > todayKey) cutoff = '';
  const elapsedDays = cutoff ? daysBetweenInclusive(period.start, cutoff) : 0;

  // ---- Lãi gộp + doanh thu theo đơn trong kỳ (cùng hàm Báo cáo bán hàng) ----
  const orderRevenue = new Map<string, number>();
  const orderProfit = new Map<string, number>();
  if (cutoff) {
    const rows = getSalesProfitRowsByDate(
      orders,
      products,
      { startDate: period.start, endDate: cutoff },
      { status: 'completed' },
      inventoryTransactions
    );
    rows.forEach((row, i) => {
      const key = addDaysKey(period.start, i);
      orderRevenue.set(key, row.revenue);
      orderProfit.set(key, row.profit);
    });
  }

  /** Doanh thu 1 ngày. Kỳ đang xem, khi đã có đủ đơn: chỉ tính từ đơn.
   *  Ngày không có đơn thì bằng 0 dù revenue_records còn số báo cáo cũ.
   *  Ngoài kỳ đó vẫn dùng revenue_records để so cùng kỳ các năm chưa tải đơn. */
  const revenueOn = (key: string) => {
    const coveredHere = ordersCoverPeriod && !!cutoff && key >= period.start && key <= cutoff;
    if (coveredHere) return orderRevenue.get(key) ?? 0;
    const fromRecord = recordIndex.get(key);
    if (fromRecord !== undefined) return fromRecord;
    return orderRevenue.get(key) ?? 0;
  };
  let undocumentedDays = 0;
  if (ordersCoverPeriod && cutoff) {
    for (let k = period.start; k <= cutoff; k = addDaysKey(k, 1)) {
      const recorded = recordIndex.get(k) ?? 0;
      const fromOrders = orderRevenue.get(k) ?? 0;
      if (recorded !== 0 && fromOrders === 0) undocumentedDays += 1;
    }
  }
  const sumRange = (from: string, to: string) => {
    let total = 0;
    for (let k = from; k <= to; k = addDaysKey(k, 1)) total += revenueOn(k);
    return total;
  };
  const hasDataIn = (from: string, to: string) => {
    for (let k = from; k <= to; k = addDaysKey(k, 1)) if (revenueOn(k) !== 0) return true;
    return false;
  };
  const monthSum = (y: number, m: number) => sumRange(`${y}-${pad2(m)}-01`, `${y}-${pad2(m)}-${pad2(daysInMonth(y, m))}`);
  const monthHas = (y: number, m: number) => hasDataIn(`${y}-${pad2(m)}-01`, `${y}-${pad2(m)}-${pad2(daysInMonth(y, m))}`);

  const revenue = cutoff ? sumRange(period.start, cutoff) : 0;

  // ---- So sánh ----
  const compares: PeriodCompare[] = comparePeriodsOf(period, cutoff || period.start).map(c => {
    const hasData = hasDataIn(c.start, c.end);
    const sameDays = cutoff ? sumRange(c.start, c.cut) : 0;
    return {
      key: c.key,
      label: c.label,
      start: c.start,
      end: c.end,
      sameDays,
      full: sumRange(c.start, c.end),
      hasData,
      changePct: hasData && cutoff ? percentChange(revenue, sameDays) : null,
    };
  });
  const lastYear = compares.find(c => c.key === 'ly') ?? null;

  // ---- Mục tiêu ----
  let target: MonthlyTarget | null = null;
  let targetSource: TargetSource = null;
  const months = monthsOfPeriod(period);
  if (months.length) {
    // Tháng/quý/năm: cộng mục tiêu từng tháng; tháng chưa đặt → cả tháng cùng kỳ năm trước.
    let total = 0;
    let saved = 0;
    let fallback = 0;
    let missing = 0;
    months.forEach(mk => {
      const t = input.targets?.[mk];
      if (t && Number(t.revenue) > 0) {
        total += Number(t.revenue);
        saved += 1;
        return;
      }
      const { year: y, month: m } = parseMonthKey(mk);
      if (monthHas(y - 1, m)) {
        total += monthSum(y - 1, m);
        fallback += 1;
      } else {
        missing += 1;
      }
    });
    if (total > 0 && missing === 0) {
      const single = months.length === 1 ? input.targets?.[months[0]] : undefined;
      target = {
        revenue: total,
        ...(single?.grossMarginPct && Number(single.grossMarginPct) > 0 ? { grossMarginPct: Number(single.grossMarginPct) } : {}),
      };
      targetSource = fallback === 0 ? 'saved' : saved === 0 ? 'last-year' : 'mixed';
    }
  } else if ((period.kind === 'lunarMonth' || period.kind === 'lunarYear') && lastYear?.hasData && lastYear.full > 0) {
    // Tháng/năm âm: mục tiêu tạm = cả kỳ âm năm trước.
    target = { revenue: lastYear.full };
    targetSource = 'last-year';
  }
  const timeProgressPct = totalDays > 0 ? (elapsedDays / totalDays) * 100 : 0;
  const targetProgressPct = target ? (revenue / target.revenue) * 100 : null;
  let pace: PaceStatus = 'no-target';
  if (targetProgressPct !== null) {
    const gap = targetProgressPct - timeProgressPct;
    pace = gap > PACE_TOLERANCE_PCT ? 'ahead' : gap < -PACE_TOLERANCE_PCT ? 'behind' : 'on-track';
  }
  const daysLeft = isCurrent ? totalDays - elapsedDays : 0;
  const neededPerDay =
    target && isCurrent && daysLeft > 0 ? Math.max(0, target.revenue - revenue) / daysLeft : null;

  // ---- Lũy kế năm (dương) đến ngày cuối được tính ----
  let ytdCurrent = 0;
  let ytdPrevious = 0;
  if (cutoff) {
    const y = Number(cutoff.slice(0, 4));
    ytdCurrent = sumRange(`${y}-01-01`, cutoff);
    ytdPrevious = sumRange(`${y - 1}-01-01`, shiftYearsKey(cutoff, -1));
  }

  // ---- Đường cộng dồn / theo giờ ----
  const cumulativeOf = (start: string, days: number) => {
    const points: number[] = [];
    let running = 0;
    for (let i = 0; i < days; i++) {
      running += revenueOn(addDaysKey(start, i));
      points.push(running);
    }
    return points;
  };
  const cumulative: CumulativeSeries[] = [];
  let hourly: BusinessSummary['hourly'] = null;
  if (period.kind === 'day') {
    const byHour = (key: string) => {
      const hours = new Array(24).fill(0) as number[];
      let any = false;
      for (const order of orders) {
        if ((order.status || 'completed') !== 'completed' || !order.date) continue;
        const d = new Date(order.date);
        if (dateKey(d) !== key) continue;
        hours[d.getHours()] += orderSignedAmount(order);
        any = true;
      }
      return any ? hours : null;
    };
    const prev = compares.find(c => c.key === 'prev');
    hourly = cutoff
      ? {
          current: byHour(period.start) ?? new Array(24).fill(0),
          compare: prev ? byHour(prev.start) : null,
          compareLabel: prev?.label ?? '',
        }
      : null;
  } else if (cutoff) {
    cumulative.push({ label: period.label, points: cumulativeOf(period.start, elapsedDays) });
    compares
      .filter(c => c.hasData && c.key !== 'ly2')
      .concat(compares.filter(c => c.hasData && c.key === 'ly2'))
      .forEach(c => cumulative.push({ label: c.label, points: cumulativeOf(c.start, daysBetweenInclusive(c.start, c.end)) }));
  }

  // ---- Dự kiến cả kỳ (kỳ chưa hết, có dữ liệu năm trước) ----
  let projection: BusinessSummary['projection'] = null;
  if (period.kind !== 'day' && period.kind !== 'custom' && cutoff && elapsedDays < totalDays && lastYear?.hasData && lastYear.sameDays > 0) {
    const remainingLastYear = Math.max(0, lastYear.full - lastYear.sameDays);
    projection = {
      value: revenue + remainingLastYear * (revenue / lastYear.sameDays),
      remainingLastYear,
      compareLabel: lastYear.label,
    };
  }

  // ---- 12 tháng × 3 năm (năm dương của ngày đầu kỳ) ----
  const baseYear = Number(period.start.slice(0, 4));
  const barYears = [baseYear - 2, baseYear - 1, baseYear];
  const monthBars: MonthBar[] = [];
  for (let m = 1; m <= 12; m++) {
    const values: Record<number, number | null> = {};
    barYears.forEach(y => {
      values[y] = `${y}-${pad2(m)}-01` > todayKey ? null : monthHas(y, m) ? monthSum(y, m) : null;
    });
    monthBars.push({ month: m, values });
  }

  // ---- Lãi gộp ----
  let grossProfit = 0;
  let salesRevenue = 0;
  const dailyProfit: number[] = [];
  for (let i = 0; i < elapsedDays; i++) {
    const key = addDaysKey(period.start, i);
    const p = orderProfit.get(key) ?? 0;
    grossProfit += p;
    salesRevenue += orderRevenue.get(key) ?? 0;
    dailyProfit.push(p);
  }
  const profitAvailable = ordersCoverPeriod && salesRevenue > 0;
  const marginPct = profitAvailable ? (grossProfit / salesRevenue) * 100 : null;
  const targetMarginPct =
    target?.grossMarginPct !== undefined && Number(target.grossMarginPct) > 0 ? Number(target.grossMarginPct) : null;

  // ---- Chi phí (chỉ kỳ tròn tháng) ----
  const expensesApplicable = isMonthAlignedPeriod(period);
  const byCategory = new Map<string, number>();
  let expenseCount = 0;
  if (expensesApplicable) {
    for (const expense of input.expenses ?? []) {
      if (!expense?.date) continue;
      const key = String(expense.date).slice(0, 10);
      if (key < period.start || key > period.end) continue;
      const amount = Number(expense.amount) || 0;
      if (amount === 0) continue;
      const category = (expense.category || 'Khác').trim() || 'Khác';
      byCategory.set(category, (byCategory.get(category) ?? 0) + amount);
      expenseCount += 1;
    }
  }
  const lines = Array.from(byCategory.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);
  const expenseTotal = lines.reduce((sum, line) => sum + line.amount, 0);
  const netProfit = expensesApplicable && profitAvailable && expenseCount > 0 ? grossProfit - expenseTotal : null;

  let passedDay: number | null = null;
  let passedDate: string | null = null;
  if (expensesApplicable && profitAvailable && expenseTotal > 0) {
    let running = 0;
    for (let i = 0; i < dailyProfit.length; i++) {
      running += dailyProfit[i];
      if (running >= expenseTotal) {
        passedDay = i + 1;
        passedDate = addDaysKey(period.start, i);
        break;
      }
    }
  }
  const revenueNeeded =
    expensesApplicable && profitAvailable && expenseTotal > 0 && marginPct !== null && marginPct > 0
      ? expenseTotal / (marginPct / 100)
      : null;

  return {
    period,
    cutoff,
    elapsedDays,
    totalDays,
    isCurrent,
    latestDataDay,
    undocumentedDays,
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
      changePct: ytdPrevious > 0 ? percentChange(ytdCurrent, ytdPrevious) : null,
      hasPrevious: ytdPrevious > 0,
    },
    cumulative,
    hourly,
    projection,
    months: monthBars,
    barYears,
    profit: { available: profitAvailable, grossProfit, salesRevenue, marginPct, targetMarginPct, dailyProfit },
    expensesApplicable,
    expenses: { lines, total: expenseTotal, count: expenseCount },
    netProfit,
    breakEven: { revenueNeeded, passedDay, passedDate },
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

/** Giá vốn bán ra bình quân 1 ngày trong kỳ đang xem (doanh thu đơn − lãi gộp) / số ngày đã tính. */
export const averageDailyCogs = (summary: BusinessSummary): number | null => {
  if (!summary.profit.available || summary.elapsedDays <= 0) return null;
  const cogs = summary.profit.salesRevenue - summary.profit.grossProfit;
  return cogs > 0 ? cogs / summary.elapsedDays : null;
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
 * Lãi gộp theo nhóm hàng (cấp cuối của categoryPath) cho các đơn bán hoàn thành từ `startKey`
 * đến `endKey`. Chỉ dùng để tìm NGUYÊN NHÂN (nhóm nào kéo biên xuống) — con số lãi gộp
 * chính thức vẫn lấy từ getSalesProfitRowsByDate. Bỏ phiếu trả cho gọn (ghi rõ trong FORMULAS 13).
 */
export const buildGroupMargins = (
  orders: POSOrder[],
  products: POSProduct[],
  startKey: string,
  endKey: string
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
  const acc = new Map<string, { revenue: number; cost: number }>();
  for (const order of orders) {
    if ((order.status || 'completed') !== 'completed' || order.isReturn || !order.date) continue;
    const key = dateKey(new Date(order.date));
    if (key < startKey || key > endKey) continue;
    for (const item of order.items || []) {
      if (item.lineType === 'return') continue;
      const product = byId.get(item.productId) ?? bySku.get(item.sku);
      const qty = Number(item.quantity) || 0;
      const revenue = Number(item.total) || (Number(item.price) || 0) * qty - (Number(item.discount) || 0);
      const unitCost = Number(item.importPrice) || Number(product?.importPrice) || 0;
      // Không tìm thấy mã hàng và hóa đơn cũng không ghi giá nhập → không biết giá vốn: tách riêng,
      // không cộng vào nhóm nào (nếu không sẽ thành "lãi 100%" làm biên lãi chung đẹp giả).
      const group = !product && !Number(item.importPrice) ? UNMATCHED_GROUP : groupOf(product);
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

/** Nhóm giả cho dòng hóa đơn không khớp mã hàng nào (không biết giá vốn). */
export const UNMATCHED_GROUP = 'Không khớp mã hàng';

export interface MarginDrag {
  group: string;
  revenue: number;
  sharePct: number;
  marginPct: number;
  /** Tiền lãi mất so với nếu nhóm này lãi bằng mức chung = doanh thu nhóm × (biên chung − biên nhóm). */
  lostProfit: number;
  /** Biên lãi chung (ước tính) nếu bỏ nhóm này ra. */
  marginWithoutPct: number;
}

export interface MarginAnalysis {
  /** Biên lãi chung ước tính, KHÔNG tính dòng không khớp mã hàng. */
  overallPct: number | null;
  /** Tối đa `limit` nhóm kéo biên xuống nhiều tiền nhất. */
  drags: MarginDrag[];
  unmatched: { revenue: number; sharePct: number };
}

/**
 * Xếp hạng nhóm hàng kéo biên lãi xuống theo SỐ TIỀN LÃI BỊ MẤT (không đặt ngưỡng tỷ trọng):
 * cửa hàng có hàng chục nhóm nhỏ nên ngưỡng "≥ 10% doanh thu" bỏ sót thủ phạm thật.
 * Bỏ "Chưa phân nhóm" và dòng không khớp mã hàng khỏi bảng xếp hạng.
 */
export const analyzeMarginDrags = (groups: GroupMargin[], limit = 3): MarginAnalysis => {
  const totalRevenue = groups.reduce((s, g) => s + g.revenue, 0);
  const unmatchedRevenue = groups.filter(g => g.group === UNMATCHED_GROUP).reduce((s, g) => s + g.revenue, 0);
  const known = groups.filter(g => g.group !== UNMATCHED_GROUP);
  const revenue = known.reduce((s, g) => s + g.revenue, 0);
  const cost = known.reduce((s, g) => s + g.cost, 0);
  const unmatched = { revenue: unmatchedRevenue, sharePct: totalRevenue > 0 ? (unmatchedRevenue / totalRevenue) * 100 : 0 };
  if (revenue <= 0) return { overallPct: null, drags: [], unmatched };
  const overall = ((revenue - cost) / revenue) * 100;
  const drags = known
    .filter(g => g.group !== 'Chưa phân nhóm' && g.revenue > 0 && g.marginPct !== null && g.marginPct < overall)
    .map(g => {
      const restRevenue = revenue - g.revenue;
      return {
        group: g.group,
        revenue: g.revenue,
        sharePct: (g.revenue / revenue) * 100,
        marginPct: g.marginPct as number,
        lostProfit: (g.revenue * (overall - (g.marginPct as number))) / 100,
        marginWithoutPct: restRevenue > 0 ? ((restRevenue - (cost - g.cost)) / restRevenue) * 100 : overall,
      };
    })
    .sort((a, b) => b.lostProfit - a.lostProfit)
    .slice(0, limit);
  return { overallPct: overall, drags, unmatched };
};

export interface UnmatchedLine {
  sku: string;
  name: string;
  quantity: number;
  revenue: number;
}

/** Các dòng hóa đơn trong kỳ không khớp mã hàng nào (và không ghi giá nhập), gộp theo mã. */
export const listUnmatchedLines = (
  orders: POSOrder[],
  products: POSProduct[],
  startKey: string,
  endKey: string
): UnmatchedLine[] => {
  const ids = new Set(products.map(p => p.id));
  const skus = new Set(products.filter(p => p.sku).map(p => p.sku));
  const acc = new Map<string, UnmatchedLine>();
  for (const order of orders) {
    if ((order.status || 'completed') !== 'completed' || order.isReturn || !order.date) continue;
    const key = dateKey(new Date(order.date));
    if (key < startKey || key > endKey) continue;
    for (const item of order.items || []) {
      if (item.lineType === 'return' || ids.has(item.productId) || skus.has(item.sku) || Number(item.importPrice)) continue;
      const k = item.sku || item.productId || item.name || '?';
      const line = acc.get(k) ?? { sku: item.sku || '', name: item.name || '', quantity: 0, revenue: 0 };
      const qty = Number(item.quantity) || 0;
      line.quantity += qty;
      line.revenue += Number(item.total) || (Number(item.price) || 0) * qty - (Number(item.discount) || 0);
      if (!line.name && item.name) line.name = item.name;
      acc.set(k, line);
    }
  }
  return Array.from(acc.values()).sort((a, b) => b.revenue - a.revenue);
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
