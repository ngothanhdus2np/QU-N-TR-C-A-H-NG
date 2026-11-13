/**
 * Giảm giá cả hóa đơn ở màn Bán hàng (POS) — quy tắc giới hạn dùng chung cho ô nhập và
 * phép tính tổng.
 *
 * Trước đây ô nhập nhận mọi số: gõ 150% thì tiền giảm vượt tiền hàng (ăn lẹm sang phí khác),
 * gõ số âm thì hóa đơn bị CỘNG thêm tiền mà không ai hay. Quy tắc:
 *   - Không âm, không phải số vô nghĩa (NaN/Infinity) → coi là 0.
 *   - Kiểu %: tối đa 100.
 *   - Kiểu tiền (VNĐ): tối đa bằng tiền hàng.
 *   - Số tiền giảm tính ra luôn nằm trong [0, tiền hàng].
 *
 * Giảm giá từng món đã có giới hạn riêng ở POSComputer.updateItemDiscount.
 * Công thức: docs/business-knowledge/FORMULAS.md (mục giảm giá hóa đơn POS).
 */

export type BillDiscountType = 'fixed' | 'percent';

export const MAX_BILL_DISCOUNT_PERCENT = 100;

const toNonNegativeFinite = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * Chuẩn hóa giá trị người dùng gõ vào ô giảm giá hóa đơn.
 * Kiểu tiền chỉ bị chặn trên theo tiền hàng khi giỏ đã có hàng (tiền hàng > 0) — giỏ trống thì
 * chưa có mốc để so, phép tính tổng (computeBillDiscountAmount) sẽ chặn sau.
 */
export function sanitizeBillDiscountValue(
  value: unknown,
  type: BillDiscountType,
  totalBeforeDiscount: number
): number {
  const clean = toNonNegativeFinite(value);
  if (type === 'percent') return Math.min(MAX_BILL_DISCOUNT_PERCENT, clean);
  const total = toNonNegativeFinite(totalBeforeDiscount);
  return total > 0 ? Math.min(total, clean) : clean;
}

/** Số tiền giảm thực tế của hóa đơn — luôn nằm trong [0, tiền hàng]. */
export function computeBillDiscountAmount(
  totalBeforeDiscount: number,
  value: unknown,
  type: BillDiscountType
): number {
  const total = toNonNegativeFinite(totalBeforeDiscount);
  const clean = toNonNegativeFinite(value);
  const amount =
    type === 'percent'
      ? Math.round((total * Math.min(MAX_BILL_DISCOUNT_PERCENT, clean)) / 100)
      : clean;
  return Math.min(total, amount);
}
