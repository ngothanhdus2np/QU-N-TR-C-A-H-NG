import { describe, expect, it } from 'vitest';
import { computePurchaseSpend, computeStaffSales } from '../../src/lib/overviewScreens';

describe('computeStaffSales', () => {
  const daily = new Map([['2026-10-01', 1000], ['2026-10-02', 3000], ['2026-11-01', 9999]]);
  it('tính % khi số bán phủ hết kỳ', () => {
    const r = computeStaffSales([{ sales: 500 }, { sales: 500 }], daily, '2026-10-01', '2026-10-02', '2026-10-05');
    expect(r.staffSales).toBe(1000);
    expect(r.storeRevenue).toBe(4000);
    expect(r.staffSalesPct).toBe(25);
  });
  it('không tính % khi số bán chưa phủ kỳ hoặc không có doanh thu', () => {
    expect(computeStaffSales([{ sales: 1 }], daily, '2026-10-01', '2026-10-10', '2026-10-05').staffSalesPct).toBeNull();
    expect(computeStaffSales([{ sales: 1 }], new Map(), '2026-10-01', '2026-10-02', '2026-10-05').staffSalesPct).toBeNull();
  });
});

describe('computePurchaseSpend', () => {
  it('không có phiếu và không có bảng tháng → chưa tính được', () => {
    const r = computePurchaseSpend([], [], ['2026-10'], '2026-10-01', '2026-10-20');
    expect(r.ok).toBe(false);
  });
});
