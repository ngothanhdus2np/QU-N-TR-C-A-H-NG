import { describe, expect, it } from 'vitest';
import {
  getCustomerDeleteBlock,
  customerDeleteBlockMessage,
  splitDeletableCustomers,
  type CustomerDeleteStats,
} from '../../src/lib/customerDeleteGuard';

const stats = (over: Partial<CustomerDeleteStats> = {}): CustomerDeleteStats => ({
  sold: 0,
  returned: 0,
  debt: 0,
  lastTransactionDate: null,
  ...over,
});

describe('getCustomerDeleteBlock — khách nào được xóa', () => {
  it('khách mới tạo, chưa có gì → được xóa', () => {
    expect(getCustomerDeleteBlock({ id: 'a' })).toBeNull();
    expect(getCustomerDeleteBlock({ id: 'a', debtAmount: 0 }, stats())).toBeNull();
  });

  it('còn nợ theo số liệu tổng hợp → chặn vì nợ', () => {
    expect(getCustomerDeleteBlock({ id: 'a' }, stats({ debt: 50000 }))).toBe('debt');
  });

  it('còn nợ theo cột debtAmount của khách (số liệu tổng hợp chưa tải) → vẫn chặn vì nợ', () => {
    expect(getCustomerDeleteBlock({ id: 'a', debtAmount: 20000 })).toBe('debt');
    expect(getCustomerDeleteBlock({ id: 'a', debtAmount: 20000 }, null)).toBe('debt');
  });

  it('vừa nợ vừa có đơn → báo lý do nợ (lý do người dùng cần biết nhất)', () => {
    expect(getCustomerDeleteBlock({ id: 'a' }, stats({ debt: 1, sold: 500000 }))).toBe('debt');
  });

  it('đã mua hàng → chặn vì có đơn', () => {
    expect(getCustomerDeleteBlock({ id: 'a' }, stats({ sold: 300000 }))).toBe('orders');
  });

  it('chỉ có đơn trả hàng → vẫn chặn vì có đơn', () => {
    expect(getCustomerDeleteBlock({ id: 'a' }, stats({ returned: 300000 }))).toBe('orders');
  });

  it('có ngày giao dịch cuối dù tổng bán = 0 (vd đơn 0đ) → chặn vì có đơn', () => {
    expect(getCustomerDeleteBlock({ id: 'a' }, stats({ lastTransactionDate: '2026-11-01' }))).toBe('orders');
  });

  it('đã trả hết nợ nhưng còn lịch sử công nợ → chặn (xóa sẽ mất lịch sử)', () => {
    expect(getCustomerDeleteBlock({ id: 'a' }, stats(), true)).toBe('orders');
  });

  it('số liệu rác (NaN, chuỗi) không làm lọt hoặc chặn nhầm', () => {
    const junk = { sold: NaN, returned: NaN, debt: NaN, lastTransactionDate: null } as CustomerDeleteStats;
    expect(getCustomerDeleteBlock({ id: 'a', debtAmount: NaN }, junk)).toBeNull();
  });
});

describe('customerDeleteBlockMessage', () => {
  it('thông báo tiếng Việt, có gợi ý Ngừng hoạt động', () => {
    expect(customerDeleteBlockMessage('debt')).toContain('còn nợ');
    expect(customerDeleteBlockMessage('orders')).toContain('đã có đơn hàng');
    expect(customerDeleteBlockMessage('debt')).toContain('Ngừng hoạt động');
    expect(customerDeleteBlockMessage('orders')).toContain('Ngừng hoạt động');
  });
});

describe('splitDeletableCustomers — xóa nhiều khách', () => {
  it('tách đúng nhóm xóa được và nhóm giữ lại, giữ nguyên thứ tự', () => {
    const customers = [
      { id: 'moi', name: 'Khách mới' },
      { id: 'no', name: 'Khách nợ' },
      { id: 'mua', name: 'Khách đã mua' },
      { id: 'lichsu', name: 'Khách có lịch sử nợ' },
      { id: 'moi2', name: 'Khách mới 2' },
    ];
    const statsById = new Map<string, CustomerDeleteStats>([
      ['no', stats({ debt: 10000 })],
      ['mua', stats({ sold: 250000, lastTransactionDate: '2026-10-01' })],
    ]);
    const { deletable, blocked } = splitDeletableCustomers(customers, statsById, new Set(['lichsu']));
    expect(deletable.map(c => c.id)).toEqual(['moi', 'moi2']);
    expect(blocked.map(c => c.id)).toEqual(['no', 'mua', 'lichsu']);
  });

  it('không chọn ai → hai nhóm rỗng', () => {
    expect(splitDeletableCustomers([], new Map())).toEqual({ deletable: [], blocked: [] });
  });
});
