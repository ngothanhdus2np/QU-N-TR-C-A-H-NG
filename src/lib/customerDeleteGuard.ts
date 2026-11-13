/**
 * Quy tắc "khách nào được xóa" — dùng chung cho giao diện trang Khách hàng.
 *
 * Khách còn nợ hoặc đã có đơn KHÔNG được xóa: xóa khách kéo theo xóa toàn bộ lịch sử công
 * nợ của khách đó (customer_debt_history ON DELETE CASCADE) và làm đơn cũ mồ côi (mất tên
 * khách khi đối soát). Muốn ẩn khách khỏi danh sách thì dùng "Ngừng hoạt động".
 *
 * Đây chỉ là lớp chặn sớm ở giao diện (dựa trên số liệu đã tải). Lớp chặn thật nằm ở máy
 * chủ: routes/data.ts → findCustomerDeleteBlock (không tin giao diện).
 */

/** Số liệu tổng hợp của 1 khách (khớp CustomerStatRow của /api/data/customer-stats). */
export interface CustomerDeleteStats {
  sold: number;
  returned: number;
  debt: number;
  lastTransactionDate: string | null;
}

export interface CustomerDeleteCandidate {
  id: string;
  name?: string;
  debtAmount?: number;
}

export type CustomerDeleteBlock = 'debt' | 'orders';

/**
 * Trả về lý do KHÔNG được xóa, hoặc null nếu được xóa.
 * Ưu tiên báo "còn nợ" trước vì đó là lý do người dùng cần biết nhất.
 */
export function getCustomerDeleteBlock(
  customer: CustomerDeleteCandidate,
  stats?: CustomerDeleteStats | null,
  hasDebtHistory = false
): CustomerDeleteBlock | null {
  const debt = Math.max(Number(stats?.debt) || 0, Number(customer.debtAmount) || 0);
  if (debt > 0) return 'debt';

  const hasOrders =
    (Number(stats?.sold) || 0) !== 0 ||
    (Number(stats?.returned) || 0) !== 0 ||
    Boolean(stats?.lastTransactionDate);
  // Có lịch sử công nợ (kể cả đã trả hết) nghĩa là khách từng phát sinh giao dịch.
  if (hasOrders || hasDebtHistory) return 'orders';

  return null;
}

export function customerDeleteBlockMessage(block: CustomerDeleteBlock): string {
  return block === 'debt'
    ? 'Khách này còn nợ nên không xóa được. Hãy thu hết nợ trước, hoặc bấm "Ngừng hoạt động" để ẩn khách.'
    : 'Khách này đã có đơn hàng nên không xóa được (xóa sẽ mất lịch sử mua hàng và công nợ). Hãy bấm "Ngừng hoạt động" để ẩn khách.';
}

/** Tách danh sách chọn xóa thành nhóm xóa được và nhóm phải giữ lại. */
export function splitDeletableCustomers<T extends CustomerDeleteCandidate>(
  customers: T[],
  statsById: Map<string, CustomerDeleteStats>,
  debtHistoryCustomerIds: Set<string> = new Set()
): { deletable: T[]; blocked: T[] } {
  const deletable: T[] = [];
  const blocked: T[] = [];
  for (const c of customers) {
    const block = getCustomerDeleteBlock(c, statsById.get(c.id), debtHistoryCustomerIds.has(c.id));
    (block ? blocked : deletable).push(c);
  }
  return { deletable, blocked };
}
