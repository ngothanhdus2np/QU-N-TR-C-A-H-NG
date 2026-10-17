import { describe, expect, it } from 'vitest';
import type { POSOrder, POSProduct } from '../../types';
import {
  addDays,
  buildActionItems,
  buildInsight,
  buildModels,
  buildRevenueSummary,
  buildShelfHealth,
  classifyStock,
  dateKey,
  formatMoneyShort,
  leafCategory,
  shelfStatusOf,
  shortShelfLabel,
} from '../../src/lib/overviewMetrics';

/**
 * Màn Tổng quan mới (LAYOUT-SIDEBAR-01). Khoá các quy tắc nghiệp vụ mà nếu sai thì
 * chủ cửa hàng sẽ ra quyết định nhập hàng sai — và không có lỗi nào hiện lên:
 * - quy tắc size 5 đôi (4–5 đủ, 3 thiếu, 1–2 gãy);
 * - mẫu chia size thành biến thể phải cộng về mã cha;
 * - doanh thu khớp hàm báo cáo (trừ phiếu trả, bỏ đơn huỷ);
 * - hàng chậm không được báo nhầm hàng mới về.
 */

const NOW = new Date(2026, 9, 15, 21, 30); // Thứ Năm 15/10/2026 21:30

let seq = 0;
const product = (over: Partial<POSProduct> = {}): POSProduct => ({
  id: over.id ?? `p${++seq}`,
  sku: over.sku ?? `SKU${seq}`,
  name: over.name ?? `Giày ${seq}`,
  categoryId: 'c1',
  categoryPath: over.categoryPath ?? 'Giày dép >> Sandal nữ',
  importPrice: over.importPrice ?? 100_000,
  salePrice: 250_000,
  stock: over.stock ?? 5,
  minStock: 0,
  unit: 'Đôi',
  status: 'Active',
  createdAt: over.createdAt ?? '2026-01-01T00:00:00Z',
  ...over,
});

const order = (
  date: Date,
  items: { productId: string; sku: string; quantity: number; price?: number }[],
  over: Partial<POSOrder> = {}
): POSOrder => {
  const lines = items.map(i => ({
    productId: i.productId,
    sku: i.sku,
    name: i.sku,
    quantity: i.quantity,
    price: i.price ?? 250_000,
    discount: 0,
    total: (i.price ?? 250_000) * i.quantity,
  }));
  const total = lines.reduce((s, l) => s + l.total, 0);
  return {
    id: `o${++seq}`,
    orderCode: `HD${seq}`,
    date: new Date(date.getFullYear(), date.getMonth(), date.getDate(), 10).toISOString(),
    items: lines,
    totalAmount: total,
    discount: 0,
    finalAmount: total,
    paymentMethod: 'Cash',
    staffId: 's1',
    pointsEarned: 0,
    status: 'completed',
    ...over,
  };
};

describe('quy tắc size 5 đôi', () => {
  it('4–5 đủ size, 3 thiếu vài size, 1–2 gãy size, 0 hết', () => {
    expect(classifyStock(5)).toBe('full');
    expect(classifyStock(4)).toBe('full');
    expect(classifyStock(3)).toBe('partial');
    expect(classifyStock(2)).toBe('broken');
    expect(classifyStock(1)).toBe('broken');
    expect(classifyStock(0)).toBe('out');
    expect(classifyStock(-1)).toBe('out');
    expect(classifyStock(Number.NaN)).toBe('out');
  });

  it('mẫu chia size thành biến thể được cộng tồn về mã cha, không bị tính gãy từng size', () => {
    const parent = product({ id: 'parent', isParent: true, stock: 0, location: 'Kệ 3' });
    const sizes = [38, 39, 40, 41, 42].map(size =>
      product({ id: `v${size}`, parentId: 'parent', stock: 1, sku: `PS9-${size}` })
    );
    const models = buildModels([parent, ...sizes]);
    expect(models).toHaveLength(1);
    expect(models[0].stock).toBe(5);
    expect(models[0].status).toBe('full');
    expect(models[0].location).toBe('Kệ 3');
  });

  it('bỏ hàng ngừng kinh doanh và dịch vụ', () => {
    const models = buildModels([
      product({ status: 'Inactive' }),
      product({ productType: 'Dịch vụ' }),
      product(),
    ]);
    expect(models).toHaveLength(1);
  });

  it('lấy nhóm hàng là cấp cuối của đường dẫn danh mục', () => {
    expect(leafCategory('Giày dép >> Sandal >> Sandal nữ')).toBe('Sandal nữ');
    expect(leafCategory('Dép > Dép lê')).toBe('Dép lê');
    expect(leafCategory(undefined)).toBe('');
  });
});

