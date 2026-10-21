import { describe, expect, it } from 'vitest';
import type { InventoryTransaction, POSOrder, POSProduct } from '../types';
import { figuresByDay, figuresFromOrders } from '../src/lib/todayMetrics';
import { computeRangeFigures, computeRangeFiguresFromDays, type SalesFiguresSource } from './salesFigures';
import { EMPTY_SALES_DAY_STATE, runSalesDayTick, type DayRow, type SalesDayReader, type SalesDayState, type SalesDayStore } from './salesDaySummary';

/**
 * Bảng tổng theo ngày: cộng các ngày PHẢI bằng số tính thẳng từ đơn (figuresFromOrders), kể cả khi đơn đổi / bị xóa
 * sau lần tính trước, và hôm qua + hôm nay luôn lấy trực tiếp từ đơn.
 */

const products = [
  { id: 'a', sku: 'A', name: 'A', importPrice: 50_000 },
  { id: 'b', sku: 'B', name: 'B', importPrice: 80_000 },
] as unknown as POSProduct[];
const txns = [] as unknown as InventoryTransaction[];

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

const dayOf = (o: POSOrder) => String(o.date).slice(0, 10);

function memory(initial: POSOrder[]) {
  let orders = [...initial];
  let state: SalesDayState = { ...EMPTY_SALES_DAY_STATE };
  const table = new Map<string, DayRow>();
  let created: { day: string }[] = [];
  const store: SalesDayStore & SalesDayReader = {
    getState: async () => state,
    setState: async s => {
      state = JSON.parse(JSON.stringify(s));
    },
    loadProducts: async () => products,
    loadTransactions: async () => txns,
    loadOrders: async (start, end) => orders.filter(o => dayOf(o) >= start && dayOf(o) <= end),
    earliestOrderDay: async () => (orders.length ? orders.map(dayOf).sort()[0] : null),
    orderDaysWrittenSince: async () => created.map(c => c.day),
    writeSpan: async (start, end, rows) => {
      for (const [d] of [...table]) if (d >= start && d <= end) table.delete(d);
      rows.forEach(r => table.set(r.day, r));
    },
    isReady: async () => state.ready,
    sumDays: async (start, end) => {
      const t = { revenue: 0, returns: 0, net: 0, cogs: 0, orders: 0, rows: 0 };
      table.forEach((r, d) => {
        if (d < start || d > end) return;
        t.revenue += r.revenue; t.returns += r.returns; t.net += r.net; t.cogs += r.cogs; t.orders += r.orders; t.rows += 1;
      });
      return t;
    },
  };
  const source: SalesFiguresSource = {
    loadProducts: async () => products,
    loadTransactions: async () => txns,
    loadOrders: async ({ start, end }) => orders.filter(o => dayOf(o) >= start && dayOf(o) <= end),
  };
  return {
    store,
    source,
    table,
    setOrders: (o: POSOrder[], newDays: string[] = []) => {
      orders = o;
      created = newDays.map(day => ({ day }));
    },
    getOrders: () => orders,
  };
}

const baseOrders: POSOrder[] = [
  sale('o1', '2025-03-05T10:00:00', 'a', 2, 120_000),
  sale('o2', '2025-03-05T15:00:00', 'b', 1, 200_000),
  sale('r1', '2025-03-05T16:00:00', 'a', 1, 120_000, { isReturn: true }),
  sale('o3', '2025-07-20T09:00:00', 'a', 3, 110_000),
  sale('o4', '2025-10-19T11:00:00', 'b', 1, 190_000),
  sale('o5', '2025-10-21T12:00:00', 'a', 2, 130_000),
  sale('x1', '2025-10-21T13:00:00', 'a', 1, 130_000, { status: 'cancelled' } as Partial<POSOrder>),
];
const NOW = new Date('2025-10-22T09:00:00');
const TODAY = '2025-10-22';

