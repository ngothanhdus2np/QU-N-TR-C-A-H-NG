import { describe, expect, it } from 'vitest';
import type { ExpenseRecord, POSOrder } from '../../types';
import {
  buildExpenseStructure,
  buildIncomeStatement,
  grossSalesOfOrders,
  isSalaryCategory,
  previousPeriodRevenue,
} from '../../src/lib/cashFlowMetrics';
import { customPeriod, monthPeriod } from '../../src/lib/periods';

/**
 * "Tiền vào, tiền ra" (MERGE-ANALYSIS-01 bước 1). Khoá các quy tắc:
 * - bảng 10 dòng khép kín: tiền hàng − giảm trừ = doanh thu thuần; thuần − giá vốn = lãi gộp;
 *   lãi gộp − chi phí = lãi hoạt động (= "Lãi ròng" trên Tổng quan);
 * - cơ cấu chi phí cộng đúng 100%, so với tháng liền trước;
 * - kỳ không tròn tháng thì không bịa chi phí.
 */

const exp = (date: string, category: string, amount: number): ExpenseRecord => ({
  id: `${date}-${category}`,
  date,
  category,
  amount,
  description: '',
});

const order = (date: string, totalAmount: number, extra: Partial<POSOrder> = {}): POSOrder =>
  ({
    id: `o-${date}-${totalAmount}`,
    date: `${date}T10:00:00`,
    totalAmount,
    finalAmount: totalAmount,
    items: [],
    status: 'completed',
    ...extra,
  }) as unknown as POSOrder;

describe('isSalaryCategory', () => {
  it('nhận lương/hoa hồng không phân biệt dấu', () => {
    expect(isSalaryCategory('Lương nhân viên')).toBe(true);
    expect(isSalaryCategory('Hoa hồng')).toBe(true);
    expect(isSalaryCategory('Tiền điện')).toBe(false);
  });
});

describe('buildIncomeStatement', () => {
  it('khép kín và lãi hoạt động = lãi gộp − chi phí', () => {
    const st = buildIncomeStatement({
      grossSales: 120_000_000,
      netRevenue: 100_000_000,
      grossProfit: 40_000_000,
      expensesTotal: 25_000_000,
      salaryTotal: 15_000_000,
      otherIncome: 1_000_000,
    });
    const v = (id: string) => st.rows.find(r => r.id === id)!.value;
    expect(st.rows).toHaveLength(10);
    expect(v('gross') - v('deduct')).toBe(v('net'));
    expect(v('net') - v('cogs')).toBe(v('gp'));
    expect(v('gp') - v('exp')).toBe(v('op'));
    expect(st.operatingProfit).toBe(15_000_000);
    expect(st.netProfit).toBe(16_000_000);
  });
});

describe('buildExpenseStructure', () => {
  const today = '2026-10-20';
  const expenses = [
    exp('2026-10-03', 'Mặt bằng', 10_000_000),
    exp('2026-10-05', 'Lương nhân viên', 20_000_000),
    exp('2026-10-09', 'Điện nước', 2_000_000),
    exp('2026-09-03', 'Mặt bằng', 10_000_000),
    exp('2026-09-05', 'Lương nhân viên', 16_000_000),
  ];

  it('chia tỉ lệ, trung bình ngày, tỉ lệ trên doanh thu và so với tháng trước', () => {
    const s = buildExpenseStructure({
      period: monthPeriod(2026, 10),
      todayKey: today,
      expenses,
      revenue: 160_000_000,
      prevRevenue: 130_000_000,
    })!;
    expect(s.total).toBe(32_000_000);
    expect(s.lines.reduce((a, l) => a + l.sharePct, 0)).toBeCloseTo(100, 6);
    expect(s.lines[0].category).toBe('Lương nhân viên');
    expect(s.salaryTotal).toBe(20_000_000);
    expect(s.perDay).toBeCloseTo(32_000_000 / 31, 4);
    expect(s.ratioPct).toBeCloseTo(20, 6);
    expect(s.prev?.total).toBe(26_000_000);
    expect(s.prev?.totalChangePct).toBeCloseTo((6 / 26) * 100, 6);
    expect(s.prev?.ratioPct).toBeCloseTo(20, 6);
    expect(s.prev?.ratioDeltaPts).toBeCloseTo(0, 6);
    expect(s.lines.find(l => l.category === 'Điện nước')?.changePct).toBeNull();
  });

  it('kỳ không tròn tháng → null (không bịa chi phí)', () => {
    expect(
      buildExpenseStructure({
        period: customPeriod('2026-10-01', '2026-10-10'),
        todayKey: today,
        expenses,
        revenue: 1,
        prevRevenue: null,
      })
    ).toBeNull();
  });

  it('tháng trước không có chi phí → không có phần so sánh', () => {
    const s = buildExpenseStructure({
      period: monthPeriod(2026, 10),
      todayKey: today,
      expenses: expenses.filter(e => e.date.startsWith('2026-10')),
      revenue: 100,
      prevRevenue: null,
    })!;
    expect(s.prev).toBeNull();
  });
});

describe('grossSalesOfOrders', () => {
  it('chỉ cộng đơn bán hoàn thành trong khoảng, bỏ đơn trả và đơn huỷ', () => {
    const orders = [
      order('2026-10-02', 1_000_000),
      order('2026-10-03', 500_000, { isReturn: true } as Partial<POSOrder>),
      order('2026-10-04', 700_000, { status: 'cancelled' } as Partial<POSOrder>),
      order('2026-09-30', 900_000),
      order('2026-10-05', 300_000),
    ];
    expect(grossSalesOfOrders(orders, '2026-10-01', '2026-10-31')).toBe(1_300_000);
  });
});

describe('previousPeriodRevenue', () => {
  it('cộng doanh thu cả tháng trước; không có số → null', () => {
    const idx = new Map<string, number>([
      ['2026-09-01', 5],
      ['2026-09-02', 7],
    ]);
    expect(previousPeriodRevenue(monthPeriod(2026, 10), '2026-10-20', idx)).toBe(12);
    expect(previousPeriodRevenue(monthPeriod(2026, 10), '2026-10-20', new Map())).toBeNull();
  });
});
