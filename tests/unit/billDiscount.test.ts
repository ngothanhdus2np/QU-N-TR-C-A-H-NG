import { describe, expect, it } from 'vitest';
import {
  computeBillDiscountAmount,
  sanitizeBillDiscountValue,
  MAX_BILL_DISCOUNT_PERCENT,
} from '../../src/lib/billDiscount';

describe('sanitizeBillDiscountValue — ô nhập giảm giá hóa đơn', () => {
  it('giá trị hợp lệ giữ nguyên', () => {
    expect(sanitizeBillDiscountValue(10, 'percent', 500000)).toBe(10);
    expect(sanitizeBillDiscountValue(7.5, 'percent', 500000)).toBe(7.5);
    expect(sanitizeBillDiscountValue(50000, 'fixed', 500000)).toBe(50000);
    expect(sanitizeBillDiscountValue('20', 'percent', 500000)).toBe(20);
  });

  it('% vượt 100 → kẹp về 100', () => {
    expect(sanitizeBillDiscountValue(150, 'percent', 500000)).toBe(MAX_BILL_DISCOUNT_PERCENT);
    expect(sanitizeBillDiscountValue(100, 'percent', 500000)).toBe(100);
    expect(sanitizeBillDiscountValue(100.01, 'percent', 500000)).toBe(100);
  });

  it('tiền giảm vượt tiền hàng → kẹp về tiền hàng', () => {
    expect(sanitizeBillDiscountValue(999999, 'fixed', 500000)).toBe(500000);
  });

  it('giỏ trống (tiền hàng 0) → chưa có mốc, giữ số đã gõ (phép tính tổng sẽ chặn)', () => {
    expect(sanitizeBillDiscountValue(30000, 'fixed', 0)).toBe(30000);
    expect(sanitizeBillDiscountValue(150, 'percent', 0)).toBe(100);
  });

  it('số âm → 0 (không cho biến giảm giá thành phụ thu)', () => {
    expect(sanitizeBillDiscountValue(-10, 'percent', 500000)).toBe(0);
    expect(sanitizeBillDiscountValue(-50000, 'fixed', 500000)).toBe(0);
    expect(sanitizeBillDiscountValue('-5', 'percent', 500000)).toBe(0);
  });

  it('số vô nghĩa / rỗng → 0', () => {
    expect(sanitizeBillDiscountValue(NaN, 'percent', 500000)).toBe(0);
    expect(sanitizeBillDiscountValue(Infinity, 'fixed', 500000)).toBe(0);
    expect(sanitizeBillDiscountValue('', 'fixed', 500000)).toBe(0);
    expect(sanitizeBillDiscountValue('abc', 'percent', 500000)).toBe(0);
    expect(sanitizeBillDiscountValue(undefined, 'percent', 500000)).toBe(0);
    expect(sanitizeBillDiscountValue(null, 'fixed', 500000)).toBe(0);
  });

  it('đổi đơn vị: 50.000đ chuyển sang % không thể thành 50.000%', () => {
    expect(sanitizeBillDiscountValue(50000, 'percent', 500000)).toBe(100);
    // 10 (đang là %) chuyển sang tiền → 10đ, hợp lệ
    expect(sanitizeBillDiscountValue(10, 'fixed', 500000)).toBe(10);
  });
});

describe('computeBillDiscountAmount — số tiền giảm thực tế', () => {
  it('trường hợp thường: khớp công thức cũ', () => {
    expect(computeBillDiscountAmount(500000, 10, 'percent')).toBe(50000);
    expect(computeBillDiscountAmount(500000, 30000, 'fixed')).toBe(30000);
    expect(computeBillDiscountAmount(500000, 0, 'percent')).toBe(0);
    // làm tròn đồng như cũ (Math.round)
    expect(computeBillDiscountAmount(333333, 7.5, 'percent')).toBe(Math.round((333333 * 7.5) / 100));
  });

  it('150% → chỉ giảm tối đa bằng tiền hàng, không lẹm sang phí khác', () => {
    expect(computeBillDiscountAmount(500000, 150, 'percent')).toBe(500000);
  });

  it('tiền giảm lớn hơn tiền hàng (vd giỏ bị bớt hàng sau khi gõ) → bằng tiền hàng', () => {
    expect(computeBillDiscountAmount(200000, 500000, 'fixed')).toBe(200000);
  });

  it('số âm → 0, hóa đơn KHÔNG bị cộng thêm tiền', () => {
    expect(computeBillDiscountAmount(500000, -10, 'percent')).toBe(0);
    expect(computeBillDiscountAmount(500000, -50000, 'fixed')).toBe(0);
  });

  it('số vô nghĩa → 0', () => {
    expect(computeBillDiscountAmount(500000, NaN, 'percent')).toBe(0);
    expect(computeBillDiscountAmount(500000, Infinity, 'fixed')).toBe(0);
    expect(computeBillDiscountAmount(NaN, 10, 'percent')).toBe(0);
  });

  it('giỏ trống → không giảm gì', () => {
    expect(computeBillDiscountAmount(0, 50, 'percent')).toBe(0);
    expect(computeBillDiscountAmount(0, 30000, 'fixed')).toBe(0);
  });

  it('kết quả luôn nằm trong [0, tiền hàng] với mọi tổ hợp', () => {
    const totals = [0, 1, 99999, 500000, 12345678];
    const values = [-1e9, -1, 0, 0.5, 50, 100, 101, 1e6, 1e12, NaN, Infinity];
    for (const total of totals) {
      for (const value of values) {
        for (const type of ['fixed', 'percent'] as const) {
          const amount = computeBillDiscountAmount(total, value, type);
          expect(amount).toBeGreaterThanOrEqual(0);
          expect(amount).toBeLessThanOrEqual(total);
        }
      }
    }
  });
});
