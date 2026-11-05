import { describe, it, expect } from 'vitest';
import {
  checkCancelledStillDeducted,
  checkNegativeStock,
  checkOrderTotals,
  checkReturnsWithoutStock,
  checkRevenueVsOrders,
  dueDataCheckKey,
  summarizeDataChecks,
  vnDateKey,
  ALERT_CHECK_IDS,
} from '../../services/dataChecks';

describe('dataChecks — chế độ xem thử', () => {
  it('không phép nào được bật cảnh báo khi chưa duyệt', () => {
    expect(ALERT_CHECK_IDS.size).toBe(0);
  });
  it('vnDateKey: ngày thuần giữ nguyên, ISO đổi sang giờ VN', () => {
    expect(vnDateKey('2026-11-05')).toBe('2026-11-05');
    expect(vnDateKey('2026-11-05T18:00:00Z')).toBe('2026-11-06');
    expect(vnDateKey('rác')).toBeNull();
    expect(vnDateKey(null)).toBeNull();
  });
});

describe('C5 đơn hủy mà kho vẫn trừ', () => {
  it('bắt phiếu kho còn hiệu lực (kể cả status NULL), bỏ phiếu đã hủy', () => {
    const f = checkCancelledStillDeducted(
      [{ id: 'a', order_code: 'HD1' }, { id: 'b', order_code: 'HD2' }, { id: 'c', order_code: 'HD3' }],
      [{ reference_id: 'a', status: null }, { reference_id: 'b', status: 'cancelled' }]
    );
    expect(f.count).toBe(1);
    expect(f.samples).toEqual(['HD1']);
    expect(f.alert).toBe(false);
  });
});

describe('C3 tổng tiền đơn', () => {
  it('bắt đơn lệch, bỏ phiếu trả và đơn hủy', () => {
    const f = checkOrderTotals([
      { id: '1', order_code: 'A', total_amount: 300, items: [{ total: 100 }, { total: 200 }] },
      { id: '2', order_code: 'B', total_amount: 300, items: [{ total: 100 }] },
      { id: '3', order_code: 'C', total_amount: 5, items: [{ total: 100 }], status: 'cancelled' },
      { id: '4', order_code: 'D', total_amount: -5, items: [{ total: 100 }], is_return: true },
    ]);
    expect(f.count).toBe(1);
    expect(f.samples[0]).toContain('B');
  });
  it('dùng giá × số lượng khi dòng không có total', () => {
    expect(checkOrderTotals([{ id: '1', total_amount: 200, items: [{ price: 100, quantity: 2 }] }]).count).toBe(0);
  });
});

describe('C1 doanh thu ngày', () => {
  const orders = [
    { id: '1', date: '2026-11-04', total_amount: 500000 },
    { id: '2', date: '2026-11-04', total_amount: 300000 },
    { id: '3', date: '2026-11-04', total_amount: 100000, status: 'cancelled' },
    { id: '4', date: '2026-10-01', total_amount: 999 },
  ];
  it('khớp thì không báo; bỏ ngày đầu cửa sổ', () => {
    const f = checkRevenueVsOrders(orders, [{ date: '2026-11-04', total_gross_revenue: 800000 }], '2026-10-01');
    expect(f.count).toBe(0);
  });
  it('lệch thì báo kèm số', () => {
    const f = checkRevenueVsOrders(orders, [{ date: '2026-11-04', total_gross_revenue: 900000 }], '2026-10-01');
    expect(f.count).toBe(1);
    expect(f.samples[0]).toContain('2026-11-04');
  });
  it('ngày có đơn mà chưa có dòng doanh thu cũng bị báo', () => {
    expect(checkRevenueVsOrders(orders, [], '2026-10-01').count).toBe(1);
  });
});

describe('C2 / C4', () => {
  it('tồn âm', () => {
    expect(checkNegativeStock([{ sku: 'A', stock: -2 }, { sku: 'B', stock: 0 }]).samples).toEqual(['A (-2)']);
  });
  it('phiếu trả thiếu phiếu kho', () => {
    const f = checkReturnsWithoutStock([{ id: 'r1', order_code: 'TH1' }, { id: 'r2', order_code: 'TH2' }], [{ reference_id: 'r2' }]);
    expect(f.samples).toEqual(['TH1']);
  });
});

describe('dueDataCheckKey', () => {
  it('chỉ chạy trong giờ 02 VN và một lần mỗi ngày', () => {
    const at = new Date('2026-11-04T19:10:00Z'); // 02:10 ngày 05 VN
    expect(dueDataCheckKey(at, null)).toBe('2026-11-05');
    expect(dueDataCheckKey(at, '2026-11-05')).toBeNull();
    expect(dueDataCheckKey(new Date('2026-11-05T06:00:00Z'), null)).toBeNull();
  });
});

describe('summarizeDataChecks', () => {
  const base = { scannedOrders: 10, truncated: false };
  it('có lệch nhưng chưa bật cảnh báo → vẫn ok, nói rõ là xem thử', () => {
    const s = summarizeDataChecks({ ...base, findings: [{ id: 'C1', title: 'x', count: 2, samples: [], certainty: 'ước đoán', alert: false }] });
    expect(s.status).toBe('ok');
    expect(s.message).toContain('xem thử');
  });
  it('phép đã bật cảnh báo mà có lệch → warn', () => {
    const s = summarizeDataChecks({ ...base, findings: [{ id: 'C2', title: 'Tồn âm', count: 1, samples: [], certainty: 'chắc chắn', alert: true }] });
    expect(s.status).toBe('warn');
  });
  it('không lệch → ok', () => {
    expect(summarizeDataChecks({ ...base, findings: [] }).message).toContain('chưa thấy lệch');
  });
});
