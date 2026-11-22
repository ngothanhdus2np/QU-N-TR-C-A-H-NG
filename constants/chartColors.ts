/**
 * Bảng màu biểu đồ CHUNG — màu theo ý nghĩa, mọi biểu đồ gọi từ đây thay vì tự viết mã màu.
 * (Bộ chuẩn giao diện, 22/11/2026. Hiện mới dùng ở trang xem trước /style-guide;
 *  các biểu đồ cũ sẽ chuyển sang sau khi chủ app duyệt.)
 */
export const CHART_COLORS = {
  /** Tăng, lãi, tốt */
  up: '#10b981',
  /** Giảm, lỗ, xấu — chỉ dùng cho việc xấu thật, không dùng để trang trí */
  down: '#e11d48',
  /** Màu nhấn chủ đạo của app */
  accent: '#6366f1',
  /** Cùng kỳ, mốc so sánh, phần phụ */
  compare: '#94a3b8',
  /** Đường lưới */
  grid: '#e2e8f0',
  /** Chữ trục */
  axis: '#64748b',
} as const;

/** Dãy màu cho biểu đồ nhiều nhóm — dùng đúng thứ tự, không đảo, không thêm màu ngoài dãy. */
export const CHART_SERIES = [
  '#6366f1', // tím chàm
  '#0ea5e9', // xanh trời
  '#10b981', // xanh lá
  '#f59e0b', // vàng cam
  '#8b5cf6', // tím
  '#64748b', // xám xanh
] as const;

export const chartSeriesColor = (index: number): string => CHART_SERIES[index % CHART_SERIES.length];
