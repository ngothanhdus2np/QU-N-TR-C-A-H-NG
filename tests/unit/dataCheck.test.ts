import { describe, expect, it } from 'vitest';
import {
  buildMonthCheck,
  diffAgainstSeal,
  formatDiff,
  formatDong,
  isMonthClosed,
  monthLabel,
  monthRange,
  monthsOfYear,
  parseMoneyInput,
  recordTotalsByMonth,
  summarizeYear,
  vnTodayKey,
  type OrderTotals,
  type RecordTotals,
  type SealRow,
} from '../../src/lib/dataCheck';

// Kiểm tra số liệu (DATA-CHECK-01). Trọng tâm: (1) hai nguồn lệch 1 đồng cũng phải báo, (2) tháng đã niêm phong mà số đổi
// thì phải báo đúng số trước/sau, (3) tháng đang chạy không được coi là "đã kết thúc".

const TODAY = '2026-11-12';
const orders = (net: number, count = 100, returns = 0): OrderTotals => ({ revenue: net + returns, returns, net, orders: count });
const records = (net: number, formulaGap = 0): RecordTotals => ({ net, revenue: net, returns: 0, formulaGap, days: 30 });
const seal = (over: Partial<SealRow> = {}): SealRow => ({
  month: '2026-06',
  ordersNet: 410_000_000,
  ordersCount: 100,
  recordsNet: 410_000_000,
  kiotvietNet: 410_000_000,
  sealedBy: 'Du',
  sealedAt: '2026-11-12T03:00:00.000Z',
  ...over,
});
const check = (o: OrderTotals | null, r: RecordTotals | null, s: SealRow | null = null, summaryNet: number | null = null, month = '2026-06') =>
  buildMonthCheck({ month, todayKey: TODAY, orders: o, records: r, summaryNet, seal: s });

describe('tháng và ngày', () => {
  it('năm hiện tại chỉ tới tháng này; năm cũ đủ 12 tháng; năm sau rỗng', () => {
    expect(monthsOfYear(2026, TODAY)).toHaveLength(11);
    expect(monthsOfYear(2026, TODAY).at(-1)).toBe('2026-11');
    expect(monthsOfYear(2025, TODAY)).toHaveLength(12);
    expect(monthsOfYear(2027, TODAY)).toEqual([]);
  });

  it('ngày đầu/cuối tháng, kể cả tháng 2 năm nhuận', () => {
    expect(monthRange('2026-06')).toEqual({ start: '2026-06-01', end: '2026-06-30' });
    expect(monthRange('2024-02')).toEqual({ start: '2024-02-01', end: '2024-02-29' });
    expect(monthRange('2026-02').end).toBe('2026-02-28');
    expect(monthRange('2025-12').end).toBe('2025-12-31');
  });

  it('tháng đang chạy chưa kết thúc', () => {
    expect(isMonthClosed('2026-10', TODAY)).toBe(true);
    expect(isMonthClosed('2026-11', TODAY)).toBe(false);
    expect(isMonthClosed('2026-12', TODAY)).toBe(false);
  });

  it('hôm nay theo giờ Việt Nam; nhãn tháng', () => {
    expect(vnTodayKey(Date.parse('2026-10-31T18:00:00Z'))).toBe('2026-11-01');
    expect(monthLabel('2026-06')).toBe('Tháng 6/2026');
  });
});

describe('buildMonthCheck — so hai nguồn', () => {
  it('khớp tuyệt đối', () => {
    const c = check(orders(410_000_000), records(410_000_000));
    expect(c).toMatchObject({ sourcesState: 'match', sourcesDiff: 0, sealState: 'none', partial: false });
  });

  it('lệch 1 đồng cũng báo lệch (hóa đơn − bảng theo ngày)', () => {
    const c = check(orders(410_000_001), records(410_000_000));
    expect(c).toMatchObject({ sourcesState: 'mismatch', sourcesDiff: 1 });
    expect(check(orders(400_000_000), records(410_000_000)).sourcesDiff).toBe(-10_000_000);
  });

  it('lệch dưới nửa đồng do số lẻ không coi là lệch', () => {
    expect(check(orders(410_000_000.3), records(410_000_000)).sourcesState).toBe('match');
  });

  it('chỉ có một nguồn / không có nguồn nào', () => {
    expect(check(orders(1), null)).toMatchObject({ sourcesState: 'only-orders', sourcesDiff: null });
    expect(check(null, records(1))).toMatchObject({ sourcesState: 'only-records', sourcesDiff: null });
    expect(check(null, null)).toMatchObject({ sourcesState: 'none', sourcesDiff: null });
  });

  it('tháng đang chạy được đánh dấu partial', () => {
    expect(check(orders(1), records(1), null, null, '2026-11').partial).toBe(true);
  });

  it('bảng tổng mà ô Tổng quan đọc: so với hóa đơn', () => {
    expect(check(orders(100), records(100), null, 100).summaryDiff).toBe(0);
    expect(check(orders(100), records(100), null, 90).summaryDiff).toBe(-10);
    expect(check(orders(100), records(100), null, null).summaryDiff).toBeNull();
    expect(check(null, records(100), null, 90).summaryDiff).toBeNull();
  });
});

