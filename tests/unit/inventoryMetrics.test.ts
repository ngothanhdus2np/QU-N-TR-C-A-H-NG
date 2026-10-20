import { describe, expect, it } from 'vitest';
import type { InventoryTransaction, POSOrder, POSProduct } from '../../types';
import {
  buildDayGroupRows,
  buildInventorySnapshot,
  buildMonthGroupRows,
  buildMonthSkuRows,
  monthsTouched,
  normalizeGroupPath,
  resolveShelf,
  type ShelfAssignments,
} from '../../src/lib/inventoryMetrics';

/**
 * Màn Tồn kho (BUSINESS-SCREEN-01 màn 2). Khoá các quy tắc mà nếu sai chủ cửa hàng sẽ quyết định nhầm:
 * - cửa sổ 14/30/45 ngày tính lùi từ ngày mốc (ngày cuối có số liệu), không phải hôm nay;
 * - hàng mới về không bị coi là "chậm";
 * - gán nhóm cha thì nhóm con theo, gán riêng nhóm con thì ưu tiên;
 * - "lô nhập bán hết" không hiện % khi quá ít phiếu nhập; số bán không vượt số nhập.
 */

let seq = 0;
const prod = (over: Partial<POSProduct> & { id: string }): POSProduct => ({
  sku: over.id.toUpperCase(),
  name: `Hàng ${over.id}`,
  categoryId: 'c',
  categoryPath: 'DÉP NỮ>>DÉP MỦ NỮ',
  importPrice: 50_000,
  salePrice: 100_000,
  stock: 5,
  minStock: 0,
  unit: 'Đôi',
  status: 'Active',
  createdAt: '2026-01-01T00:00:00Z',
  ...over,
} as POSProduct);

const order = (day: string, lines: [string, number][], isReturn = false): POSOrder => ({
  id: `o${++seq}`,
  orderCode: `HD${seq}`,
  date: `${day}T10:00:00`,
  items: lines.map(([productId, quantity]) => ({
    productId,
    sku: productId.toUpperCase(),
    name: productId,
    quantity,
    price: 100_000,
    discount: 0,
    total: 100_000 * quantity,
  })),
  totalAmount: 0,
  discount: 0,
  finalAmount: 0,
  paymentMethod: 'Cash',
  staffId: 's',
  pointsEarned: 0,
  status: 'completed',
  isReturn,
} as POSOrder);

const receipt = (day: string, lines: [string, number][]): InventoryTransaction => ({
  id: `t${++seq}`,
  date: `${day}T09:00:00`,
  type: 'Import',
  items: lines.map(([productId, quantity]) => ({ productId, quantity, price: 50_000 })),
} as InventoryTransaction);

describe('nhóm hàng & gán kệ', () => {
  const assign: ShelfAssignments = {
    shelfCount: 32,
    groups: { 'DÉP NỮ': { shelf: 1 }, 'DÉP NỮ>>DÉP KIỂU NỮ>>DÉP BẢN KIỂU NỮ': { shelf: 4, face: 'back' } },
  };

  it('chuẩn hóa đường dẫn nhóm', () => {
    expect(normalizeGroupPath(' DÉP NỮ >> DÉP MỦ NỮ ')).toBe('DÉP NỮ>>DÉP MỦ NỮ');
    expect(normalizeGroupPath('A > B')).toBe('A>>B');
    expect(normalizeGroupPath('')).toBe('Chưa phân nhóm');
  });

  it('nhóm con theo nhóm cha, gán riêng thì ưu tiên', () => {
    expect(resolveShelf('DÉP NỮ>>DÉP MỦ NỮ', assign)).toMatchObject({ shelf: 1, inherited: true, from: 'DÉP NỮ' });
    expect(resolveShelf('DÉP NỮ>>DÉP KIỂU NỮ>>DÉP BẢN KIỂU NỮ', assign)).toMatchObject({ shelf: 4, face: 'back', inherited: false });
    expect(resolveShelf('SANDAL NỮ', assign)).toBeNull();
  });
});

