import { describe, expect, it } from 'vitest';
import type { InventoryTransaction, POSOrder, POSProduct } from '../types';
import { figuresFromOrders } from '../src/lib/todayMetrics';
import { computeRangeFigures, parseRanges, type SalesFiguresSource } from './salesFigures';

/**
 * Số máy chủ tính cho 6 ô Tổng quan PHẢI bằng đúng số trình duyệt tính (figuresFromOrders) trên cùng đầu vào,
 * để Tổng quan không lệch màn Kinh doanh.
 */

const products = [
  { id: 'a', sku: 'A', name: 'A', importPrice: 50_000 },
  { id: 'b', sku: 'B', name: 'B', importPrice: 80_000 },
] as unknown as POSProduct[];

const sale = (id: string, date: string, productId: string, qty: number, price: number, extra: Partial<POSOrder> = {}) =>
  ({
    id,
    date,
    status: 'completed',
    isReturn: false,
    totalAmount: qty * price,
    finalAmount: qty * price,
    discount: 0,
    items: [{ productId, sku: productId.toUpperCase(), quantity: qty, price, total: qty * price, importPrice: 0 }],
    ...extra,
  }) as unknown as POSOrder;

const orders: POSOrder[] = [
  sale('o1', '2025-10-20T10:00:00+07:00', 'a', 2, 120_000),
  sale('o2', '2025-10-20T15:00:00+07:00', 'b', 1, 200_000),
  sale('o3', '2025-10-21T09:00:00+07:00', 'a', 1, 120_000),
  sale('r1', '2025-10-20T16:00:00+07:00', 'a', 1, 120_000, { isReturn: true }),
  sale('o4', '2024-10-20T11:00:00+07:00', 'a', 3, 110_000),
];
const txns = [] as unknown as InventoryTransaction[];

const source: SalesFiguresSource = {
  loadProducts: async () => products,
  loadTransactions: async () => txns,
  loadOrders: async ({ start, end }) => orders.filter(o => String(o.date).slice(0, 10) >= start && String(o.date).slice(0, 10) <= end),
};

describe('parseRanges', () => {
  it('đọc nhiều kỳ', () => {
    expect(parseRanges('2025-10-01_2025-10-20,2024-10-01_2024-10-20')).toEqual([
      { start: '2025-10-01', end: '2025-10-20' },
      { start: '2024-10-01', end: '2024-10-20' },
    ]);
  });
  it('từ chối sai định dạng, ngược ngày, quá dài, quá nhiều kỳ', () => {
    expect(parseRanges(undefined)).toBeNull();
    expect(parseRanges('')).toBeNull();
    expect(parseRanges('2025-10-01')).toBeNull();
    expect(parseRanges('2025-10-20_2025-10-01')).toBeNull();
    expect(parseRanges('2020-01-01_2026-10-20')).toBeNull();
    expect(parseRanges(Array.from({ length: 7 }, () => '2025-10-01_2025-10-02').join(','))).toBeNull();
    expect(parseRanges('x_y')).toBeNull();
  });
});

describe('computeRangeFigures', () => {
  it('khớp từng số với figuresFromOrders của trình duyệt', async () => {
    const ranges = [
      { start: '2025-10-01', end: '2025-10-31' },
      { start: '2025-10-20', end: '2025-10-20' },
    ];
    const out = await computeRangeFigures(source, ranges);
    ranges.forEach((r, i) => {
      const expected = figuresFromOrders(
        orders.filter(o => String(o.date).slice(0, 10) >= r.start && String(o.date).slice(0, 10) <= r.end),
        products,
        txns,
        r.start,
        r.end
      );
      expect(out[i].figures).toEqual(expected);
    });
    // Số cụ thể để người đọc kiểm: ngày 20/10/2025 = bán 2×120k + 200k, trả 120k
    expect(out[1].figures).toMatchObject({ revenue: 440_000, returns: 120_000, net: 320_000, orders: 2 });
    expect(out[1].figures?.profit).toBe(320_000 - (2 * 50_000 + 80_000 - 50_000));
  });
  it('kỳ không có đơn → figures null', async () => {
    const out = await computeRangeFigures(source, [{ start: '2023-10-01', end: '2023-10-20' }]);
    expect(out[0].figures).toBeNull();
  });
});

describe('đường /api/overview/sales-figures', () => {
  it('trả số đúng, nhớ kết quả, từ chối tham số sai', async () => {
    const express = (await import('express')).default;
    const { createSalesFiguresRouter, clearSalesFiguresCache } = await import('./salesFigures');
    clearSalesFiguresCache();
    let calls = 0;
    const counting: SalesFiguresSource = { ...source, loadOrders: async r => { calls += 1; return source.loadOrders(r); } };
    const app = express();
    app.use(createSalesFiguresRouter({} as never, (_req, _res, next) => next(), counting, null));
    const server = app.listen(0);
    try {
      const port = (server.address() as { port: number }).port;
      const url = `http://127.0.0.1:${port}/api/overview/sales-figures?ranges=2025-10-20_2025-10-20`;
      const a = await (await fetch(url)).json();
      expect(a.ranges[0].figures).toMatchObject({ revenue: 440_000, returns: 120_000, net: 320_000, orders: 2 });
      expect(a.cached).toBe(false);
      const b = await (await fetch(url)).json();
      expect(b.cached).toBe(true);
      expect(calls).toBe(1);
      const bad = await fetch(`http://127.0.0.1:${port}/api/overview/sales-figures?ranges=oops`);
      expect(bad.status).toBe(400);
    } finally {
      server.close();
    }
  });
});