describe('niêm phong', () => {
  it('số không đổi → sealed, không có thay đổi nào', () => {
    const c = check(orders(410_000_000), records(410_000_000), seal());
    expect(c.sealState).toBe('sealed');
    expect(c.sealChanges).toEqual([]);
  });

  it('doanh thu từ hóa đơn đổi → changed, ghi đúng trước/sau/chênh', () => {
    const c = check(orders(409_500_000), records(410_000_000), seal());
    expect(c.sealState).toBe('changed');
    expect(c.sealChanges).toEqual([
      { field: 'ordersNet', label: 'Doanh thu thuần tính từ hóa đơn', before: 410_000_000, after: 409_500_000, diff: -500_000 },
    ]);
  });

  it('số hóa đơn đổi dù tiền không đổi vẫn báo (thêm 1 đơn + 1 đơn hủy bù nhau)', () => {
    const changes = diffAgainstSeal(seal(), orders(410_000_000, 101), records(410_000_000));
    expect(changes.map(c => c.field)).toEqual(['ordersCount']);
    expect(changes[0]).toMatchObject({ before: 100, after: 101, diff: 1 });
  });

  it('bảng theo ngày đổi → báo riêng', () => {
    const changes = diffAgainstSeal(seal(), orders(410_000_000), records(411_000_000));
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ field: 'recordsNet', diff: 1_000_000 });
  });

  it('dữ liệu biến mất sau khi niêm phong → báo, sau = null', () => {
    const changes = diffAgainstSeal(seal(), null, records(410_000_000));
    expect(changes.map(c => c.field)).toEqual(['ordersNet', 'ordersCount']);
    expect(changes[0]).toMatchObject({ before: 410_000_000, after: null, diff: -410_000_000 });
  });

  it('lúc niêm phong chưa có bảng theo ngày, sau đó có → báo', () => {
    const changes = diffAgainstSeal(seal({ recordsNet: null }), orders(410_000_000), records(5));
    expect(changes).toEqual([{ field: 'recordsNet', label: 'Doanh thu thuần ở bảng theo ngày', before: null, after: 5, diff: 5 }]);
  });

  it('đổi số KiotViet đã nhập không làm tháng thành "đã thay đổi"', () => {
    expect(check(orders(410_000_000), records(410_000_000), seal({ kiotvietNet: 1 })).sealState).toBe('sealed');
  });
});

describe('summarizeYear', () => {
  it('đếm đúng từng loại', () => {
    const rows = [
      check(orders(1), records(1), seal({ ordersNet: 1, ordersCount: 100, recordsNet: 1 })), // khớp + niêm phong
      check(orders(2), records(1)), // lệch
      check(orders(2), null), // một nguồn
      check(null, null), // không có
      check(orders(5), records(5), seal(), 4), // khớp, niêm phong bị đổi, bảng tổng lệch
    ];
    expect(summarizeYear(rows)).toEqual({ months: 5, match: 2, mismatch: 1, oneSource: 1, none: 1, sealed: 1, changed: 1, summaryMismatch: 1 });
  });
});

describe('recordTotalsByMonth', () => {
  it('cộng theo tháng; phát hiện hai cách cộng trong cùng bảng ra số khác nhau', () => {
    const m = recordTotalsByMonth([
      { date: '2026-06-01', total_gross_revenue: 1_000, discount: 100, returns_value: 50, net_revenue: 850 },
      { date: '2026-06-02', total_gross_revenue: '2000', discount: 0, returns_value: 0, net_revenue: '2000' },
      { date: '2026-07-01', total_gross_revenue: 500, discount: 0, returns_value: 0, net_revenue: 450 }, // lệch 50
      { date: null, net_revenue: 999 },
    ]);
    expect(m.get('2026-06')).toEqual({ net: 2_850, revenue: 2_900, returns: 50, formulaGap: 0, days: 2 });
    expect(m.get('2026-07')).toMatchObject({ net: 450, formulaGap: 50, days: 1 });
    expect(m.size).toBe(2);
  });

  it('ngày dạng có giờ vẫn nhận đúng tháng', () => {
    expect(recordTotalsByMonth([{ date: '2026-06-30T17:00:00+00:00', net_revenue: 1 }]).has('2026-06')).toBe(true);
  });
});

describe('nhập và hiển thị tiền', () => {
  it('đọc số KiotViet người dùng gõ theo nhiều kiểu', () => {
    expect(parseMoneyInput('410.200.000')).toBe(410_200_000);
    expect(parseMoneyInput('410,200,000 đ')).toBe(410_200_000);
    expect(parseMoneyInput(' 410200000 ')).toBe(410_200_000);
    expect(parseMoneyInput('')).toBeNull();
    expect(parseMoneyInput('abc')).toBeNull();
  });

  it('hiển thị đủ từng đồng, chênh lệch có dấu', () => {
    expect(formatDong(410_200_000).replace(/[  ]/g, '.')).toBe('410.200.000');
    expect(formatDiff(0)).toBe('0');
    expect(formatDiff(1_500).replace(/[  ]/g, '.')).toBe('+1.500');
    expect(formatDiff(-1_500).replace(/[  ]/g, '.')).toBe('−1.500');
  });
});
