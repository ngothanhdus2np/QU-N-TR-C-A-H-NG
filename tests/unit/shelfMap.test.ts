import { describe, it, expect } from 'vitest';
import {
  buildShelfInventory,
  colorHexForName,
  parseShelfLocation,
  splitSku,
  stockStatus,
  storeTotals,
} from '../../src/lib/shelfMap';
import { STORE_SHELVES } from '../../constants/shelfLayout';
import { buildModels, buildShelfHealth, classifyStock } from '../../src/lib/overviewMetrics';
import type { POSProduct } from '../../types';

function product(over: Partial<POSProduct>): POSProduct {
  return {
    id: over.sku || Math.random().toString(36).slice(2),
    sku: 'X',
    name: 'Hàng test',
    categoryId: 'Dép mủ nữ',
    categoryPath: 'Dép >> Dép mủ nữ',
    importPrice: 0,
    salePrice: 0,
    stock: 0,
    minStock: 0,
    unit: 'Đôi',
    status: 'Active',
    ...over,
  };
}

describe('stockStatus', () => {
  it('chia theo quy tắc 5 đôi một mã', () => {
    expect(stockStatus(5)).toBe('ok');
    expect(stockStatus(4)).toBe('ok');
    expect(stockStatus(3)).toBe('warn');
    expect(stockStatus(2)).toBe('bad');
    expect(stockStatus(1)).toBe('bad');
    expect(stockStatus(0)).toBe('out');
    expect(stockStatus(-2)).toBe('out');
  });
});

describe('parseShelfLocation', () => {
  it.each([
    ['K5-A', 'K5', 'A'],
    ['K05B', 'K5', 'B'],
    ['Kệ 5 mặt B', 'K5', 'B'],
    ['kệ 12', 'K12', 'X'],
    ['5a', 'K5', 'A'],
    ['KT5', 'KT5', 'X'],
    ['Kệ tường 9', 'KT9', 'X'],
    ['T1', 'T1', 'X'],
    ['Kệ treo 3', 'T3', 'X'],
    ['ĐĐ1', 'DD1', 'X'],
    ['DD1-A', 'DD1', 'A'],
    ['Đổ đống 1 B', 'DD1', 'B'],
    ['Khu đổ đống 2', 'DD2', 'X'],
    ['K30', 'K30', 'X'],
    ['Kệ 30', 'K30', 'X'],
    ['Tủ 3', 'TU3', 'X'],
    ['K6-A, K7-B', 'K6', 'A'],
  ])('%s → %s mặt %s', (raw, shelfId, side) => {
    expect(parseShelfLocation(raw)).toEqual({ shelfId, side });
  });

  it('trả null khi không nhận ra', () => {
    expect(parseShelfLocation('')).toBeNull();
    expect(parseShelfLocation(null)).toBeNull();
    expect(parseShelfLocation('Kho sau')).toBeNull();
  });
});

describe('splitSku', () => {
  it('tách mẫu, màu, size', () => {
    expect(splitSku('PS123-DEN')).toEqual({ modelCode: 'PS123', colorCode: 'DEN', sizeCode: null });
    expect(splitSku('PS123-DEN-38')).toEqual({ modelCode: 'PS123', colorCode: 'DEN', sizeCode: '38' });
    expect(splitSku('PS123-38')).toEqual({ modelCode: 'PS123', colorCode: null, sizeCode: '38' });
    expect(splitSku('SP012439')).toEqual({ modelCode: 'SP012439', colorCode: null, sizeCode: null });
  });
});