describe('ảnh chụp tồn kho', () => {
  const anchor = '2026-07-10';

  it('tiền trong hàng, size, mã thiếu giá vốn', () => {
    const snap = buildInventorySnapshot({
      products: [
        prod({ id: 'a', stock: 5 }),
        prod({ id: 'b', stock: 3 }),
        prod({ id: 'c', stock: 1, importPrice: 0 }),
        prod({ id: 'd', stock: 0 }),
      ],
      orders: [],
      anchorDay: anchor,
    });
    expect(snap.displayedModels).toBe(3);
    expect(snap.stockCost).toBe((5 + 3) * 50_000);
    expect(snap.stockSale).toBe((5 + 3 + 1) * 100_000);
    expect(snap.size).toMatchObject({ full: 1, partial: 1, broken: 1, out: 1 });
    expect(snap.missingCostModels).toBe(1);
  });

  it('gộp biến thể size về mã cha trước khi áp quy tắc size', () => {
    const snap = buildInventorySnapshot({
      products: [
        prod({ id: 'p', isParent: true, stock: 0 }),
        prod({ id: 'p-38', parentId: 'p', stock: 1 }),
        prod({ id: 'p-39', parentId: 'p', stock: 1 }),
        prod({ id: 'p-40', parentId: 'p', stock: 2 }),
      ],
      orders: [],
      anchorDay: anchor,
    });
    expect(snap.displayedModels).toBe(1);
    expect(snap.size.full).toBe(1); // 4 đôi = đủ size, không phải 3 mã gãy
  });

  it('cần nhập lại: gãy size + bán ≥ 2 đôi trong 14 ngày tính tới ngày mốc', () => {
    const snap = buildInventorySnapshot({
      products: [prod({ id: 'a', stock: 1 }), prod({ id: 'b', stock: 2 }), prod({ id: 'c', stock: 1 })],
      orders: [
        order('2026-07-08', [['a', 2]]), // trong 14 ngày
        order('2026-06-20', [['b', 5]]), // ngoài 14 ngày
        order('2026-07-09', [['c', 1]]), // chỉ 1 đôi
        order('2026-07-15', [['b', 9]]), // SAU ngày mốc — bỏ qua
      ],
      anchorDay: anchor,
    });
    expect(snap.reorder.map(r => r.sku)).toEqual(['A']);
    expect(snap.reorder[0]).toMatchObject({ left: 1, sold14: 2, suggest: 4, daysLeft: 7 });
  });

  it('hàng chậm: 45 ngày không bán, hàng mới về không tính', () => {
    const snap = buildInventorySnapshot({
      products: [
        prod({ id: 'old', stock: 5 }),
        prod({ id: 'sold', stock: 5 }),
        prod({ id: 'new', stock: 5, createdAt: '2026-07-01T00:00:00Z' }),
        prod({ id: 'restock', stock: 5 }),
      ],
      orders: [order('2026-03-01', [['old', 1]]), order('2026-07-01', [['sold', 1]])],
      inventoryTransactions: [receipt('2026-07-05', [['restock', 5]])],
      anchorDay: anchor,
    });
    expect(snap.slow.top.map(r => r.sku)).toEqual(['OLD']);
    expect(snap.slow.capital).toBe(5 * 50_000);
    expect(snap.slow.top[0].idleDays).toBe(131);
  });

  it('bán hết trong = tiền tồn ÷ giá vốn bán ra mỗi ngày (30 ngày); trả hàng trừ ra', () => {
    const snap = buildInventorySnapshot({
      products: [prod({ id: 'a', stock: 30 })],
      orders: [order('2026-07-01', [['a', 40]]), order('2026-07-02', [['a', 10]], true)],
      anchorDay: anchor,
    });
    // giá vốn 30 ngày = 30 đôi × 50k → 50k/ngày; tồn 30 đôi × 50k = 1,5tr → 30 ngày
    expect(snap.cogs30).toBe(30 * 50_000);
    expect(snap.daysToSell).toBeCloseTo(30, 5);
  });

  it('lô nhập bán hết: chỉ lô đủ 30 ngày, bán không vượt số nhập, ít phiếu → null', () => {
    const products = [prod({ id: 'a', stock: 0 }), prod({ id: 'b', stock: 0 })];
    const fewReceipts = buildInventorySnapshot({
      products,
      orders: [order('2026-05-05', [['a', 3]])],
      inventoryTransactions: [receipt('2026-05-01', [['a', 5]])],
      anchorDay: anchor,
    });
    expect(fewReceipts.sellThrough).toBeNull();

    const receipts = ['2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05'].map(d => receipt(d, [['a', 5]]));
    receipts.push(receipt('2026-07-01', [['b', 5]])); // chưa đủ 30 ngày → không tính
    const snap = buildInventorySnapshot({
      products,
      orders: [order('2026-05-10', [['a', 100]])],
      inventoryTransactions: receipts,
      anchorDay: anchor,
    });
    expect(snap.sellThrough).toMatchObject({ receivedQty: 25, soldQty: 25, pct: 100, receipts: 5 });
  });

  it('chưa gán kệ nào → sơ đồ theo nhóm; có gán → theo kệ + ô "Chưa gán"', () => {
    const products = [
      prod({ id: 'a', categoryPath: 'DÉP NỮ>>DÉP MỦ NỮ', stock: 1 }),
      prod({ id: 'b', categoryPath: 'SANDAL NỮ', stock: 5 }),
    ];
    const byGroup = buildInventorySnapshot({ products, orders: [], anchorDay: anchor });
    expect(byGroup.shelfMode).toBe('group');
    expect(byGroup.shelves.map(s => s.label).sort()).toEqual(['DÉP MỦ NỮ', 'SANDAL NỮ']);

    const byShelf = buildInventorySnapshot({
      products,
      orders: [],
      anchorDay: anchor,
      assignments: { shelfCount: 32, groups: { 'DÉP NỮ': { shelf: 12 } } },
    });
    expect(byShelf.shelfMode).toBe('shelf');
    expect(byShelf.shelves.map(s => s.label)).toEqual(['Kệ 12', 'Chưa gán']);
    expect(byShelf.shelves[0]).toMatchObject({ displayed: 1, broken: 1, status: 'broken' });
    expect(byShelf.unassignedGroups).toEqual(['SANDAL NỮ']);
  });

  it('theo nhóm: lãi/năm ước tính theo 30 ngày', () => {
    const snap = buildInventorySnapshot({
      products: [prod({ id: 'a', stock: 10 })], // tồn 500k
      orders: [order('2026-07-01', [['a', 2]])], // doanh thu 200k, giá vốn 100k → lãi 100k/30 ngày
      anchorDay: anchor,
    });
    expect(snap.groups[0].gmroi).toBeCloseTo((100_000 * 12) / 500_000, 5);
  });
});

