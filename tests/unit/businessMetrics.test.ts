import { describe, expect, it } from 'vitest';
import type { ExpenseRecord, POSOrder, POSProduct, RevenueRecord, SupplierDebtRecord } from '../../types';
import {
  averageDailyCogs,
  buildBusinessSummary,
  buildDailyRevenueIndex,
  buildMoneyPosition,
  daysInMonth,
  shiftMonthKey,
} from '../../src/lib/businessMetrics';
import { classifyPeriod, comparePeriodsOf, lunarMonthPeriod, monthPeriod, shiftPeriod } from '../../src/lib/periods';

/**
 * Màn Kinh doanh (BUSINESS-SCREEN-01). Khoá các quy tắc mà nếu sai chủ cửa hàng sẽ đọc nhầm:
 * - so cùng kỳ phải cắt "đến cùng ngày", không so nửa tháng với cả tháng;
 * - tháng có dữ liệu dừng giữa chừng → ngày so sánh = ngày cuối có dữ liệu;
 * - lãi gộp không bịa khi chưa có đơn của tháng;
 * - nợ NCC = nhập − trả − chiết khấu (+ điều chỉnh), NCC âm không bù cho NCC khác.
 */

const rev = (date: string, netRevenue: number): RevenueRecord => ({
  id: `r-${date}`,
  date,
  totalGrossRevenue: netRevenue,
  discount: 0,
  revenueOther: 0,
  returnsValue: 0,
  netRevenue,
  totalCogs: 0,
  grossProfit: 0,
});