describe('colorHexForName', () => {
  it('nhận tên màu có dấu và không dấu', () => {
    expect(colorHexForName('Đen')).toBe(colorHexForName('DEN'));
    expect(colorHexForName('Xanh dương')).toBe('#3c6db4');
    expect(colorHexForName('XANH-REU')).toBe('#5f7d4a');
    expect(colorHexForName('Màu lạ')).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('buildShelfInventory', () => {
  it('gom mã theo kệ, mặt, mẫu và màu', () => {
    const inv = buildShelfInventory(
      [
        product({ sku: 'PS123-DEN', stock: 5, location: 'K5-A' }),
        product({ sku: 'PS123-TRANG', stock: 2, location: 'K5-A' }),
        product({ sku: 'PS200-KEM', stock: 3, location: 'K5-B' }),
        product({ sku: 'PS300-DEN', stock: 4 }), // chưa gán
        product({ sku: 'PS400-DEN', stock: 4, location: 'Kho sau' }), // không nhận ra
        product({ sku: 'PS500-DEN', stock: 4, location: 'K5-A', status: 'Inactive' }), // bỏ qua
      ],
      STORE_SHELVES
    );
    const k5 = inv.shelves.K5;
    expect(k5.sides.A!.models).toHaveLength(1);
    const model = k5.sides.A!.models[0];
    expect(model.code).toBe('PS123');
    expect(model.total).toBe(7);
    expect(model.colors.map(c => [c.label, c.qty, c.status])).toEqual([
      ['DEN', 5, 'ok'],
      ['TRANG', 2, 'bad'],
    ]);
    // 1/2 mã lẻ size = 50% ≥ 30% → đỏ; mặt B chỉ 1 mã còn 3 đôi → vàng (cùng ngưỡng với Tổng quan)
    expect(k5.sides.A!.summary).toMatchObject({ ma: 2, ok: 1, bad: 1, need: 1, level: 'bad' });
    expect(k5.sides.B!.summary).toMatchObject({ ma: 1, warn: 1, level: 'warn' });
    expect(k5.sides.X).toBeUndefined();
    expect(inv.unassigned).toBe(1);
    expect(inv.unrecognized).toEqual({ 'Kho sau': 1 });
    expect(inv.placed).toBe(3);
  });

  it('gom hàng cùng loại KiotViet theo hàng cha và lấy vị trí của hàng cha', () => {
    const parent = product({ id: 'p1', sku: '__PARENT__SP0001', name: 'Dép kẹp da nam 01', isParent: true, location: 'K25-B' });
    const inv = buildShelfInventory(
      [
        parent,
        product({ id: 'c1', sku: 'SP0001', parentId: 'p1', stock: 4, variantAttributes: { 'Màu sắc': 'Đen', Size: '40' } }),
        product({ id: 'c2', sku: 'SP0002', parentId: 'p1', stock: 1, variantAttributes: { 'Màu sắc': 'Đen', Size: '41' } }),
        product({ id: 'c3', sku: 'SP0003', parentId: 'p1', stock: 1, variantAttributes: { 'Màu sắc': 'Nâu' } }),
      ],
      STORE_SHELVES
    );
    const side = inv.shelves.K25.sides.B!;
    expect(side.models).toHaveLength(1);
    expect(side.models[0]).toMatchObject({ code: 'SP0001', name: 'Dép kẹp da nam 01', total: 6 });
    const den = side.models[0].colors.find(c => c.label === 'Đen')!;
    expect(den.qty).toBe(5);
    expect(den.sizes).toEqual([
      { label: '40', qty: 4 },
      { label: '41', qty: 1 },
    ]);
    expect(den.status).toBe('ok');
  });

  it('kệ chỉ đếm số lượng không xét đủ size, kệ trống là empty', () => {
    const inv = buildShelfInventory([product({ sku: 'VO-01', stock: 20, location: 'T1' })], STORE_SHELVES);
    expect(inv.shelves.T1.sides.X!.summary.level).toBe('qty');
    expect(inv.shelves.K8.sides.A!.summary.level).toBe('empty');
    expect(storeTotals(inv).ma).toBe(0); // kệ treo không tính vào tổng đủ size
  });

  it('Khu đổ đống 1 tách dép nam (A) / dép nữ (B), Kệ 30 xét đủ size', () => {
    const inv = buildShelfInventory(
      [
        product({ sku: 'DN1-DEN', stock: 12, location: 'DD1-A' }),
        product({ sku: 'DN2-NAU', stock: 8, location: 'Đổ đống 1 A' }),
        product({ sku: 'DU1-HONG', stock: 9, location: 'DD1-B' }),
        product({ sku: 'GL1-DEN', stock: 5, location: 'K30' }),
        product({ sku: 'GL2-NAU', stock: 2, location: 'Kệ 30' }),
      ],
      STORE_SHELVES
    );
    const dd1 = inv.shelves.DD1;
    expect(dd1.sides.A!.summary).toMatchObject({ models: 2, pairs: 20, level: 'qty' });
    expect(dd1.sides.B!.summary).toMatchObject({ models: 1, pairs: 9, level: 'qty' });
    expect(dd1.sides.X).toBeUndefined();
    const k30 = inv.shelves.K30.sides.X!;
    expect(k30.summary).toMatchObject({ ma: 2, ok: 1, bad: 1, level: 'bad' });
    expect(inv.unrecognized).toEqual({});
  });

  it('không còn kệ trùng số 28', () => {
    expect(STORE_SHELVES.filter(s => s.name === 'Kệ 28')).toHaveLength(1);
    expect(STORE_SHELVES.some(s => s.warn)).toBe(false);
    expect(new Set(STORE_SHELVES.map(s => s.id)).size).toBe(STORE_SHELVES.length);
  });

  it('hàng ghi kệ đôi nhưng thiếu mặt nằm ở nhóm X', () => {
    const inv = buildShelfInventory([product({ sku: 'PS9-DEN', stock: 5, location: 'Kệ 3' })], STORE_SHELVES);
    expect(inv.shelves.K3.sides.X!.models).toHaveLength(1);
  });
});

describe('khớp với ô Sức khỏe kệ ở Tổng quan', () => {
  it('quy tắc size giống hệt classifyStock', () => {
    const map = { full: 'ok', partial: 'warn', broken: 'bad', out: 'out' } as const;
    for (let q = -1; q <= 8; q++) expect(stockStatus(q)).toBe(map[classifyStock(q)]);
  });

  it('cùng dữ liệu thì màu từng mặt kệ trùng với Tổng quan', () => {
    const products = [
      // K5-A: 6 mã, 1 lẻ size → 17% < 30%, chưa đủ 2/6 = 33% ≥ 20% → vàng
      ...[5, 4, 5, 4, 3, 2].map((q, i) => product({ id: `a${i}`, sku: `A${i}-DEN`, stock: q, location: 'K5-A' })),
      // K5-B: 4 mã đủ size → xanh
      ...[5, 4, 4, 5].map((q, i) => product({ id: `b${i}`, sku: `B${i}-DEN`, stock: q, location: 'K5-B' })),
      // K6-A: 3 mã, 2 lẻ size → đỏ
      ...[1, 2, 5].map((q, i) => product({ id: `c${i}`, sku: `C${i}-DEN`, stock: q, location: 'K6-A' })),
    ];
    const health = buildShelfHealth(buildModels(products));
    const inv = buildShelfInventory(products, STORE_SHELVES);
    const toLevel = { full: 'ok', partial: 'warn', broken: 'bad' } as const;
    const cases: [string, 'K5' | 'K6', 'A' | 'B'][] = [
      ['K5-A', 'K5', 'A'],
      ['K5-B', 'K5', 'B'],
      ['K6-A', 'K6', 'A'],
    ];
    for (const [label, shelf, side] of cases) {
      const overview = health.shelves.find(s => s.label === label)!;
      expect(inv.shelves[shelf].sides[side]!.summary.level).toBe(toLevel[overview.status]);
    }
    expect(inv.shelves.K5.sides.A!.summary.level).toBe('warn');
    expect(inv.shelves.K5.sides.B!.summary.level).toBe('ok');
    expect(inv.shelves.K6.sides.A!.summary.level).toBe('bad');
  });
});