describe('sức khỏe kệ', () => {
  it('ngưỡng: ≥30% mã gãy = gãy nhiều; ≥20% chưa đủ size = thiếu vài size', () => {
    expect(shelfStatusOf(10, 0, 3)).toBe('broken');
    expect(shelfStatusOf(10, 0, 2)).toBe('partial');
    expect(shelfStatusOf(10, 1, 1)).toBe('partial');
    expect(shelfStatusOf(10, 1, 0)).toBe('full');
    expect(shelfStatusOf(0, 0, 0)).toBe('full');
  });

  it('chia theo ô Vị trí khi đa số mã đã gán, sắp xếp kệ theo số tự nhiên', () => {
    const models = buildModels([
      product({ location: 'Kệ 10', stock: 1 }),
      product({ location: 'Kệ 2', stock: 5 }),
      product({ location: 'Kệ 2', stock: 2 }),
      product({ location: '', stock: 5 }),
    ]);
    const result = buildShelfHealth(models);
    expect(result.groupedBy).toBe('location');
    expect(result.shelves.map(s => s.label)).toEqual(['Kệ 2', 'Kệ 10']);
    expect(result.unassigned).toBe(1);
    expect(result.shelves[1].status).toBe('broken');
  });

  it('chưa gán vị trí thì tạm chia theo nhóm hàng', () => {
    const models = buildModels([
      product({ categoryPath: 'Giày >> Sandal nữ' }),
      product({ categoryPath: 'Giày >> Giày lười nam' }),
    ]);
    const result = buildShelfHealth(models);
    expect(result.groupedBy).toBe('group');
    expect(result.shelves.map(s => s.label).sort()).toEqual(['Giày lười nam', 'Sandal nữ']);
  });

  it('không tính mã đã hết hàng vào kệ', () => {
    const result = buildShelfHealth(
      buildModels([product({ location: 'Kệ 1', stock: 0 }), product({ location: 'Kệ 1', stock: 5 })])
    );
    expect(result.shelves[0].displayed).toBe(1);
    expect(result.totals.out).toBe(1);
  });

  it('nhãn ngắn trên ô lưới', () => {
    expect(shortShelfLabel('Kệ 7')).toBe('07');
    expect(shortShelfLabel('Kệ 12 - tầng 3')).toBe('12');
    expect(shortShelfLabel('Sandal nữ')).toBe('SAN');
  });
});

describe('doanh thu & lãi gộp', () => {
  it('trừ phiếu trả, bỏ đơn huỷ, so với cùng thứ tuần trước', () => {
    const p = product({ id: 'a', sku: 'A', importPrice: 100_000 });
    const orders = [
      order(NOW, [{ productId: 'a', sku: 'A', quantity: 2 }]), // 500k hôm nay
      order(NOW, [{ productId: 'a', sku: 'A', quantity: 1 }], { isReturn: true }), // -250k
      order(NOW, [{ productId: 'a', sku: 'A', quantity: 4 }], { status: 'cancelled' }), // bỏ
      order(addDays(NOW, -7), [{ productId: 'a', sku: 'A', quantity: 1 }]), // 250k thứ Năm trước
    ];
    const summary = buildRevenueSummary(orders, [p], NOW);
    expect(summary.today).toBe(250_000);
    expect(summary.todayOrders).toBe(1);
    expect(summary.todayReturns).toBe(1);
    expect(summary.sameWeekdayLastWeek).toBe(250_000);
    expect(summary.todayChangePct).toBe(0);
    expect(summary.last7).toHaveLength(7);
    expect(summary.last7[6].label).toBe('Hôm nay');
    expect(summary.last7Total).toBe(250_000);
    // Lãi gộp tháng 10: hôm nay (500k − 2×100k) − phiếu trả (250k − 100k) = 150k,
    // cộng đơn thứ Năm trước (250k − 100k) = 150k → 300k.
    expect(summary.monthRevenue).toBe(500_000);
    expect(summary.monthProfit).toBe(300_000);
    expect(summary.monthMarginPct).toBe(60);
  });

  it('không so với tháng trước khi dữ liệu chưa phủ hết tháng trước', () => {
    const p = product({ id: 'a', sku: 'A' });
    const summary = buildRevenueSummary(
      [order(addDays(NOW, -3), [{ productId: 'a', sku: 'A', quantity: 1 }])],
      [p],
      NOW
    );
    expect(summary.prevMonthMarginPct).toBeNull();
  });

  it('không chia cho 0 khi kỳ trước không bán gì', () => {
    const summary = buildRevenueSummary([], [], NOW);
    expect(summary.todayChangePct).toBeNull();
    expect(summary.last7ChangePct).toBeNull();
    expect(summary.monthMarginPct).toBeNull();
  });
});

