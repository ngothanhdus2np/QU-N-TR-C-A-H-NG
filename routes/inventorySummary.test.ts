import { describe, expect, it } from 'vitest';
import type { InventoryTransaction, POSOrder, POSProduct } from '../types';
import type { DayGroupRow, MonthSkuRow } from '../src/lib/inventoryMetrics';
import {
  EMPTY_STATE,
  lastMonths,
  queueMonths,
  runInventorySummaryTick,
  type MonthGroupWrite,
  type SummaryState,
  type SummaryStore,
} from './inventorySummary';

/**
 * Chốt số tồn kho (kế hoạch KE-HOACH-TON-KHO-DOT-1). Khoá:
 * - chỉ chốt sau 23:50, mỗi ngày một lần; máy tắt qua đêm → chụp bù hôm qua, đánh dấu `late`;
 * - ghi đè theo khóa (chạy lại không nhân đôi);
 * - đơn / phiếu mới ghi vào → tháng của chúng được tính lại;
 * - lần đầu xếp hàng 13 tháng.
 */

const product = { id: 'a', sku: 'A', name: 'A', categoryPath: 'SANDAL NỮ', importPrice: 50_000, salePrice: 100_000, stock: 5, status: 'Active' } as POSProduct;

function memoryStore(init: Partial<SummaryState> = {}) {
  let state: SummaryState = { ...EMPTY_STATE, ...init };
  const day = new Map<string, { rows: DayGroupRow[]; late: boolean }>();
  const monthSku = new Map<string, MonthSkuRow[]>();
  const monthGroup = new Map<string, MonthGroupWrite[]>();
  const written: string[] = [];
  const orders: POSOrder[] = [
    { id: 'o1', date: '2026-09-10T10:00:00', status: 'completed', items: [{ productId: 'a', sku: 'A', quantity: 2, total: 200_000 }] } as unknown as POSOrder,
  ];
  const store: SummaryStore = {
    getState: async () => state,
    setState: async s => {
      state = JSON.parse(JSON.stringify(s));
    },
    loadProducts: async () => [product],
    loadOrders: async (from, to) => orders.filter(o => o.date.slice(0, 10) >= from && o.date.slice(0, 10) <= to),
    loadImports: async () => [] as InventoryTransaction[],
    datesWrittenSince: async () => written.splice(0),
    replaceDayGroup: async (d, rows, late) => void day.set(d, { rows, late }),
    replaceMonthSku: async (m, rows) => void monthSku.set(m, rows),
    replaceMonthGroup: async (m, rows) => void monthGroup.set(m, rows),
    dayGroupCosts: async d => (day.has(d) ? new Map(day.get(d)!.rows.map(r => [r.group_path, r.stock_cost])) : null),
  };
  return { store, day, monthSku, monthGroup, written, getState: () => state };
}

describe('nhịp chốt số tồn kho', () => {
  it('lần đầu xếp hàng 13 tháng, tính lại tháng cũ nhất trước', async () => {
    const m = memoryStore();
    const r = await runInventorySummaryTick(m.store, new Date(2026, 9, 19, 14, 0));
    expect(r.recomputed).toBe('2025-10');
    expect(r.queued).toHaveLength(12);
    expect(r.snapshot).toBeUndefined(); // chưa tới 23:50
    expect(lastMonths('2026-01-15', 3)).toEqual(['2025-11', '2025-12', '2026-01']);
  });

  it('sau 23:50 chốt một lần trong ngày; chạy lại không chốt thêm', async () => {
    const m = memoryStore({ lastScanAt: '2026-10-19T00:00:00Z', lastSnapshotDay: '2026-10-18' });
    const first = await runInventorySummaryTick(m.store, new Date(2026, 9, 19, 23, 52));
    expect(first.snapshot).toEqual({ day: '2026-10-19', late: false });
    expect(m.day.get('2026-10-19')!.rows[0]).toMatchObject({ group_path: 'SANDAL NỮ', stock_cost: 250_000 });
    const again = await runInventorySummaryTick(m.store, new Date(2026, 9, 19, 23, 59));
    expect(again.snapshot).toBeUndefined();
  });

  it('máy tắt qua đêm → chụp bù hôm qua, đánh dấu chốt muộn; ngày cuối tháng chụp thêm theo mã', async () => {
    const m = memoryStore({ lastScanAt: '2026-10-30T00:00:00Z', lastSnapshotDay: '2026-10-29' });
    const r = await runInventorySummaryTick(m.store, new Date(2026, 10, 1, 8, 0));
    expect(r.snapshot).toEqual({ day: '2026-10-31', late: true });
    expect(m.day.get('2026-10-31')!.late).toBe(true);
    expect(m.monthSku.get('2026-10')!.map(x => x.sku)).toEqual(['A']);
  });

  it('chưa từng chốt thì không chụp bù (đợi 23:50)', async () => {
    const m = memoryStore({ lastScanAt: '2026-10-19T00:00:00Z' });
    const r = await runInventorySummaryTick(m.store, new Date(2026, 9, 20, 9, 0));
    expect(r.snapshot).toBeUndefined();
  });

  it('đơn / phiếu mới ghi vào → tháng của chúng được tính lại (kèm tiền tồn đầu/cuối tháng nếu có)', async () => {
    const m = memoryStore({ lastScanAt: '2026-10-19T00:00:00Z' });
    m.written.push('2026-09-10T10:00:00');
    const r = await runInventorySummaryTick(m.store, new Date(2026, 9, 19, 15, 0));
    expect(r.recomputed).toBe('2026-09');
    const rows = m.monthGroup.get('2026-09')!;
    expect(rows[0]).toMatchObject({ group_path: 'SANDAL NỮ', sold_qty: 2, revenue: 200_000, stock_open_cost: null, source: 'app' });
  });

  it('nút Tính lại xếp hàng không trùng tháng', async () => {
    const m = memoryStore({ pendingMonths: ['2026-05'] });
    expect(await queueMonths(m.store, ['2026-04', '2026-05'])).toEqual(['2026-04', '2026-05']);
  });
});
