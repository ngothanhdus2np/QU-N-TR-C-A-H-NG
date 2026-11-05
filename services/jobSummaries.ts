/**
 * Quy tắc "kết quả một nhịp chạy → ghi sổ sự kiện thế nào" cho từng việc chạy ngầm (SYSTEM-MAP-01).
 * Tách thành hàm thuần để có test: đây là chỗ quyết định đèn xanh hay không, sai ở đây = đèn xanh giả.
 */
import type { RunSummary } from './systemEvents';

export function summarizeFbAutopost(r: { posted: number; failed: number; errors: string[]; systemError?: string }): RunSummary {
  if (r.systemError) return { status: 'error', message: `Lỗi hệ thống khi đăng bài: ${r.systemError}` };
  if (r.failed > 0) {
    return { status: 'error', message: `Đăng Facebook thất bại ${r.failed} bài: ${r.errors[0]}`, detail: { errors: r.errors } };
  }
  return { status: 'ok', work: r.posted > 0, message: r.posted > 0 ? `Đã đăng ${r.posted} bài` : null };
}

/** Trạng thái đèn "Bot Shopee": một bot im = vàng, tất cả im = đỏ. */
export function botServiceStatus(botErrors: string[], botCount: number): { status: 'ok' | 'warn' | 'error'; message: string | null } {
  const down = botErrors.length;
  return {
    status: down >= botCount ? 'error' : down > 0 ? 'warn' : 'ok',
    message: down > 0 ? botErrors.join('; ') : null,
  };
}

export function summarizeOutSync(
  r: { inserted: number; updated: number; botErrors: string[] },
  botCount: number
): RunSummary {
  if (r.botErrors.length >= botCount) {
    return { status: 'error', message: `Không lấy được đơn từ bot nào. ${r.botErrors.join('; ')}` };
  }
  return { status: 'ok', work: r.inserted > 0 || r.updated > 0, message: `+${r.inserted} mới, ${r.updated} cập nhật` };
}

/** `r === null` = nhịp trước còn đang chạy, bị bỏ qua → không ghi gì. */
export function summarizeInventorySummary(
  r: { snapshot?: unknown; recomputed?: unknown } | null,
  warnings: string[]
): RunSummary | null {
  if (r === null) return null;
  if (warnings.length > 0) return { status: 'warn', message: warnings[0], detail: { warnings } };
  return { status: 'ok', work: !!(r.snapshot || r.recomputed) };
}

export function summarizeSalesDay(r: { backfilledMonths?: number; rebuilt?: unknown } | null): RunSummary | null {
  if (r === null) return null; // đang chạy nhịp trước
  return { status: 'ok', work: !!(r.backfilledMonths || r.rebuilt) };
}

export function summarizeAdsSpend(
  r: { updatedDays: number; updatedOrders: number; transactionsSaved: number; errors: string[] },
  botCount: number
): RunSummary {
  if (r.updatedDays === 0 && r.errors.length >= botCount) {
    return { status: 'error', message: `Không lấy được dữ liệu quảng cáo. ${r.errors.join('; ')}` };
  }
  return r.errors.length > 0
    ? { status: 'warn', message: r.errors.join('; ') }
    : { status: 'ok', work: r.updatedOrders > 0 || r.transactionsSaved > 0 };
}
