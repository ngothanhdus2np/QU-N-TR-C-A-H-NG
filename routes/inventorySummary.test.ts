import { describe, expect, it } from 'vitest';
import type { InventoryTransaction, POSOrder, POSProduct } from '../types';
import type { DayGroupRow, MonthSkuRow } from '../src/lib/inventoryMetrics';
import type { OrderMonthRow, SupplierMonthRow } from '../src/lib/overviewScreens';
import {
  EMPTY_STATE,
  SUMMARY_SCHEMA_VERSION,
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
  let state: SummaryState = { ...EMPTY_STATE, schemaVersion: SUMMARY_SCHEMA_VERSION, ...init };
  const day = new Map<string, { rows: DayGroupRow[]; late: boolean }>();
  const monthSku = new Map<string, MonthSkuRow[]>();
  const monthGroup = new Map<string, MonthGroupWrite[]>();
  const supplierMonth = new Map<string, SupplierMonthRow[]>();
  const orderMonth = new Map<string, OrderMonthRow>();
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
    loadSupplierTxns: async () =>
      [
        { id: 't1', date: '2026-09-02T08:00:00', type: 'Import', supplierId: 'S1', supplierName: 'NCC 1', totalAmount: 500_000, items: [{ productId: 'a', quantity: 5, price: 100_000 }] },
      ] as InventoryTransaction[],
    datesWrittenSince: async () => written.splice(0),
    replaceDayGroup: async (d, rows, late) => void day.set(d, { rows, late }),
    replaceMonthSku: async (m, rows) => void monthSku.set(m, rows),
    replaceMonthGroup: async (m, rows) => void monthGroup.set(m, rows),
    replaceSupplierMonth: async (m, rows) => void supplierMonth.set(m, rows),
    replaceOrderMonth: async row => void orderMonth.set(row.month, row),
    dayGroupCosts: async d => (day.has(d) ? new Map(day.get(d)!.rows.map(r => [r.group_path, r.stock_cost])) : null),
  };
  return { store, day, monthSku, monthGroup, supplierMonth, orderMonth, written, getState: () => state };
}

describe('nhịp chốt số tồn kho', () => {
  it('lần đầu xếp hàng 13 tháng, tính lại tháng cũ nhất trước', async () => {
    const m = memoryStore({ schemaVersion: undefined });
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

  it('tính lại 1 tháng ghi luôn bảng nhập theo NCC và hành vi mua', async () => {
    const m = memoryStore({ lastScanAt: '2026-10-19T00:00:00Z', pendingMonths: ['2026-09'] });
    await runInventorySummaryTick(m.store, new Date(2026, 9, 19, 15, 0));
    expect(m.supplierMonth.get('2026-09')![0]).toMatchObject({ supplier_key: 'id:S1', receipts: 1, received_value: 500_000, lot_qty: 5, lot_sold_30d: 2 });
    expect(m.orderMonth.get('2026-09')).toMatchObject({ orders: 1, pairs: 2 });
  });

  it('đã chạy bản cũ (chưa có bảng NCC / khách) → tự xếp hàng tính lại 13 tháng một lần', async () => {
    const m = memoryStore({ lastScanAt: '2026-10-19T00:00:00Z', schemaVersion: undefined, lastSnapshotDay: '2026-10-18' });
    const r = await runInventorySummaryTick(m.store, new Date(2026, 9, 19, 15, 0));
    expect(r.recomputed).toBe('2025-10');
    expect(r.queued).toHaveLength(12);
    expect(m.getState().schemaVersion).toBe(SUMMARY_SCHEMA_VERSION);
    const again = await runInventorySummaryTick(m.store, new Date(2026, 9, 19, 15, 10));
    expect(again.queued).toHaveLength(11);
  });

  it('nút Tính lại xếp hàng không trùng tháng', async () => {
    const m = memoryStore({ pendingMonths: ['2026-05'] });
    expect(await queueMonths(m.store, ['2026-04', '2026-05'])).toEqual(['2026-04', '2026-05']);
  });
});