/** Doanh thu đều mỗi ngày cho cả tháng. */
const monthOf = (year: number, month: number, perDay: number, uptoDay?: number) => {
  const out: RevenueRecord[] = [];
  const last = uptoDay ?? daysInMonth(year, month);
  for (let d = 1; d <= last; d++) {
    out.push(rev(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`, perDay));
  }
  return out;
};

const product: POSProduct = {
  id: 'p1',
  sku: 'PS1',
  name: 'Sandal',
  categoryId: 'c1',
  categoryPath: 'Giày dép >> Sandal nữ',
  importPrice: 60_000,
  salePrice: 100_000,
  stock: 5,
  minStock: 0,
  unit: 'Đôi',
  status: 'Active',
};

const sale = (y: number, m: number, d: number, qty: number): POSOrder => ({
  id: `o-${y}-${m}-${d}`,
  orderCode: `HD-${y}${m}${d}`,
  date: new Date(y, m - 1, d, 10).toISOString(),
  items: [{ productId: 'p1', sku: 'PS1', name: 'Sandal', quantity: qty, price: 100_000, discount: 0, total: 100_000 * qty }],
  totalAmount: 100_000 * qty,
  discount: 0,
  finalAmount: 100_000 * qty,
  paymentMethod: 'Cash',
  staffId: 's1',
  pointsEarned: 0,
  status: 'completed',
});

const NOW = new Date(2026, 9, 18, 21, 0); // 18/10/2026

describe('tháng & ngày', () => {
  it('đổi tháng qua năm', () => {
    expect(shiftMonthKey('2026-01', -1)).toBe('2025-12');
    expect(shiftMonthKey('2026-12', 1)).toBe('2027-01');
  });

  it('gộp nhiều dòng doanh thu cùng ngày', () => {
    const index = buildDailyRevenueIndex([rev('2026-10-01', 100), rev('2026-10-01T00:00:00', 50)]);
    expect(index.get('2026-10-01')).toBe(150);
  });
});

describe('doanh thu, mục tiêu, so cùng kỳ', () => {
  const records = [
    ...monthOf(2024, 10, 1_000_000),
    ...monthOf(2025, 10, 2_000_000),
    ...monthOf(2026, 10, 3_000_000, 18),
  ];

  const summary = buildBusinessSummary({
    period: monthPeriod(2026, 10),
    now: NOW,
    revenueRecords: records,
    orders: [],
    ordersCoverPeriod: false,
    products: [],
    targets: { '2026-10': { revenue: 100_000_000, grossMarginPct: 40 } },
  });

  it('tháng hiện tại: tính đến hôm nay', () => {
    expect(summary.elapsedDays).toBe(18);
    expect(summary.revenue).toBe(54_000_000);
  });

  it('so cùng kỳ cắt đúng 1–18 của năm trước, không lấy cả tháng', () => {
    expect(summary.compares[0].label).toBe('Cùng kỳ 2025');
    expect(summary.compares[0].sameDays).toBe(36_000_000);
    expect(summary.compares[0].full).toBe(62_000_000);
    expect(summary.compares[0].changePct).toBeCloseTo(50, 5);
    expect(summary.compares[1].changePct).toBeCloseTo(200, 5);
  });

  it('mục tiêu: tiến độ, cần mỗi ngày còn lại, trạng thái', () => {
    expect(summary.targetProgressPct).toBeCloseTo(54, 5);
    expect(summary.timeProgressPct).toBeCloseTo((18 / 31) * 100, 5);
    expect(summary.daysLeft).toBe(13);
    expect(summary.neededPerDay).toBeCloseTo(46_000_000 / 13, 3);
    // 54% doanh thu nhưng đã qua 58,1% thời gian → chậm hơn hơn 3 điểm
    expect(summary.pace).toBe('behind');
    expect(summary.profit.targetMarginPct).toBe(40);
  });

  it('dự kiến cả tháng theo nhịp năm trước', () => {
    // còn lại năm trước = 62 − 36 = 26 tr; nhịp = 54/36 = 1,5 → 54 + 39 = 93 tr
    expect(summary.projection?.value).toBeCloseTo(93_000_000, 0);
  });

  it('không có dữ liệu năm trước → không bịa % so sánh', () => {
    const s = buildBusinessSummary({
      period: monthPeriod(2026, 10),
      now: NOW,
      revenueRecords: monthOf(2026, 10, 1, 18),
      orders: [],
      ordersCoverPeriod: false,
      products: [],
    });
    expect(s.compares[0].hasData).toBe(false);
    expect(s.compares[0].changePct).toBeNull();
    expect(s.projection).toBeNull();
    expect(s.pace).toBe('no-target');
  });

  it('cột 12 tháng: tháng tương lai và tháng không có dữ liệu là null', () => {
    const oct = summary.months[9];
    expect(oct.values[2026]).toBe(54_000_000);
    expect(summary.months[10].values[2026]).toBeNull();
    expect(summary.months[0].values[2024]).toBeNull();
  });
});

describe('mục tiêu mặc định = cùng kỳ năm ngoái', () => {
  it('chưa đặt mục tiêu → lấy cả tháng năm trước, đánh dấu last-year', () => {
    const s = buildBusinessSummary({
      period: monthPeriod(2026, 10),
      now: NOW,
      revenueRecords: [...monthOf(2025, 10, 2_000_000), ...monthOf(2026, 10, 3_000_000, 18)],
      orders: [],
      ordersCoverPeriod: false,
      products: [],
    });
    expect(s.targetSource).toBe('last-year');
    expect(s.target?.revenue).toBe(62_000_000);
    expect(s.target?.grossMarginPct).toBeUndefined();
    expect(s.targetProgressPct).toBeCloseTo((54 / 62) * 100, 5);
    expect(s.pace).toBe('ahead');
  });

  it('đã đặt mục tiêu riêng → dùng mục tiêu đã đặt', () => {
    const s = buildBusinessSummary({
      period: monthPeriod(2026, 10),
      now: NOW,
      revenueRecords: [...monthOf(2025, 10, 2_000_000), ...monthOf(2026, 10, 3_000_000, 18)],
      orders: [],
      ordersCoverPeriod: false,
      products: [],
      targets: { '2026-10': { revenue: 80_000_000 } },
    });
    expect(s.targetSource).toBe('saved');
    expect(s.target?.revenue).toBe(80_000_000);
  });
});

describe('tháng có dữ liệu dừng giữa chừng', () => {
  it('ngày so sánh = ngày cuối có dữ liệu (vd dữ liệu đến 10/07)', () => {
    const s = buildBusinessSummary({
      period: monthPeriod(2026, 7),
      now: NOW,
      revenueRecords: [...monthOf(2025, 7, 2_000_000), ...monthOf(2026, 7, 3_000_000, 10)],
      orders: [],
      ordersCoverPeriod: false,
      products: [],
    });
    expect(s.latestDataDay).toBe('2026-07-10');
    expect(s.elapsedDays).toBe(10);
    expect(s.compares[0].sameDays).toBe(20_000_000);
    expect(s.isCurrent).toBe(false);
    expect(s.neededPerDay).toBeNull();
  });
});

describe('kỳ đã có đủ đơn', () => {
  it('doanh thu lấy từ đơn, bỏ qua số báo cáo tổng của ngày không có hóa đơn', () => {
    const s = buildBusinessSummary({
      period: monthPeriod(2026, 10),
      now: NOW,
      revenueRecords: [rev('2026-10-01', 9_000_000), rev('2026-10-02', 4_000_000)],
      orders: [sale(2026, 10, 1, 10)],
      ordersCoverPeriod: true,
      products: [product],
    });
    expect(s.revenue).toBe(1_000_000);
    expect(s.undocumentedDays).toBe(1);
  });
});

describe('lãi gộp, chi phí, hòa vốn', () => {
  const orders = [sale(2026, 10, 1, 10), sale(2026, 10, 2, 10), sale(2026, 10, 3, 10)];
  const expenses: ExpenseRecord[] = [
    { id: 'e1', date: '2026-10-05', category: 'Thuê mặt bằng', amount: 500_000, description: '' },
    { id: 'e2', date: '2026-10-06', category: 'Điện', amount: 100_000, description: '' },
    { id: 'e3', date: '2026-09-30', category: 'Điện', amount: 999_999, description: 'tháng trước' },
  ];

  it('lãi gộp đi qua hàm báo cáo; chi phí theo tháng; ngày qua hòa vốn', () => {
    const s = buildBusinessSummary({
      period: monthPeriod(2026, 10),
      now: NOW,
      revenueRecords: [],
      orders,
      ordersCoverPeriod: true,
      products: [product],
      expenses,
    });
    // mỗi ngày 10 đôi × (100k − 60k) = 400k lãi gộp
    expect(s.revenue).toBe(3_000_000);
    expect(s.profit.grossProfit).toBe(1_200_000);
    expect(s.profit.marginPct).toBeCloseTo(40, 5);
    expect(s.expenses.total).toBe(600_000);
    expect(s.expenses.lines[0]).toEqual({ category: 'Thuê mặt bằng', amount: 500_000 });
    expect(s.netProfit).toBe(600_000);
    expect(s.breakEven.passedDay).toBe(2);
    expect(s.breakEven.revenueNeeded).toBeCloseTo(1_500_000, 3);
    // dữ liệu chỉ có đến 03/10 → chia 3 ngày, không chia 18
    expect(averageDailyCogs(s)).toBeCloseTo(1_800_000 / 3, 3);
  });

  it('chưa có đủ đơn của tháng → không tính lãi gộp', () => {
    const s = buildBusinessSummary({
      period: monthPeriod(2026, 10),
      now: NOW,
      revenueRecords: [],
      orders,
      ordersCoverPeriod: false,
      products: [product],
      expenses,
    });
    expect(s.profit.available).toBe(false);
    expect(s.profit.marginPct).toBeNull();
    expect(s.netProfit).toBeNull();
    expect(s.breakEven.passedDay).toBeNull();
  });
});

describe('tiền đang nằm ở đâu', () => {
  it('nợ NCC cộng theo từng NCC, NCC trả dư không bù cho NCC khác', () => {
    const debts: SupplierDebtRecord[] = [
      { id: 'd1', supplierId: 'A', supplierName: 'A', date: '2026-01-01', type: 'purchase', amount: 1_000_000, description: '' },
      { id: 'd2', supplierId: 'A', supplierName: 'A', date: '2026-01-02', type: 'payment', amount: 300_000, description: '' },
      { id: 'd3', supplierId: 'A', supplierName: 'A', date: '2026-01-03', type: 'discount', amount: 100_000, description: '' },
      { id: 'd4', supplierId: 'B', supplierName: 'B', date: '2026-01-01', type: 'purchase', amount: 200_000, description: '' },
      { id: 'd5', supplierId: 'B', supplierName: 'B', date: '2026-01-05', type: 'payment', amount: 500_000, description: '' },
      { id: 'd6', supplierId: 'C', supplierName: 'C', date: '2026-01-05', type: 'adjustment', amount: 50_000, description: '' },
    ];
    const money = buildMoneyPosition([product], debts, 100_000);
    expect(money.supplierDebt).toBe(650_000);
    expect(money.suppliersOwed).toBe(2);
    expect(money.stockValue).toBe(300_000);
    expect(money.stockDays).toBe(3);
  });
});

describe('vì sao biên lãi thấp', () => {
  it('tìm nhóm chiếm nhiều doanh thu mà lãi thấp, tính biên khi bỏ nhóm đó', async () => {
    const { buildGroupMargins, findMarginDrag } = await import('../../src/lib/businessMetrics');
    const sandal: POSProduct = { ...product, id: 'p1', sku: 'S1', importPrice: 50_000, categoryPath: 'Giày dép >> Sandal nữ' };
    const dep: POSProduct = { ...product, id: 'p2', sku: 'D1', importPrice: 85_000, categoryPath: 'Giày dép >> Dép lê' };
    const mk = (id: string, sku: string, qty: number): POSOrder => ({
      ...sale(2026, 10, 3, qty),
      id: `o-${sku}`,
      items: [{ productId: id, sku, name: sku, quantity: qty, price: 100_000, discount: 0, total: 100_000 * qty }],
    });
    const groups = buildGroupMargins([mk('p1', 'S1', 8), mk('p2', 'D1', 2)], [sandal, dep], '2026-10-01', '2026-10-18');
    expect(groups.map(g => g.group)).toEqual(['Sandal nữ', 'Dép lê']);
    expect(groups[1].marginPct).toBeCloseTo(15, 5);
    expect(groups[1].sharePct).toBeCloseTo(20, 5);
    const drag = findMarginDrag(groups);
    expect(drag?.group).toBe('Dép lê');
    expect(drag?.marginWithoutPct).toBeCloseTo(50, 5);
  });

  it('không có nhóm nào kéo biên xuống rõ rệt → không nhận xét', async () => {
    const { findMarginDrag } = await import('../../src/lib/businessMetrics');
    expect(
      findMarginDrag([
        { group: 'A', revenue: 100, cost: 60, marginPct: 40, sharePct: 50 },
        { group: 'B', revenue: 100, cost: 62, marginPct: 38, sharePct: 50 },
      ])
    ).toBeNull();
  });
});

describe('kỳ xem: đoán loại kỳ, lùi/tiến, so sánh', () => {
  const today = '2026-10-18';
  it('đoán loại kỳ từ từ ngày – đến ngày (kể cả kỳ đang chạy)', () => {
    expect(classifyPeriod('2026-10-18', '2026-10-18', today).label).toBe('Hôm nay · 18/10/2026');
    expect(classifyPeriod('2026-10-12', '2026-10-18', today)).toMatchObject({ kind: 'week', end: '2026-10-18' });
    expect(classifyPeriod('2026-10-01', '2026-10-18', today)).toMatchObject({ kind: 'month', end: '2026-10-31' });
    expect(classifyPeriod('2026-07-01', '2026-09-30', today).kind).toBe('quarter');
    expect(classifyPeriod('2026-01-01', '2026-10-18', today)).toMatchObject({ kind: 'year', end: '2026-12-31' });
    expect(classifyPeriod('2026-02-17', '2026-10-18', today)).toMatchObject({ kind: 'lunarYear', label: 'Năm Bính Ngọ (âm lịch)' });
    expect(classifyPeriod('2026-10-05', '2026-10-18', today).kind).toBe('custom');
  });

  it('nút ‹ ›: lùi/tiến đúng loại kỳ, không tiến quá hôm nay', () => {
    expect(shiftPeriod(monthPeriod(2026, 1), -1, today)?.label).toBe('Tháng 12/2025');
    expect(shiftPeriod(monthPeriod(2026, 10), 1, today)).toBeNull();
    const lm = lunarMonthPeriod('2026-09-25');
    const prev = shiftPeriod(lm, -1, today)!;
    expect(prev.kind).toBe('lunarMonth');
    expect(prev.lunar?.month).toBe(7);
  });

  it('ngày/tuần so với kỳ trước và cùng thứ năm ngoái (lùi 364 ngày)', () => {
    const c = comparePeriodsOf(classifyPeriod('2026-10-18', '2026-10-18', today), '2026-10-18');
    expect(c.map(x => x.start)).toEqual(['2026-10-11', '2025-10-19']);
  });
});

describe('mục tiêu theo quý/năm và tháng âm', () => {
  it('quý = cộng mục tiêu 3 tháng (tháng chưa đặt lấy cùng kỳ năm trước)', () => {
    const records = [...monthOf(2025, 7, 1_000_000), ...monthOf(2025, 8, 1_000_000), ...monthOf(2025, 9, 1_000_000)];
    const s = buildBusinessSummary({
      period: classifyPeriod('2026-07-01', '2026-09-30', '2026-10-18'),
      now: NOW,
      revenueRecords: records,
      orders: [],
      ordersCoverPeriod: false,
      products: [],
      targets: { '2026-07': { revenue: 50_000_000 } },
    });
    expect(s.target?.revenue).toBe(50_000_000 + 31_000_000 + 30_000_000);
    expect(s.targetSource).toBe('mixed');
    expect(s.expensesApplicable).toBe(true);
  });

  it('tháng âm: so với cùng tháng âm năm trước, mục tiêu tạm = cả tháng âm năm trước; không tính chi phí', () => {
    const lm = lunarMonthPeriod('2026-09-25'); // tháng 8 âm 2026
    const ly = comparePeriodsOf(lm, lm.end)[0];
    const records = [];
    for (let k = ly.start; k <= ly.end; k = new Date(new Date(k).getTime() + 86400000).toISOString().slice(0, 10)) {
      records.push(rev(k, 1_000_000));
    }
    const s = buildBusinessSummary({
      period: lm,
      now: NOW,
      revenueRecords: records,
      orders: [],
      ordersCoverPeriod: false,
      products: [],
    });
    expect(s.compares[0].hasData).toBe(true);
    expect(s.targetSource).toBe('last-year');
    expect(s.target?.revenue).toBe(records.length * 1_000_000);
    expect(s.expensesApplicable).toBe(false);
    expect(s.netProfit).toBeNull();
  });

  it('kỳ 1 ngày: doanh thu theo giờ, so với cùng thứ tuần trước; không có thanh mục tiêu', () => {
    const o1 = { ...sale(2026, 10, 18, 2), date: new Date(2026, 9, 18, 9, 30).toISOString() };
    const o2 = { ...sale(2026, 10, 11, 1), id: 'o-prev', date: new Date(2026, 9, 11, 15, 0).toISOString() };
    const s = buildBusinessSummary({
      period: classifyPeriod('2026-10-18', '2026-10-18', '2026-10-18'),
      now: NOW,
      revenueRecords: [],
      orders: [o1, o2],
      ordersCoverPeriod: true,
      products: [product],
    });
    expect(s.hourly?.current[9]).toBe(200_000);
    expect(s.hourly?.compare?.[15]).toBe(100_000);
    expect(s.target).toBeNull();
    expect(s.revenue).toBe(200_000);
  });
});

describe('kỳ đang chạy nhưng dữ liệu dừng sớm', () => {
  it('chỉ tính đến ngày cuối có dữ liệu để so cùng kỳ không lệch', () => {
    const s = buildBusinessSummary({
      period: monthPeriod(2026, 10),
      now: NOW,
      revenueRecords: [...monthOf(2025, 10, 2_000_000), ...monthOf(2026, 10, 3_000_000, 10)],
      orders: [],
      ordersCoverPeriod: false,
      products: [],
    });
    expect(s.isCurrent).toBe(true);
    expect(s.cutoff).toBe('2026-10-10');
    expect(s.compares[0].sameDays).toBe(20_000_000);
    expect(s.daysLeft).toBe(21);
  });
});

describe('nhóm hàng kéo biên lãi xuống (không ngưỡng 10%)', () => {
  it('xếp theo tiền lãi mất; tách dòng không khớp mã hàng', async () => {
    const { analyzeMarginDrags, buildGroupMargins, listUnmatchedLines, UNMATCHED_GROUP } = await import('../../src/lib/businessMetrics');
    const a: POSProduct = { ...product, id: 'a', sku: 'A', importPrice: 50_000, categoryPath: 'G >> Sandal' };
    const b: POSProduct = { ...product, id: 'b', sku: 'B', importPrice: 82_000, categoryPath: 'G >> Giày Asia nam' };
    const c: POSProduct = { ...product, id: 'c', sku: 'C', importPrice: 70_000, categoryPath: 'G >> Dép tổ ong' };
    const line = (id: string, sku: string, qty: number) => ({ productId: id, sku, name: sku, quantity: qty, price: 100_000, discount: 0, total: 100_000 * qty });
    const order: POSOrder = { ...sale(2026, 10, 3, 1), items: [line('a', 'A', 85), line('b', 'B', 7), line('c', 'C', 8), line('x', 'XOA', 20)] };
    const groups = buildGroupMargins([order], [a, b, c], '2026-10-01', '2026-10-18');
    expect(groups.find(g => g.group === UNMATCHED_GROUP)?.revenue).toBe(2_000_000);
    const r = analyzeMarginDrags(groups);
    // Giày Asia nam chỉ 7% doanh thu (dưới ngưỡng 10% cũ) nhưng mất nhiều lãi nhất
    expect(r.drags[0].group).toBe('Giày Asia nam');
    expect(r.drags[0].sharePct).toBeCloseTo(7, 5);
    expect(r.drags.map(d => d.group)).toEqual(['Giày Asia nam', 'Dép tổ ong']);
    expect(r.unmatched.sharePct).toBeCloseTo((20 / 120) * 100, 5);
    expect(r.overallPct).toBeCloseTo(((10_000_000 - (85 * 50_000 + 7 * 82_000 + 8 * 70_000)) / 10_000_000) * 100, 5);
    expect(listUnmatchedLines([order], [a, b, c], '2026-10-01', '2026-10-18')).toEqual([{ sku: 'XOA', name: 'XOA', quantity: 20, revenue: 2_000_000 }]);
  });
});
