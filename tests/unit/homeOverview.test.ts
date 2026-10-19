import { describe, expect, it } from 'vitest';
import { buildAreas, buildDecisions, buildRevenueBars, buildUpcoming, sameDayLastYear, type HomeInput } from '../../src/lib/homeOverview';
import type { SupplierDebtSummary } from '../../src/lib/overviewScreens';

/**
 * Trang Tổng quan "Việc cần làm" (KE-HOACH-SOFT-UI đợt B). Khoá:
 * - việc gấp (đỏ) luôn đứng trước, cùng mức thì số tiền lớn trước;
 * - không bịa việc khi thiếu số (vd chưa có mục tiêu → không có việc "chậm mục tiêu");
 * - quy tắc màu từng mảng đúng ngưỡng đã chốt.
 */

const debts = (overdue: boolean): SupplierDebtSummary => ({
  lines: [
    { key: 'S1', supplierId: 'S1', name: 'HƯNG BITIS', debt: 134_400_000, lastPayment: '2026-01-31', since: '2026-01-31', daysSince: 160, overdue },
  ],
  total: 134_400_000,
  count: 1,
  overdueTotal: overdue ? 134_400_000 : 0,
  overdueCount: overdue ? 1 : 0,
  oldestSince: overdue ? '2026-01-31' : null,
});

const base = (over: Partial<HomeInput> = {}): HomeInput => ({
  todayKey: '2026-10-19',
  latestDay: '2026-10-18',
  debts: debts(false),
  inventory: null,
  overBuy: null,
  sales: null,
  expensesThisMonth: 3,
  staff: null,
  customers: null,
  offlinePendingCount: 0,
  ...over,
});

describe('Việc cần quyết định', () => {
  it('nợ lâu chưa trả (đỏ) đứng trước hàng gãy size (vàng) dù tiền nhập nhỏ hơn; số liệu cũ ở cuối', () => {
    const list = buildDecisions(
      base({
        latestDay: '2026-07-10',
        debts: debts(true),
        inventory: {
          reorder: [{ key: 'a', sku: 'A', name: 'A', group: 'G', shelfLabel: '', left: 1, sold14: 3, daysLeft: 5, suggest: 4, unitCost: 100_000 }],
          slowCount: 5182,
          slowCapital: 2_220_000_000,
          slowSharePct: 70,
          fullPct: 40,
          broken: 3041,
          stockCost: 3_164_000_000,
        },
        overBuy: { purchase: 650_000_000, cogs: 547_000_000, label: 'T4–T6' },
      })
    );
    expect(list.map(d => d.id)).toEqual(['debt', 'slow', 'overbuy', 'reorder', 'stale']);
    expect(list[0].title).toBe('Nợ HƯNG BITIS 134,4 tr chưa trả từ 31/01');
    expect(list.find(d => d.id === 'stale')!.chip).toBe('101 ngày');
  });

  it('không có mục tiêu / đủ chi phí / số mới → không bịa việc', () => {
    expect(buildDecisions(base())).toEqual([]);
  });

  it('doanh thu chậm tiến độ: < 90% là đỏ, 90–100% là vàng', () => {
    const slow = buildDecisions(base({ sales: { label: 'tháng 10', revenue: 80, target: 200, elapsedRatio: 0.5 } }));
    expect(slow[0]).toMatchObject({ id: 'sales', tone: 'bad' });
    const near = buildDecisions(base({ sales: { label: 'tháng 10', revenue: 95, target: 200, elapsedRatio: 0.5 } }));
    expect(near[0]).toMatchObject({ id: 'sales', tone: 'warn' });
  });

  it('chưa ghi / ghi ít (< 3 khoản) chi phí chỉ nhắc khi đã qua 5 ngày đầu tháng', () => {
    expect(buildDecisions(base({ todayKey: '2026-10-04', expensesThisMonth: 0 }))).toEqual([]);
    expect(buildDecisions(base({ expensesThisMonth: 0 }))[0]).toMatchObject({ id: 'expense', title: 'Chưa ghi chi phí tháng 10' });
    expect(buildDecisions(base({ expensesThisMonth: 2 }))[0]).toMatchObject({ id: 'expense', title: 'Mới ghi 2 khoản chi phí tháng 10' });
  });

  it('dưới 80% đơn có ghi người bán → nhắc; đủ thì không', () => {
    const c = { label: 'tháng 10', returnPct: 2, phonePct: 0.5, staffPct: 62 };
    expect(buildDecisions(base({ customers: c }))[0]).toMatchObject({ id: 'seller', title: 'Chỉ 62% đơn có ghi người bán' });
    expect(buildDecisions(base({ customers: { ...c, staffPct: 85 } }))).toEqual([]);
  });
});

