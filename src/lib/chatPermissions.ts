/**
 * Phân quyền khung chat (CHAT-COMPARE-01) — dùng chung cho máy chủ (routes/ai.ts) và trình duyệt (ChatInterface).
 * Chỉ tài khoản CHỦ được hỏi về tiền (doanh thu, lợi nhuận, chi phí, lương, công nợ).
 * Tài khoản khác chỉ nhận hai công cụ tra hàng hóa.
 */
export const STAFF_TOOL_NAMES: readonly string[] = ['get_inventory_alerts', 'get_product_details'];

export const isOwnerRole = (role: string | null | undefined) => String(role ?? '').toLowerCase() === 'owner';
