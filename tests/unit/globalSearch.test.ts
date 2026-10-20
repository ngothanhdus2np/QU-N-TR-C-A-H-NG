import { describe, it, expect } from 'vitest';
import { buildSearchIndex, searchIndex, fold } from '../../src/lib/globalSearch';

const data: any = {
  posProducts: [
    { id: 'P1', sku: '__PARENT__SP001', name: 'Giày bảo hộ đế vàng', salePrice: 250000, status: 'Active' },
    { id: 'V1', parentId: 'P1', sku: 'SP001-DEN-40', barcode: '8930001', status: 'Active' },
    { id: 'P2', sku: 'SP002', name: 'Dép kẹp nữ', salePrice: 90000, status: 'Active' },
    { id: 'P3', sku: 'SP003', name: 'Dép cũ', status: 'Inactive' },
  ],
  posCustomers: [{ id: 'C1', name: 'Nguyễn Thị Lan', phone: '0912345678' }],
  suppliers: [{ id: 'S1', name: 'Công ty HƯNG BITIS', code: 'NCC01', phone: '0987' }],
  employees: [{ id: 'E1', name: 'Trần Văn Bình', employeeCode: 'NV001', position: 'Bán hàng' }],
  posOrders: [{ id: 'O1', orderCode: 'HD000123', date: '2026-10-19T03:00:00Z', customerName: 'Nguyễn Thị Lan', finalAmount: 340000 }],
  inventoryTransactions: [
    { id: 'T1', type: 'Import', referenceId: 'PN000045', date: '2026-10-18', supplierName: 'Công ty HƯNG BITIS', items: [] },
    { id: 'T2', type: 'Sale', date: '2026-10-18', items: [] },
  ],
};
const index = buildSearchIndex(data);
const titles = (q: string) => searchIndex(index, q).map(r => r.title);

describe('fold', () => {
  it('bỏ dấu, viết hoa', () => {
    expect(fold('Giày bảo hộ đế vàng')).toBe('GIAY BAO HO DE VANG');
  });
});

describe('searchIndex', () => {
  it('gõ không dấu vẫn ra hàng có dấu', () => {
    expect(titles('giay bao ho')).toEqual(['Giày bảo hộ đế vàng']);
  });
  it('tìm hàng theo mã con và mã vạch (gộp về mã cha)', () => {
    expect(titles('sp001-den')).toEqual(['Giày bảo hộ đế vàng']);
    expect(titles('8930001')).toEqual(['Giày bảo hộ đế vàng']);
  });
  it('bỏ mã đã ngừng kinh doanh và mã con', () => {
    expect(titles('dep cu')).toEqual([]);
    expect(index.filter(i => i.group === 'product')).toHaveLength(2);
  });
  it('mở trang hàng hóa kèm mã để lọc', () => {
    const r = searchIndex(index, 'sp002')[0];
    expect(r.tab).toBe('goods');
    expect(r.handoff).toEqual({ page: 'goods', term: 'SP002' });
  });
  it('tìm khách theo số điện thoại, NCC, nhân viên, đơn, phiếu nhập', () => {
    expect(titles('0912')).toContain('Nguyễn Thị Lan');
    expect(titles('bitis')).toContain('Công ty HƯNG BITIS');
    expect(titles('nv001')).toEqual(['Trần Văn Bình']);
    expect(titles('hd000123')).toEqual(['HD000123']);
    expect(titles('pn000045')).toEqual(['PN000045']);
  });
  it('tìm trang theo tên menu', () => {
    const r = searchIndex(index, 'ton kho');
    expect(r.some(x => x.group === 'page' && x.tab === 'stock-overview')).toBe(true);
  });
  it('mọi từ phải khớp; rỗng thì không ra gì', () => {
    expect(titles('giay dep')).toEqual([]);
    expect(titles('   ')).toEqual([]);
  });
});
