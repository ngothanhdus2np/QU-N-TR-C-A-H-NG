import { describe, expect, it } from 'vitest';
import type { POSOrder, POSProduct, RevenueRecord } from '../../types';
import {
  buildCompareRanges,
  deltaPct,
  figuresFromOrders,
  figuresFromRecords,
  revenueByHour,
  revenueByWeekday,
  returnsOfOrders,
  topSellingModels,
} from '../../src/lib/todayMetrics';
import { buildBusinessSummary } from '../../src/lib/businessMetrics';
import { dayPeriod, monthPeriod, yearPeriod } from '../../src/lib/periods';

/**
 * Các ô số Tổng quan chính (OVERVIEW-TODAY-01):
 * - Lợi nhuận tạm tính = Doanh thu − Trả hàng − Giá vốn và PHẢI bằng Lãi gộp của màn Kinh doanh;
 * - kỳ so sánh: hôm qua, cùng ngày 1 và 2 năm trước; kỳ năm không có "kỳ liền trước";
 * - kỳ cũ chưa có giá vốn thì không bịa lợi nhuận.
 */

const product = (id: string, importPrice: number, extra: Partial<POSProduct> = {}): POSProduct =>
  ({ id, sku: id.toUpperCase(), name: `Dép ${id}`, categoryId: 'c', importPrice, salePrice: importPrice * 2, stock: 10, minStock: 1, unit: 'đôi', ...extra }) as POSProduct;

const order = (id: string, date: string, qty: number, price: number, extra: Partial<POSOrder> = {}): POSOrder =>
  ({
    id,
    orderCode: id,
    date,
    items: [{ productId: 'p1', sku: 'P1', name: 'Dép p1', quantity: qty, price, discount: 0, total: qty * price, importPrice: 60000 }],
    totalAmount: qty * price,
    discount: 0,
    finalAmount: qty * price,
    paymentMethod: 'Cash',
    staffId: 's',
    status: 'completed',
    pointsEarned: 0,
    ...extra,
  }) as POSOrder;

const products = [product('p1', 60000)];
const TODAY = '2026-10-20';
const orders: POSOrder[] = [
  order('a', `${TODAY}T09:00:00`, 2, 100000), // 200k, vốn 120k
  order('b', `${TODAY}T15:30:00`, 1, 100000, { discount: 10000, finalAmount: 90000 }), // 90k, vốn 60k
  order('r', `${TODAY}T16:00:00`, 1, 100000, { isReturn: true }), // trả 100k, vốn hoàn 60k
  order('y', '2026-10-19T10:00:00', 3, 100000), // hôm qua
];

describe('figuresFromOrders', () => {
  it('Lợi nhuận = Doanh thu − Trả hàng − Giá vốn', () => {
    const f = figuresFromOrders(orders, products, undefined, TODAY, TODAY);
    expect(f.revenue).toBe(290_000);
    expect(f.returns).toBe(100_000);
    expect(f.net).toBe(190_000); // doanh thu thuần = doanh thu − trả hàng
    expect(f.cogs).toBe(120_000); // 180k bán − 60k hoàn
    expect(f.profit).toBe(f.net - 120_000);
    expect(f.orders).toBe(2);
  });

  it('Lợi nhuận bằng Lãi gộp của màn Kinh doanh', () => {
    const summary = buildBusinessSummary({
      period: dayPeriod(TODAY, TODAY),
      now: new Date(`${TODAY}T20:00:00`),
      revenueRecords: [],
      orders,
      ordersCoverPeriod: true,
      products,
    });
    const f = figuresFromOrders(orders, products, undefined, TODAY, TODAY);
    expect(summary.profit.available).toBe(true);
    expect(f.profit).toBe(summary.profit.grossProfit);
  });

  it('khoảng rỗng → toàn 0', () => {
    expect(figuresFromOrders(orders, products, undefined, '2026-10-21', '2026-10-20').revenue).toBe(0);
  });
});

describe('returnsOfOrders', () => {
  it('chỉ cộng phiếu trả đã hoàn thành trong khoảng', () => {
    const extra = [...orders, order('r2', `${TODAY}T10:00:00`, 1, 50000, { isReturn: true, status: 'cancelled' as POSOrder['status'] })];
    expect(returnsOfOrders(extra, TODAY, TODAY)).toBe(100_000);
  });
});

