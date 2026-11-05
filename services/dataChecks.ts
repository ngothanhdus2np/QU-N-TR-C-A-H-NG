/**
 * Kiểm tra số liệu (SYSTEM-MAP giai đoạn 1) — CHỈ ĐỌC, không bao giờ sửa dữ liệu.
 * Hàm thuần ở đây có test; phần truy vấn DB nằm ở services/dataCheckJob.ts.
 *
 * CHẾ ĐỘ XEM THỬ: mọi phép kiểm tra bắt đầu với alert=false. Kết quả chỉ ghi vào sổ + hiện trên trang
 * Sơ đồ hệ thống, KHÔNG làm đèn vàng/Zalo, cho tới khi chủ xem kết quả thật và duyệt bật (ALERT_CHECK_IDS).
 * Lý do: công thức của vài phép (C1, C2, C3, C4) chưa được đối chiếu với dữ liệu thật → có thể báo giả.
 */
import type { RunSummary } from './systemEvents';

/** Mã phép kiểm tra đã được chủ duyệt cho phép làm đèn vàng. Để trống = tất cả ở chế độ xem thử. */
export const ALERT_CHECK_IDS = new Set<string>();

export const SAMPLE_LIMIT = 8;

export interface Finding {
  id: string;
  title: string;
  /** Số mục bị lệch */
  count: number;
  /** Vài ví dụ (mã đơn, ngày…) để chủ tự kiểm */
  samples: string[];
  /** Mức chắc chắn của công thức kiểm tra */
  certainty: 'chắc chắn' | 'ước đoán';
  alert: boolean;
}

export interface CheckOrder {
  id: string;
  order_code?: string | null;
  date?: string | null;
  status?: string | null;
  is_return?: boolean | null;
  total_amount?: number | string | null;
  items?: unknown;
}

function makeFinding(id: string, title: string, certainty: Finding['certainty'], all: string[]): Finding {
  return { id, title, count: all.length, samples: all.slice(0, SAMPLE_LIMIT), certainty, alert: ALERT_CHECK_IDS.has(id) };
}

