import { describe, it, expect } from 'vitest';
import {
  buildShelfInventory,
  buildShelfInventoryByAssignments,
  colorHexForName,
  parseShelfLocation,
  splitSku,
  stockStatus,
  storeTotals,
} from '../../src/lib/shelfMap';
import { STORE_SHELVES } from '../../constants/shelfLayout';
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
    ['DD1-A', 'DD1', 'X'],
    ['Đổ đống 1 B', 'DD2', 'X'],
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
  it('lấy ảnh đại diện của mã: ảnh mã con trước, không có thì ảnh mã cha', () => {
    const inv = buildShelfInventory(
      [
        product({ sku: 'PS123-DEN', stock: 5, location: 'K5-A', images: ['a.jpg'] }),
        product({ sku: 'PS123-TRANG', stock: 2, location: 'K5-A', images: ['b.jpg'] }),
        product({ sku: 'PS200-KEM', stock: 3, location: 'K5-A' }),
      ],
      STORE_SHELVES
    );
    const models = inv.shelves.K5.sides.A!.models;
    expect(models.find(m => m.code === 'PS123')!.image).toBe('a.jpg');
    expect(models.find(m => m.code === 'PS200')!.image).toBeUndefined();
  });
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
    expect(k5.sides.A!.summary).toMatchObject({ ma: 2, ok: 1, bad: 1, need: 1, level: 'warn' });
    expect(k5.sides.B!.summary).toMatchObject({ ma: 1, warn: 1, level: 'bad' });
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

  it('Đổ đống nam (DD1) và Đổ đống nữ (DD2) tách riêng, Kệ 30 xét đủ size', () => {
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
    expect(dd1.sides.X!.summary).toMatchObject({ models: 2, pairs: 20, level: 'qty' });
    expect(inv.shelves.DD2.sides.X!.summary).toMatchObject({ models: 1, pairs: 9, level: 'qty' });
    const k30 = inv.shelves.K30.sides.X!;
    expect(k30.summary).toMatchObject({ ma: 2, ok: 1, bad: 1, level: 'warn' });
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

  it('xếp hàng theo nhóm gán kệ: kệ n → K{n}, mặt trước/sau → A/B, nhóm con thừa hưởng nhóm cha', () => {
    const products = [
      product({ sku: 'MN1-DEN-38', stock: 5, categoryPath: 'Dép >> Dép mủ nữ' }),
      product({ sku: 'MN1-DEN-39', stock: 4, categoryPath: 'Dép >> Dép mủ nữ' }),
      product({ sku: 'GN1-NAU', stock: 2, categoryPath: 'Giày >> Giày nam' }),
      product({ sku: 'ZZ1-DEN', stock: 9, categoryPath: 'Phụ kiện' }),
    ];
    const inv = buildShelfInventoryByAssignments(products, STORE_SHELVES, {
      shelfCount: 32,
      groups: { 'Dép': { shelf: 5, face: 'both' }, 'Giày>>Giày nam': { shelf: 6, face: 'back' } },
    });
    expect(inv.shelves.K5.sides.X!.summary.pairs).toBe(9);
    expect(inv.shelves.K6.sides.B!.models).toHaveLength(1);
    expect(inv.unassigned).toBe(1);
  });

  it('số kệ riêng trong bảng gán: 41 → kệ tường 1, 51 → kệ treo 1, 61 → đổ đống nam, 63 → tủ 3', () => {
    const products = [
      product({ sku: 'A-DEN', stock: 3, categoryPath: 'Dép >> Dép mủ nữ' }),
      product({ sku: 'B-DEN', stock: 3, categoryPath: 'Phụ kiện' }),
      product({ sku: 'C-DEN', stock: 3, categoryPath: 'Giày >> Giày nam' }),
      product({ sku: 'D-DEN', stock: 3, categoryPath: 'Vớ' }),
    ];
    const inv = buildShelfInventoryByAssignments(products, STORE_SHELVES, {
      shelfCount: 32,
      groups: { 'Dép>>Dép mủ nữ': { shelf: 41, face: 'both' }, 'Phụ kiện': { shelf: 51, face: 'both' }, 'Giày>>Giày nam': { shelf: 61, face: 'both' }, 'Vớ': { shelf: 63, face: 'both' } },
    });
    expect(inv.shelves.KT1.sides.X!.summary.pairs).toBe(3);
    expect(inv.shelves.T1.sides.X!.summary.pairs).toBe(3);
    expect(inv.shelves.DD1.sides.X!.summary.pairs).toBe(3);
    expect(inv.shelves.TU3.sides.X!.summary.pairs).toBe(3);
    expect(inv.unrecognized).toEqual({});
  });
});