describe('Từng mảng', () => {
  it('đúng ngưỡng: size 40% = cần xử lý; nợ lâu = cần xử lý; lương 2,6% = ổn; đổi trả 2,1% = ổn', () => {
    const areas = buildAreas(
      base({
        debts: debts(true),
        inventory: { reorder: [], slowCount: 0, slowCapital: 0, slowSharePct: 0, fullPct: 40, broken: 3041, stockCost: 1 },
        sales: { label: 'tháng 6', revenue: 285, target: 280, elapsedRatio: 1 },
        staff: { label: 'tháng 6', payrollPct: 2.6, shortages: 1 },
        customers: { label: 'tháng 6', returnPct: 2.1, phonePct: 0.5 },
      })
    );
    const by = Object.fromEntries(areas.map(a => [a.id, a.status]));
    expect(by).toEqual({ business: 'ok', stock: 'act', purchase: 'act', staff: 'ok', customer: 'ok' });
    expect(areas.map(a => a.status)).toEqual(['ok', 'ok', 'ok', 'act', 'act']);
    const cu = buildAreas(base({ customers: { label: 'tháng 6', returnPct: 7.5, phonePct: 30, avgOrder: 312_000 } })).find(a => a.id === 'customer')!;
    expect(cu).toMatchObject({ status: 'watch', line: 'Đơn TB 312 nghìn · đổi trả 7,5% · tháng 6' });
  });

  it('thiếu số → chưa đủ số (không tô màu)', () => {
    const areas = buildAreas(base());
    expect(areas.filter(a => a.status === 'unknown').map(a => a.id).sort()).toEqual(['business', 'customer', 'staff', 'stock']);
  });
});

describe('30 ngày tới', () => {
  it('cuối tháng chốt tồn, đầu tháng sau tính lương; số liệu cũ → nhập file hôm nay', () => {
    const list = buildUpcoming('2026-10-19', '2026-07-10');
    expect(list.map(x => [x.date, x.title])).toEqual([
      ['2026-10-19', 'Nhập file KiotViet'],
      ['2026-10-31', 'Chốt tồn kho cuối tháng'],
      ['2026-11-01', 'Tính lương tháng 10'],
      ['2026-11-01', 'Ghi đủ chi phí tháng 10'],
    ]);
  });
});

describe('Biểu đồ doanh thu', () => {
  const daily = new Map<string, number>([
    ['2025-07-01', 10],
    ['2025-07-02', 20],
    ['2025-07-03', 30],
    ['2025-08-01', 100],
    ['2026-07-01', 15],
    ['2026-07-02', 25],
    ['2026-06-30', 7],
  ]);

  it('tháng: mỗi ngày 1 cột, sau ngày cuối có số để trống; so cùng khoảng năm trước', () => {
    const r = buildRevenueBars({ period: { kind: 'month', start: '2026-07-01', end: '2026-07-31' }, dailyRevenue: daily, cutoff: '2026-07-02', targetRevenue: 310 });
    expect(r.unit).toBe('day');
    expect(r.bars).toHaveLength(31);
    expect(r.bars.slice(0, 3).map(b => [b.label, b.current, b.lastYear])).toEqual([
      ['1', 15, 10],
      ['2', 25, 20],
      ['3', null, 30],
    ]);
    expect(r.total).toBe(40);
    expect(r.lastYearTotal).toBe(30); // chỉ 1–2/7 năm trước
    expect(Math.round(r.changePct!)).toBe(33);
    expect(r.targetPerBar).toBe(10);
  });

  it('năm: 12 cột tháng; tháng chưa tới để trống; tháng đang chạy so cùng ngày năm trước', () => {
    const r = buildRevenueBars({ period: { kind: 'year', start: '2026-01-01', end: '2026-12-31' }, dailyRevenue: daily, cutoff: '2026-07-02' });
    expect(r.unit).toBe('month');
    expect(r.bars).toHaveLength(12);
    expect(r.bars[6]).toMatchObject({ label: 'T7', current: 40, lastYear: 60 });
    expect(r.bars[7]).toMatchObject({ label: 'T8', current: null, lastYear: 100 });
    expect(r.total).toBe(47);
    expect(r.lastYearTotal).toBe(30); // T1–T6 năm trước = 0, T7 tới 02/07 = 30
    expect(r.targetPerBar).toBeNull();
  });

  it('kỳ 1 ngày → 7 ngày tới ngày đó; năm trước không có số → không vẽ cột so sánh', () => {
    const r = buildRevenueBars({ period: { kind: 'day', start: '2026-06-30', end: '2026-06-30' }, dailyRevenue: new Map([['2026-06-30', 7]]), cutoff: '2026-06-30' });
    expect(r.bars.map(b => b.label)).toEqual(['24', '25', '26', '27', '28', '29', '30']);
    expect(r.bars.every(b => b.lastYear === null)).toBe(true);
    expect(r.lastYearTotal).toBeNull();
    expect(r.changePct).toBeNull();
  });

  it('29/2 so với 28/2 năm trước', () => {
    expect(sameDayLastYear('2028-02-29')).toBe('2027-02-28');
  });
});