describe('figuresByDay', () => {
  it('cộng các ngày = figuresFromOrders của cả kỳ', () => {
    const perDay = figuresByDay(baseOrders, products, txns, '2025-01-01', '2025-12-31');
    const sum = { revenue: 0, returns: 0, net: 0, cogs: 0, orders: 0 };
    perDay.forEach(f => {
      sum.revenue += f.revenue; sum.returns += f.returns; sum.net += f.net; sum.cogs += f.cogs ?? 0; sum.orders += f.orders ?? 0;
    });
    const whole = figuresFromOrders(baseOrders, products, txns, '2025-01-01', '2025-12-31');
    expect(sum).toEqual({ revenue: whole.revenue, returns: whole.returns, net: whole.net, cogs: whole.cogs, orders: whole.orders });
    expect(perDay.get('2025-03-05')).toMatchObject({ revenue: 440_000, returns: 120_000, orders: 2 });
    expect(perDay.has('2025-03-06')).toBe(false);
  });
});

describe('runSalesDayTick + đọc', () => {
  const ranges = [
    { start: '2025-01-01', end: TODAY },
    { start: '2025-03-01', end: '2025-03-31' },
    { start: '2025-10-01', end: TODAY },
    { start: '2025-10-21', end: TODAY },
    { start: '2024-01-01', end: '2024-12-31' },
  ];

  it('lần đầu tính lại lịch sử rồi đánh dấu sẵn sàng; số khớp tính thẳng từ đơn', async () => {
    const m = memory(baseOrders);
    expect(await m.store.isReady()).toBe(false);
    const r = await runSalesDayTick(m.store, NOW);
    expect(r.backfilledMonths).toBe(8); // 2025-03 … 2025-10
    expect(await m.store.isReady()).toBe(true);
    const fast = await computeRangeFiguresFromDays(m.source, m.store, ranges, TODAY);
    const slow = await computeRangeFigures(m.source, ranges);
    expect(fast).toEqual(slow);
  });

  it('đơn mới / sửa / hủy sau đó được tính lại ở nhịp sau', async () => {
    const m = memory(baseOrders);
    await runSalesDayTick(m.store, NOW);
    // thêm đơn mới ngày cũ, và hủy đơn o3
    const changed = [...m.getOrders().filter(o => o.id !== 'o3'), sale('n1', '2025-07-20T18:00:00', 'b', 2, 150_000)];
    m.setOrders(changed, ['2025-07-20']);
    await runSalesDayTick(m.store, new Date('2025-10-22T09:10:00'));
    const fast = await computeRangeFiguresFromDays(m.source, m.store, ranges, TODAY);
    const slow = await computeRangeFigures(m.source, ranges);
    expect(fast).toEqual(slow);
    expect(m.table.get('2025-07-20')).toMatchObject({ revenue: 300_000, orders: 1 });
  });

  it('ngày hết đơn thì dòng cũ bị xóa', async () => {
    const m = memory(baseOrders);
    await runSalesDayTick(m.store, NOW);
    expect(m.table.has('2025-07-20')).toBe(true);
    m.setOrders(m.getOrders().filter(o => o.id !== 'o3'), ['2025-07-20']);
    await runSalesDayTick(m.store, new Date('2025-10-22T09:10:00'));
    expect(m.table.has('2025-07-20')).toBe(false);
  });

  it('hôm nay luôn lấy trực tiếp từ đơn, không chờ vòng chạy nền', async () => {
    const m = memory(baseOrders);
    await runSalesDayTick(m.store, NOW);
    m.setOrders([...m.getOrders(), sale('t1', `${TODAY}T08:00:00`, 'a', 1, 100_000)]); // chưa tick
    const [fast] = await computeRangeFiguresFromDays(m.source, m.store, [{ start: '2025-10-01', end: TODAY }], TODAY);
    const [slow] = await computeRangeFigures(m.source, [{ start: '2025-10-01', end: TODAY }]);
    expect(fast).toEqual(slow);
    expect(fast.figures?.revenue).toBe(190_000 + 260_000 + 100_000);
  });

  it('chưa có đơn nào → vẫn sẵn sàng, kỳ trống trả null', async () => {
    const m = memory([]);
    await runSalesDayTick(m.store, NOW);
    expect(await m.store.isReady()).toBe(true);
    const [r] = await computeRangeFiguresFromDays(m.source, m.store, [{ start: '2025-01-01', end: TODAY }], TODAY);
    expect(r.figures).toBeNull();
  });
});