describe('việc cần xử lý', () => {
  it('kệ gãy size có mã bán chạy → ảnh hưởng lớn, đứng đầu danh sách', () => {
    const products = [
      product({ id: 'b1', sku: 'B1', location: 'Kệ 12', stock: 1 }),
      product({ id: 'b2', sku: 'B2', location: 'Kệ 12', stock: 2 }),
      product({ id: 'b3', sku: 'B3', location: 'Kệ 12', stock: 5 }),
    ];
    const orders = [order(addDays(NOW, -2), [{ productId: 'b1', sku: 'B1', quantity: 3 }])];
    const models = buildModels(products);
    const items = buildActionItems({
      models,
      shelves: buildShelfHealth(models),
      orders,
      products,
      now: NOW,
    });
    expect(items[0].kind).toBe('shelf');
    expect(items[0].impact).toBe('high');
    expect(items[0].title).toContain('Kệ 12');
    expect(items[0].detail?.facts.find(f => f.label === 'Bán 7 ngày')?.value).toBe('3 đôi');
  });

  it('hàng chậm: không báo nhầm hàng mới về, và không báo khi dữ liệu đơn chưa đủ 45 ngày', () => {
    const old = product({ id: 'old', sku: 'OLD', stock: 5, createdAt: '2026-03-01T00:00:00Z' });
    const fresh = product({ id: 'new', sku: 'NEW', stock: 5, createdAt: dateKey(addDays(NOW, -10)) });
    const seller = product({ id: 's', sku: 'S', stock: 5 });
    const longAgo = order(addDays(NOW, -59), [{ productId: 's', sku: 'S', quantity: 1 }]);
    const recent = order(addDays(NOW, -1), [{ productId: 's', sku: 'S', quantity: 1 }]);
    const products = [old, fresh, seller];
    const models = buildModels(products);
    const shelves = buildShelfHealth(models);

    const covered = buildActionItems({ models, shelves, orders: [longAgo, recent], products, now: NOW });
    const slow = covered.find(i => i.kind === 'slow');
    expect(slow?.title).toBe('1 mã 45 ngày chưa bán');
    expect(slow?.subtitle).toContain('OLD');

    const notCovered = buildActionItems({ models, shelves, orders: [recent], products, now: NOW });
    expect(notCovered.find(i => i.kind === 'slow')).toBeUndefined();
  });

  it('cảnh báo hệ thống và thao tác chưa đồng bộ được đưa vào danh sách', () => {
    const items = buildActionItems({
      models: [],
      shelves: buildShelfHealth([]),
      orders: [],
      products: [],
      alerts: [
        {
          id: 'x',
          type: 'overdue_debt',
          severity: 'warning',
          title: 'Nợ NCC quá hạn',
          message: 'NCC Minh Phát quá 30 ngày',
          createdAt: NOW.toISOString(),
        },
      ],
      offlinePendingCount: 2,
      now: NOW,
    });
    expect(items.map(i => i.kind)).toEqual(['sync', 'alert']);
    expect(items[1].target).toBe('suppliers');
  });
});

describe('gợi ý cải thiện', () => {
  it('chỉ ra nhóm chiếm tỷ trọng gãy size lớn bất thường, có ghi nguồn', () => {
    const products = [
      ...Array.from({ length: 4 }, () => product({ categoryPath: 'G >> Sandal nữ', stock: 1 })),
      ...Array.from({ length: 10 }, () => product({ categoryPath: 'G >> Giày lười nam', stock: 5 })),
      product({ categoryPath: 'G >> Giày lười nam', stock: 2 }),
    ];
    const insight = buildInsight(buildModels(products), { weekendSharePct: 41 });
    expect(insight?.text).toContain('Nhóm Sandal nữ chiếm 80% số mã gãy size');
    expect(insight?.text).toContain('41% doanh thu');
    expect(insight?.source).toBe('Tồn kho hiện tại · Bán hàng 28 ngày');
  });

  it('không đủ dữ liệu thì không bịa gợi ý', () => {
    expect(buildInsight(buildModels([product(), product({ stock: 1 })]), { weekendSharePct: null })).toBeNull();
  });
});

describe('định dạng tiền', () => {
  it('rút gọn theo triệu / tỷ, giữ dấu âm', () => {
    expect(formatMoneyShort(8_450_000)).toEqual({ value: '8,45', unit: 'triệu' });
    expect(formatMoneyShort(41_200_000)).toEqual({ value: '41,2', unit: 'triệu' });
    expect(formatMoneyShort(1_250_000_000)).toEqual({ value: '1,25', unit: 'tỷ' });
    expect(formatMoneyShort(450_000)).toEqual({ value: '450.000', unit: 'đ' });
    expect(formatMoneyShort(-2_150_000).value).toBe('-2,15');
  });
});
