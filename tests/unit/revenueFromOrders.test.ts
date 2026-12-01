import { describe, expect, it } from 'vitest';
import { addOrderToDayRevenue, emptyDayRevenue, netFromDay } from '../../src/lib/revenueFromOrders';
import { calcOrderRevenue } from '../../src/lib/reportCalculations';

describe('addOrderToDayRevenue', () => {
  it('cộng đơn bán và đơn trả đúng calcOrderRevenue, bỏ đơn hủy', () => {
    const day = emptyDayRevenue();
    const sale = { totalAmount: 500_000, discount: 20_000, finalAmount: 480_000, isReturn: false, status: 'completed' };
    const ret = { totalAmount: 100_000, discount: 0, finalAmount: 100_000, isReturn: true, status: 'completed' };
    const cancelled = { totalAmount: 999, discount: 0, finalAmount: 999, isReturn: false, status: 'cancelled' };
    addOrderToDayRevenue(day, sale);
    addOrderToDayRevenue(day, ret);
    addOrderToDayRevenue(day, cancelled);
    const expected = calcOrderRevenue(sale as never) + calcOrderRevenue(ret as never);
    expect(netFromDay(day)).toBe(expected);
    expect(day.returns).toBe(100_000);
  });
});