describe('figuresFromRecords', () => {
  const rec = (date: string, gross: number, discount: number, returns: number, cogs: number, gp: number): RevenueRecord => ({
    id: date,
    date,
    totalGrossRevenue: gross,
    discount,
    revenueOther: 0,
    returnsValue: returns,
    netRevenue: gross - discount - returns,
    totalCogs: cogs,
    grossProfit: gp,
  });
  it('doanh thu trước trả hàng, lợi nhuận = DT − trả − vốn', () => {
    const f = figuresFromRecords([rec('2025-10-20', 1_000_000, 100_000, 50_000, 500_000, 350_000)], '2025-10-20', '2025-10-20')!;
    expect(f.revenue).toBe(900_000);
    expect(f.returns).toBe(50_000);
    expect(f.net).toBe(850_000);
    expect(f.cogs).toBe(500_000);
    expect(f.profit).toBe(350_000);
  });
  it('chưa có giá vốn → không bịa lợi nhuận; không có dòng → null', () => {
    const f = figuresFromRecords([rec('2025-10-20', 1_000_000, 0, 0, 0, 0)], '2025-10-20', '2025-10-20')!;
    expect(f.cogs).toBeNull();
    expect(f.profit).toBeNull();
    expect(figuresFromRecords([], '2025-10-20', '2025-10-20')).toBeNull();
  });
});

describe('buildCompareRanges', () => {
  it('ngày: hôm qua + cùng ngày 3 năm trước', () => {
    const r = buildCompareRanges(dayPeriod(TODAY, TODAY), TODAY, TODAY);
    expect(r.map(x => [x.key, x.start, x.end])).toEqual([
      ['prev', '2026-10-19', '2026-10-19'],
      ['ly', '2025-10-20', '2025-10-20'],
      ['ly2', '2024-10-20', '2024-10-20'],
      ['ly3', '2023-10-20', '2023-10-20'],
    ]);
    expect(r[0].label).toBe('Hôm qua');
    expect(r[1].label).toBe('Cùng kỳ 2025');
  });
  it('tháng đang chạy: tháng trước và cùng kỳ cắt đến cùng ngày', () => {
    const r = buildCompareRanges(monthPeriod(2026, 10), TODAY, TODAY);
    expect(r[0]).toMatchObject({ key: 'prev', label: 'Tháng trước', start: '2026-09-01', end: '2026-09-20' });
    expect(r[1]).toMatchObject({ key: 'ly', start: '2025-10-01', end: '2025-10-20' });
  });
  it('năm: không có kỳ liền trước', () => {
    const r = buildCompareRanges(yearPeriod(2026), TODAY, TODAY);
    expect(r.map(x => x.key)).toEqual(['ly', 'ly2', 'ly3']);
  });
  it('chưa có ngày cuối → không so', () => {
    expect(buildCompareRanges(dayPeriod(TODAY, TODAY), '', TODAY)).toEqual([]);
  });
});

describe('deltaPct', () => {
  it('null khi kỳ so sánh không có số', () => {
    expect(deltaPct(110, 100)).toBeCloseTo(10);
    expect(deltaPct(110, null)).toBeNull();
    expect(deltaPct(110, 0)).toBeNull();
  });
});

describe('topSellingModels', () => {
  it('gộp biến thể về mã cha, trừ hàng trả, xếp theo doanh thu hoặc số lượng', () => {
    const prods = [
      product('par', 0, { isParent: true, name: 'GIAY DA' } as Partial<POSProduct>),
      product('c1', 50000, { parentId: 'par' } as Partial<POSProduct>),
      product('c2', 50000, { parentId: 'par' } as Partial<POSProduct>),
      product('z', 20000, { name: 'DAY LUNG' }),
    ];
    const mk = (id: string, pid: string, qty: number, price: number, extra: Partial<POSOrder> = {}) =>
      order(id, `${TODAY}T10:00:00`, qty, price, { items: [{ productId: pid, sku: pid.toUpperCase(), name: pid, quantity: qty, price, discount: 0, total: qty * price }], ...extra });
    const os = [mk('1', 'c1', 2, 100000), mk('2', 'c2', 1, 100000), mk('3', 'z', 5, 30000), mk('4', 'c1', 1, 100000, { isReturn: true })];
    const byRev = topSellingModels(os, prods, TODAY, TODAY, 'revenue');
    expect(byRev[0]).toMatchObject({ name: 'GIAY DA', revenue: 200_000, quantity: 2 });
    expect(byRev[1]).toMatchObject({ name: 'DAY LUNG', revenue: 150_000 });
    const byQty = topSellingModels(os, prods, TODAY, TODAY, 'quantity');
    expect(byQty[0].name).toBe('DAY LUNG');
  });
});

describe('revenueByHour / revenueByWeekday', () => {
  it('theo giờ: đơn bán +, phiếu trả −', () => {
    const h = revenueByHour(orders, TODAY, TODAY);
    expect(h[9]).toBe(200_000);
    expect(h[15]).toBe(90_000);
    expect(h[16]).toBe(-100_000);
  });
  it('theo thứ: ô 0 = Thứ 2', () => {
    // 2026-10-19 là Thứ 2, 2026-10-20 là Thứ 3
    const d = new Map([
      ['2026-10-19', 5],
      ['2026-10-20', 7],
    ]);
    expect(revenueByWeekday(d, '2026-10-19', '2026-10-20')).toEqual([5, 7, 0, 0, 0, 0, 0]);
  });
});