describe('số chốt cho bảng tổng hợp', () => {
  it('chụp theo nhóm và theo mã', () => {
    const products = [prod({ id: 'a', stock: 5 }), prod({ id: 'b', stock: 0 }), prod({ id: 'c', stock: 2, categoryPath: 'SANDAL NỮ' })];
    const rows = buildDayGroupRows(products, '2026-10-19');
    const dep = rows.find(r => r.group_path === 'DÉP NỮ>>DÉP MỦ NỮ')!;
    expect(dep).toMatchObject({ models_displayed: 1, models_full: 1, models_out: 1, stock_qty: 5, stock_cost: 250_000 });
    expect(buildMonthSkuRows(products, '2026-10').map(r => r.sku)).toEqual(['A', 'C']);
  });

  it('tổng hợp tháng: bán, nhập, lô nhập', () => {
    const products = [prod({ id: 'a', stock: 0 })];
    const rows = buildMonthGroupRows(
      products,
      [order('2026-05-03', [['a', 2]]), order('2026-05-20', [['a', 1]], true), order('2026-06-10', [['a', 4]])],
      [receipt('2026-05-01', [['a', 5]])],
      '2026-05',
      '2026-10-19'
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      sold_qty: 1,
      revenue: 100_000,
      cogs: 50_000,
      received_qty: 5,
      received_value: 250_000,
      lot_qty: 5,
      lot_sold_30d: 1,
      lot_complete: true,
    });
  });

  it('tháng bị ảnh hưởng', () => {
    expect(monthsTouched(['2026-05-03T10:00:00', '2026-05-31', null, '2026-07-01'])).toEqual(['2026-05', '2026-07']);
  });
});

describe('buildStockValueSeries — giá trị kho từng tháng', () => {
  const imported = [
    { month: '2026-08', stock_value: 3_043_598_484 },
    { month: '2026-09', stock_value: 3_017_891_664, note: 'ghi chú' },
  ];
  it('ưu tiên số nhập từ KiotViet, tháng đang chạy dùng tồn kho hiện tại', async () => {
    const { buildStockValueSeries } = await import('../../src/lib/inventoryMetrics');
    const s = buildStockValueSeries({
      imported,
      monthGroups: [{ month: '2026-09', stock_close_cost: 1 }],
      liveMonth: '2026-10',
      liveValue: 3_100_000_000,
    });
    expect(s.map(p => [p.month, p.kind])).toEqual([
      ['2026-08', 'imported'],
      ['2026-09', 'imported'],
      ['2026-10', 'live'],
    ]);
    expect(s[1].note).toBe('ghi chú');
    expect(s[2].value).toBe(3_100_000_000);
  });
  it('tháng chưa có số nhập → dùng tổng số app chốt; nhóm chưa chốt (null) thì bỏ qua; không vẽ tháng tương lai', async () => {
    const { buildStockValueSeries } = await import('../../src/lib/inventoryMetrics');
    const s = buildStockValueSeries({
      imported,
      monthGroups: [
        { month: '2026-10', stock_close_cost: 5 },
        { month: '2026-10', stock_close_cost: 7 },
        { month: '2026-11', stock_close_cost: 9 },
        { month: '2026-07', stock_close_cost: null },
      ],
      liveMonth: '2026-10',
      liveValue: null,
    });
    expect(s.map(p => [p.month, p.kind, p.value])).toEqual([
      ['2026-08', 'imported', 3_043_598_484],
      ['2026-09', 'imported', 3_017_891_664],
      ['2026-10', 'app', 12],
    ]);
  });
});