/** Ngày theo giờ Việt Nam dạng YYYY-MM-DD, từ chuỗi ngày của đơn (đã là ngày thuần hoặc ISO). */
export function vnDateKey(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return null;
  return new Date(t + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/** C5 — Đơn "đã hủy" nhưng phiếu kho của nó vẫn còn hiệu lực (kho bị trừ mà không được hoàn). */
export function checkCancelledStillDeducted(
  cancelledOrders: CheckOrder[],
  txs: { reference_id?: string | null; status?: string | null }[]
): Finding {
  const active = new Set<string>();
  for (const t of txs) {
    if (t.reference_id && (t.status ?? '') !== 'cancelled') active.add(String(t.reference_id));
  }
  const bad = cancelledOrders.filter(o => active.has(o.id)).map(o => o.order_code || o.id);
  return makeFinding('C5', 'Đơn đã hủy nhưng kho vẫn bị trừ', 'ước đoán', bad);
}

/** C3 — Tổng tiền đơn khác tổng các dòng hàng (lệch quá 1 đồng). */
export function checkOrderTotals(orders: CheckOrder[]): Finding {
  const bad: string[] = [];
  for (const o of orders) {
    if (o.is_return || (o.status ?? '') === 'cancelled') continue;
    if (!Array.isArray(o.items) || o.items.length === 0) continue;
    const lines = (o.items as { total?: unknown; price?: unknown; quantity?: unknown }[]).reduce((sum, i) => {
      const line = i.total != null ? Number(i.total) : Number(i.price) * Number(i.quantity);
      return sum + (Number.isFinite(line) ? line : 0);
    }, 0);
    const total = Number(o.total_amount ?? 0);
    if (Math.abs(lines - total) > 1) bad.push(`${o.order_code || o.id} (đơn ${total}, dòng hàng ${lines})`);
  }
  return makeFinding('C3', 'Tổng tiền đơn khác tổng các dòng hàng', 'ước đoán', bad);
}

/** C1 — Doanh thu ngày đã lưu khác tổng các đơn trong ngày. Bỏ ngày đầu của cửa sổ (có thể thiếu đơn). */
export function checkRevenueVsOrders(
  orders: CheckOrder[],
  revenueRows: { date: string; total_gross_revenue: number | string | null }[],
  windowStartKey: string
): Finding {
  const byDay = new Map<string, number>();
  for (const o of orders) {
    if (o.is_return || (o.status ?? '') === 'cancelled') continue;
    const k = vnDateKey(o.date);
    if (!k || k <= windowStartKey) continue;
    byDay.set(k, (byDay.get(k) ?? 0) + Number(o.total_amount ?? 0));
  }
  const stored = new Map<string, number>();
  for (const r of revenueRows) stored.set(String(r.date).slice(0, 10), Number(r.total_gross_revenue ?? 0));
  const bad: string[] = [];
  for (const [day, sum] of byDay) {
    const s = stored.get(day) ?? 0;
    const tol = Math.max(1000, Math.abs(sum) * 0.005);
    if (Math.abs(s - sum) > tol) bad.push(`${day}: đã lưu ${s}, tổng đơn ${sum}`);
  }
  bad.sort();
  return makeFinding('C1', 'Doanh thu ngày đã lưu khác tổng đơn trong ngày', 'ước đoán', bad);
}

/** C2 — Sản phẩm có tồn kho âm. */
export function checkNegativeStock(products: { name?: string | null; sku?: string | null; stock?: number | string | null }[]): Finding {
  const bad = products.filter(p => Number(p.stock ?? 0) < 0).map(p => `${p.sku || p.name || '?'} (${p.stock})`);
  return makeFinding('C2', 'Sản phẩm có tồn kho âm', 'chắc chắn', bad);
}

/** C4 — Phiếu trả/đổi không có phiếu kho nào đi kèm. */
export function checkReturnsWithoutStock(
  returnOrders: CheckOrder[],
  txs: { reference_id?: string | null }[]
): Finding {
  const has = new Set(txs.map(t => (t.reference_id ? String(t.reference_id) : '')).filter(Boolean));
  const bad = returnOrders.filter(o => (o.status ?? '') !== 'cancelled' && !has.has(o.id)).map(o => o.order_code || o.id);
  return makeFinding('C4', 'Phiếu trả/đổi không có phiếu kho đi kèm', 'ước đoán', bad);
}

/** Giờ chạy: khoảng 02:00 giờ Việt Nam, mỗi ngày một lần. Trả về khóa ngày nếu tới lúc chạy. */
export function dueDataCheckKey(now: Date, lastRunKey: string | null): string | null {
  const vn = new Date(now.getTime() + 7 * 3600 * 1000);
  if (vn.getUTCHours() !== 2) return null;
  const key = vn.toISOString().slice(0, 10);
  return key === lastRunKey ? null : key;
}

export interface DataCheckResult {
  findings: Finding[];
  scannedOrders: number;
  /** Đã chạm giới hạn số dòng đọc → kết quả chỉ phủ phần mới nhất */
  truncated: boolean;
}

export function summarizeDataChecks(r: DataCheckResult): RunSummary {
  const alerting = r.findings.filter(f => f.alert && f.count > 0);
  const toView = r.findings.filter(f => f.count > 0);
  const detail = { scannedOrders: r.scannedOrders, truncated: r.truncated, findings: r.findings };
  if (alerting.length > 0) {
    return { status: 'warn', message: `Số liệu lệch: ${alerting.map(f => `${f.title} (${f.count})`).join('; ')}`, detail, work: true };
  }
  const msg = toView.length > 0
    ? `Đã kiểm tra ${r.scannedOrders} đơn. ${toView.length} mục cần xem (chế độ xem thử, chưa báo): ${toView.map(f => `${f.id}=${f.count}`).join(', ')}`
    : `Đã kiểm tra ${r.scannedOrders} đơn, chưa thấy lệch`;
  return { status: 'ok', message: msg, detail, work: true };
}
