// Một chỗ cộng doanh thu ngày từ chứng từ. Khớp calcOrderRevenue:
//   đơn bán = tổng tiền hàng − giảm giá hóa đơn
//   đơn trả = −tổng tiền hàng
// Không đọc cột tổng của báo cáo KiotViet.

export interface DayRevenueParts {
  gross: number;
  discount: number;
  returns: number;
  other: number;
}

export const emptyDayRevenue = (): DayRevenueParts => ({
  gross: 0,
  discount: 0,
  returns: 0,
  other: 0,
});

export interface RevenueOrderInput {
  totalAmount?: number | null;
  discount?: number | null;
  finalAmount?: number | null;
  isReturn?: boolean | null;
  status?: string | null;
}

/** Bỏ đơn hủy. status null (dòng cũ) vẫn tính. */
export const addOrderToDayRevenue = (day: DayRevenueParts, order: RevenueOrderInput): void => {
  if (order.status === 'cancelled') return;
  const total = Math.abs(Number(order.totalAmount) || 0);
  if (order.isReturn) {
    day.returns += total;
    return;
  }
  const finalAmount = Number(order.finalAmount) || 0;
  const discount =
    order.discount != null ? Math.abs(Number(order.discount)) : Math.max(0, total - finalAmount);
  const net = total - discount;
  day.gross += total;
  day.discount += discount;
  day.other += Math.max(0, finalAmount - net);
};

export const netFromDay = (day: DayRevenueParts): number => day.gross - day.discount - day.returns;
