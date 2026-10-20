import type { ExpenseRecord, POSOrder } from '../../types';
import { dateKey, percentChange } from './overviewMetrics';
import { addDaysKey, daysBetweenInclusive, isMonthAlignedPeriod, shiftPeriod, type Period } from './periods';
import { getOrderStatus } from './reportCalculations';

/**
 * "Tiền vào, tiền ra" trong tab Kinh doanh (MERGE-ANALYSIS-01, bước 1).
 *
 * Không có công thức mới cho lãi: Doanh thu thuần, Giá vốn, Lãi gộp và Lãi ròng lấy từ
 * buildBusinessSummary (đúng số trên các ô của Tổng quan). File này chỉ:
 *  - gom chi phí theo khoản + so với kỳ liền trước;
 *  - xếp 10 dòng "kết quả kinh doanh" sao cho cộng trừ khép kín.
 */

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd');

/** Cùng bộ từ khoá với trang Phân tích cũ để không tính lương hai lần. */
const SALARY_KEYWORDS = ['luong', 'hoa hong', 'thu nhap nhan su', 'nhan su', 'thuong doanh so'];
export const isSalaryCategory = (category: string) => {
  const n = normalize(category || '');
  return SALARY_KEYWORDS.some(kw => n.includes(kw));
};

/* ============================================================
   Cơ cấu chi phí
   ============================================================ */

export interface ExpenseShareLine {
  category: string;
  amount: number;
  /** % trên tổng chi phí của kỳ. */
  sharePct: number;
  /** Cùng khoản ở kỳ liền trước; null khi không có kỳ trước. */
  prevAmount: number | null;
  /** % thay đổi so với kỳ liền trước; null khi kỳ trước không có khoản này. */
  changePct: number | null;
}

export interface ExpenseStructure {
  total: number;
  count: number;
  /** Chi phí trung bình 1 ngày = tổng / số ngày của kỳ (cả tháng, vì chi phí ghi theo tháng). */
  perDay: number | null;
  /** Chi phí / doanh thu (%). null khi chưa có doanh thu. */
  ratioPct: number | null;
  salaryTotal: number;
  lines: ExpenseShareLine[];
  prev: null | {
    label: string;
    total: number;
    count: number;
    perDay: number | null;
    ratioPct: number | null;
    totalChangePct: number | null;
    perDayChangePct: number | null;
    /** Điểm % thay đổi của tỉ lệ chi phí/doanh thu (kỳ này − kỳ trước). */
    ratioDeltaPts: number | null;
  };
}

const sumByCategory = (expenses: ExpenseRecord[], start: string, end: string) => {
  const byCat = new Map<string, number>();
  let count = 0;
  for (const e of expenses) {
    if (!e?.date) continue;
    const key = String(e.date).slice(0, 10);
    if (key < start || key > end) continue;
    const amount = Number(e.amount) || 0;
    if (amount === 0) continue;
    const cat = (e.category || 'Khác').trim() || 'Khác';
    byCat.set(cat, (byCat.get(cat) ?? 0) + amount);
    count += 1;
  }
  const total = Array.from(byCat.values()).reduce((s, v) => s + v, 0);
  return { byCat, count, total };
};

const safeRatio = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);

export interface ExpenseStructureInput {
  period: Period;
  todayKey: string;
  expenses: ExpenseRecord[];
  /** Doanh thu kỳ đang xem (cùng số với ô Doanh thu). */
  revenue: number;
  /** Doanh thu cả kỳ liền trước (cộng từ revenue_records); null nếu không có. */
  prevRevenue: number | null;
}

