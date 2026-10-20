import type { POSOrder } from '../types';

/**
 * Cách đọc 1 dòng bảng pos_orders thành đơn hàng của app — DÙNG CHUNG cho trình duyệt (apiService) và máy chủ
 * (routes/salesFigures.ts) để số tính ở 2 nơi luôn khớp nhau.
 */

export const POS_ORDER_BOOTSTRAP_COLUMNS = [
  'id', 'order_code', 'date', 'customer_id', 'customer_name',
  'items', 'total_amount', 'discount', 'final_amount', 'payment_method',
  'staff_id', 'staff_name', 'created_by', 'channel', 'channel_name',
  'price_book_id', 'price_book_name', 'status', 'notes',
  'points_earned', 'is_return', 'refund_amount', 'split_payments', 'cash_received',
  // Liên kết phiếu trả → đơn gốc (migration 025) — guard chống trả trùng cần sau reload
  'original_order_id', 'return_fee', 'return_other_refund',
].join(',');

// AUDIT-008: chỉ dùng is_return (explicit) — bỏ heuristic prefix "TH" / finalAmount<0 để
// NHẤT QUÁN với services/dataMapper.ts (tránh false positive: đơn giảm giá 100%, hoặc mã
// bắt đầu "TH" nhưng là đơn bán). Trước đây 2 đường map lệch nhau → cùng đơn ra doanh thu khác dấu.
const inferIsReturnOrder = (_orderCode: string, _finalAmount: number, explicit?: boolean) =>
  explicit === true;

export const mapPosOrderRow = (o: any): POSOrder => ({
  id: o.id,
  orderCode: o.order_code || o.orderCode || '',
  date: o.date,
  customerId: o.customer_id || o.customerId,
  customerName: o.customer_name || o.customerName,
  items: o.items || [],
  totalAmount: Number(o.total_amount || o.totalAmount || 0),
  discount: Number(o.discount || 0),
  finalAmount: Number(o.final_amount || o.finalAmount || 0),
  paymentMethod: o.payment_method || o.paymentMethod || 'Cash',
  staffId: o.staff_id || o.staffId || '',
  createdBy: o.created_by || o.createdBy || o.staff_id || o.staffId,
  channel: o.channel || 'direct',
  channelName: o.channel_name || o.channelName || 'Bán trực tiếp',
  priceBookId: o.price_book_id || o.priceBookId || undefined,
  priceBookName: o.price_book_name || o.priceBookName || undefined,
  status: o.status || o.orderStatus || 'completed',
  notes: o.notes,
  pointsEarned: Number(o.points_earned || o.pointsEarned || 0),
  isReturn: inferIsReturnOrder(
    o.order_code || o.orderCode || '',
    Number(o.final_amount || o.finalAmount || 0),
    o.is_return ?? o.isReturn
  ),
  refundAmount: Number(o.refund_amount || o.refundAmount || 0),
  cashReceived: (o.cash_received != null || o.cashReceived != null)
    ? Number(o.cash_received ?? o.cashReceived ?? 0)
    : undefined,
  splitPayments: o.split_payments || o.splitPayments || undefined,
  staffName: o.staff_name || o.staffName || undefined,
  originalOrderId: o.original_order_id || o.originalOrderId || undefined,
  returnFee: (o.return_fee != null) ? Number(o.return_fee) : (o.returnFee != null ? Number(o.returnFee) : undefined),
  returnOtherRefund: (o.return_other_refund != null) ? Number(o.return_other_refund) : (o.returnOtherRefund != null ? Number(o.returnOtherRefund) : undefined),
});