/** Chi phí chỉ ghi theo tháng → kỳ không tròn tháng/quý/năm trả về null (giống ô Lãi ròng). */
export const buildExpenseStructure = (input: ExpenseStructureInput): ExpenseStructure | null => {
  const { period, todayKey, expenses, revenue, prevRevenue } = input;
  if (!isMonthAlignedPeriod(period)) return null;

  const cur = sumByCategory(expenses, period.start, period.end);
  const days = daysBetweenInclusive(period.start, period.end);
  const perDay = cur.total > 0 && days > 0 ? cur.total / days : null;

  const prevPeriod = shiftPeriod(period, -1, todayKey);
  const prevSum = prevPeriod ? sumByCategory(expenses, prevPeriod.start, prevPeriod.end) : null;
  const hasPrev = !!prevPeriod && !!prevSum && prevSum.total > 0;

  const lines: ExpenseShareLine[] = Array.from(cur.byCat.entries())
    .map(([category, amount]) => {
      const prevAmount = hasPrev ? prevSum!.byCat.get(category) ?? 0 : null;
      return {
        category,
        amount,
        sharePct: cur.total > 0 ? (amount / cur.total) * 100 : 0,
        prevAmount,
        changePct: prevAmount && prevAmount > 0 ? percentChange(amount, prevAmount) : null,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  let salaryTotal = 0;
  cur.byCat.forEach((amount, cat) => {
    if (isSalaryCategory(cat)) salaryTotal += amount;
  });

  const ratioPct = safeRatio(cur.total, revenue);
  let prev: ExpenseStructure['prev'] = null;
  if (hasPrev && prevPeriod && prevSum) {
    const prevDays = daysBetweenInclusive(prevPeriod.start, prevPeriod.end);
    const prevPerDay = prevDays > 0 ? prevSum.total / prevDays : null;
    const prevRatio = prevRevenue !== null ? safeRatio(prevSum.total, prevRevenue) : null;
    prev = {
      label: prevPeriod.label,
      total: prevSum.total,
      count: prevSum.count,
      perDay: prevPerDay,
      ratioPct: prevRatio,
      totalChangePct: percentChange(cur.total, prevSum.total),
      perDayChangePct: perDay !== null && prevPerDay ? percentChange(perDay, prevPerDay) : null,
      ratioDeltaPts: ratioPct !== null && prevRatio !== null ? ratioPct - prevRatio : null,
    };
  }

  return { total: cur.total, count: cur.count, perDay, ratioPct, salaryTotal, lines, prev };
};

/* ============================================================
   Kết quả kinh doanh 10 dòng
   ============================================================ */

/** Tiền hàng (trước giảm giá) của các đơn bán đã hoàn thành trong [start, end]; đơn trả không tính. */
export const grossSalesOfOrders = (orders: POSOrder[], start: string, end: string): number => {
  let total = 0;
  for (const order of orders) {
    if (order.isReturn || getOrderStatus(order) !== 'completed') continue;
    const key = dateKey(new Date(order.date));
    if (key < start || key > end) continue;
    total += Math.abs(Number(order.totalAmount) || 0);
  }
  return total;
};

export type StatementRowKind = 'plus' | 'minus' | 'subtotal' | 'total' | 'sub';

export interface StatementRow {
  id: string;
  label: string;
  /** Số tiền (đồng). Dòng trừ vẫn lưu số dương, hiển thị dấu "−" ở giao diện. */
  value: number;
  kind: StatementRowKind;
  /** Gợi ý nhỏ dưới dòng. */
  note?: string;
}

export interface IncomeStatementInput {
  grossSales: number;
  netRevenue: number;
  grossProfit: number;
  expensesTotal: number;
  salaryTotal: number;
  /** Thu nhập khác nhập tay (revenue_records.revenueOther); 0 nếu không có. */
  otherIncome: number;
}

export interface IncomeStatement {
  rows: StatementRow[];
  /** Lãi hoạt động = Lãi gộp − Chi phí = số "Lãi ròng" trên Tổng quan. */
  operatingProfit: number;
  /** Lãi thuần = Lãi hoạt động + Thu/chi khác. */
  netProfit: number;
}

export const buildIncomeStatement = (input: IncomeStatementInput): IncomeStatement => {
  const { grossSales, netRevenue, grossProfit, expensesTotal, salaryTotal, otherIncome } = input;
  // Giảm trừ lấy phần còn lại để cộng trừ luôn khép kín với doanh thu thuần đã hiện trên ô.
  const deductions = grossSales - netRevenue;
  const cogs = netRevenue - grossProfit;
  const operatingProfit = grossProfit - expensesTotal;
  const netProfit = operatingProfit + otherIncome;

  const rows: StatementRow[] = [
    { id: 'gross', label: 'Tiền hàng bán ra', value: grossSales, kind: 'plus' },
    { id: 'deduct', label: 'Giảm trừ (giảm giá, trả hàng)', value: deductions, kind: 'minus' },
    { id: 'net', label: 'Doanh thu thuần', value: netRevenue, kind: 'subtotal' },
    { id: 'cogs', label: 'Giá vốn hàng bán', value: cogs, kind: 'minus' },
    { id: 'gp', label: 'Lãi gộp', value: grossProfit, kind: 'subtotal' },
    { id: 'exp', label: 'Chi phí (gồm lương)', value: expensesTotal, kind: 'minus' },
    {
      id: 'salary',
      label: 'Trong đó: lương, hoa hồng',
      value: salaryTotal,
      kind: 'sub',
      note: 'Các khoản ghi trong sổ chi phí',
    },
    { id: 'op', label: 'Lãi hoạt động', value: operatingProfit, kind: 'subtotal', note: 'Bằng "Lãi ròng" trên Tổng quan' },
    { id: 'other', label: 'Thu nhập khác', value: otherIncome, kind: 'plus' },
    { id: 'net-final', label: 'Lãi thuần', value: netProfit, kind: 'total' },
  ];
  return { rows, operatingProfit, netProfit };
};

/** Doanh thu cả kỳ liền trước cộng từ revenue_records (null nếu không có kỳ trước hoặc không có số). */
export const previousPeriodRevenue = (
  period: Period,
  todayKey: string,
  index: Map<string, number>
): number | null => {
  const prev = shiftPeriod(period, -1, todayKey);
  if (!prev) return null;
  let total = 0;
  let any = false;
  for (let k = prev.start; k <= prev.end; k = addDaysKey(k, 1)) {
    const v = index.get(k);
    if (v !== undefined) {
      total += v;
      if (v !== 0) any = true;
    }
  }
  return any ? total : null;
};
