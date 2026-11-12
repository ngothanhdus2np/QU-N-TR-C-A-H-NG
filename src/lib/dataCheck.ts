/**
 * Kiểm tra độ tin cậy số liệu bán hàng theo tháng (DATA-CHECK-01) — trang Cài đặt › Dữ liệu › Kiểm tra số liệu.
 *
 * App giữ số bán hàng ở hai nơi:
 *  - TỪNG HÓA ĐƠN (bảng pos_orders) — 6 ô trang Tổng quan tính từ đây;
 *  - BẢNG DOANH THU THEO NGÀY (bảng revenue_records, nhập từ báo cáo KiotViet) — trang Doanh thu cửa hàng, biểu đồ đọc từ đây.
 * File này so hai nơi đó với nhau, so với số KiotViet người dùng nhập, và so với số đã "niêm phong" lần trước
 * để biết một tháng đã kiểm tra có bị thay đổi về sau hay không.
 *
 * Chỉ tính toán thuần (không đọc DB) để test được. Công thức ghi ở docs/business-knowledge/FORMULAS.md mục 26.
 */

/** Số của một tháng tính từ từng hóa đơn (cùng hàm `figuresFromOrders` với trang Tổng quan). */
export interface OrderTotals {
  /** Doanh thu bán hàng trước khi trừ trả hàng. */
  revenue: number;
  returns: number;
  /** Doanh thu thuần = revenue − returns. */
  net: number;
  /** Số hóa đơn bán (không tính phiếu trả). */
  orders: number;
}

/** Số của một tháng cộng từ bảng doanh thu theo ngày. */
export interface RecordTotals {
  /** Σ cột "Doanh thu thuần" — con số trang Doanh thu cửa hàng hiển thị. */
  net: number;
  /** Σ (tổng tiền hàng − giảm giá). */
  revenue: number;
  returns: number;
  /** Σ (tổng tiền hàng − giảm giá − giá trị trả) − Σ doanh thu thuần. Khác 0 = hai cách cộng trong chính bảng này ra số khác nhau. */
  formulaGap: number;
  /** Số dòng (ngày) có trong tháng. */
  days: number;
}

/** Số đã chốt lúc niêm phong. */
export interface SealRow {
  month: string;
  ordersNet: number | null;
  ordersCount: number | null;
  recordsNet: number | null;
  /** Số doanh thu thuần của KiotViet do người dùng nhập lúc niêm phong (không bắt buộc). */
  kiotvietNet: number | null;
  sealedBy: string | null;
  sealedAt: string;
}

export type SourcesState = 'match' | 'mismatch' | 'only-orders' | 'only-records' | 'none';
export type SealState = 'none' | 'sealed' | 'changed';

export interface SealChange {
  field: 'ordersNet' | 'ordersCount' | 'recordsNet';
  label: string;
  before: number | null;
  after: number | null;
  /** after − before (coi null là 0). */
  diff: number;
}

export interface MonthCheck {
  month: string;
  /** "Tháng 10/2026". */
  label: string;
  /** Tháng đang chạy: số còn đổi mỗi ngày nên không niêm phong được. */
  partial: boolean;
  orders: OrderTotals | null;
  records: RecordTotals | null;
  sourcesState: SourcesState;
  /** Hóa đơn − bảng theo ngày (doanh thu thuần); null khi thiếu một trong hai. */
  sourcesDiff: number | null;
  /** Bảng tổng theo ngày mà ô Tổng quan đọc cho kỳ dài (sales_day_summary) − hóa đơn; null khi không so được. */
  summaryDiff: number | null;
  seal: SealRow | null;
  sealState: SealState;
  sealChanges: SealChange[];
}

export interface YearSummary {
  months: number;
  match: number;
  mismatch: number;
  oneSource: number;
  none: number;
  sealed: number;
  changed: number;
  /** Bảng tổng mà ô Tổng quan đọc lệch với hóa đơn ở bấy nhiêu tháng. */
  summaryMismatch: number;
}

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const pad2 = (n: number) => String(n).padStart(2, '0');
const round = (n: number) => Math.round(n);

/** Giờ Việt Nam (UTC+7) → 'YYYY-MM-DD'. */
export const vnTodayKey = (now: number = Date.now()) => new Date(now + 7 * 3600_000).toISOString().slice(0, 10);

export const monthLabel = (month: string) => `Tháng ${Number(month.slice(5, 7))}/${month.slice(0, 4)}`;

/** Ngày đầu và ngày cuối của tháng 'YYYY-MM'. */
export const monthRange = (month: string): { start: string; end: string } => {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${pad2(last)}` };
};

/** Các tháng của năm cần kiểm tra — năm hiện tại chỉ tới tháng này, năm tương lai thì rỗng. */
export const monthsOfYear = (year: number, todayKey: string): string[] => {
  const curYear = Number(todayKey.slice(0, 4));
  const curMonth = Number(todayKey.slice(5, 7));
  if (year > curYear) return [];
  const lastMonth = year === curYear ? curMonth : 12;
  return Array.from({ length: lastMonth }, (_, i) => `${year}-${pad2(i + 1)}`);
};

/** Tháng đã kết thúc hẳn (trước tháng hiện tại) mới niêm phong được. */
export const isMonthClosed = (month: string, todayKey: string) => month < todayKey.slice(0, 7);

const SEAL_FIELDS: { field: SealChange['field']; label: string }[] = [
  { field: 'ordersNet', label: 'Doanh thu thuần tính từ hóa đơn' },
  { field: 'ordersCount', label: 'Số hóa đơn' },
  { field: 'recordsNet', label: 'Doanh thu thuần ở bảng theo ngày' },
];

/** So số hiện tại với số đã niêm phong. Lệch từ 1 đồng (hoặc 1 hóa đơn) trở lên là "đã thay đổi". */
export function diffAgainstSeal(seal: SealRow, orders: OrderTotals | null, records: RecordTotals | null): SealChange[] {
  const current: Record<SealChange['field'], number | null> = {
    ordersNet: orders ? round(orders.net) : null,
    ordersCount: orders ? orders.orders : null,
    recordsNet: records ? round(records.net) : null,
  };
  const out: SealChange[] = [];
  for (const { field, label } of SEAL_FIELDS) {
    const before = seal[field] === null ? null : round(seal[field] as number);
    const after = current[field];
    if (before === after) continue;
    out.push({ field, label, before, after, diff: (after ?? 0) - (before ?? 0) });
  }
  return out;
}

export function buildMonthCheck(input: {
  month: string;
  todayKey: string;
  orders: OrderTotals | null;
  records: RecordTotals | null;
  /** Doanh thu thuần cộng từ bảng tổng theo ngày; null = bảng chưa sẵn sàng hoặc tháng chưa kết thúc. */
  summaryNet: number | null;
  seal: SealRow | null;
}): MonthCheck {
  const { month, todayKey, orders, records, summaryNet, seal } = input;
  let sourcesState: SourcesState;
  let sourcesDiff: number | null = null;
  if (orders && records) {
    sourcesDiff = round(orders.net) - round(records.net);
    sourcesState = sourcesDiff === 0 ? 'match' : 'mismatch';
  } else if (orders) sourcesState = 'only-orders';
  else if (records) sourcesState = 'only-records';
  else sourcesState = 'none';

  const sealChanges = seal ? diffAgainstSeal(seal, orders, records) : [];
  return {
    month,
    label: monthLabel(month),
    partial: !isMonthClosed(month, todayKey),
    orders,
    records,
    sourcesState,
    sourcesDiff,
    summaryDiff: summaryNet === null || !orders ? null : round(summaryNet) - round(orders.net),
    seal,
    sealState: !seal ? 'none' : sealChanges.length > 0 ? 'changed' : 'sealed',
    sealChanges,
  };
}

export function summarizeYear(rows: MonthCheck[]): YearSummary {
  const s: YearSummary = { months: rows.length, match: 0, mismatch: 0, oneSource: 0, none: 0, sealed: 0, changed: 0, summaryMismatch: 0 };
  for (const r of rows) {
    if (r.sourcesState === 'match') s.match++;
    else if (r.sourcesState === 'mismatch') s.mismatch++;
    else if (r.sourcesState === 'none') s.none++;
    else s.oneSource++;
    if (r.sealState === 'sealed') s.sealed++;
    if (r.sealState === 'changed') s.changed++;
    if (r.summaryDiff !== null && r.summaryDiff !== 0) s.summaryMismatch++;
  }
  return s;
}

/** Cộng các dòng bảng doanh thu theo ngày (đã đọc từ DB, tên cột gốc) thành số từng tháng. */
export function recordTotalsByMonth(
  rows: { date?: unknown; total_gross_revenue?: unknown; discount?: unknown; returns_value?: unknown; net_revenue?: unknown }[]
): Map<string, RecordTotals> {
  const out = new Map<string, RecordTotals>();
  for (const r of rows) {
    const month = String(r.date ?? '').slice(0, 7);
    if (!MONTH_RE.test(month)) continue;
    const gross = Number(r.total_gross_revenue) || 0;
    const discount = Number(r.discount) || 0;
    const returns = Number(r.returns_value) || 0;
    const net = Number(r.net_revenue) || 0;
    const t = out.get(month) ?? { net: 0, revenue: 0, returns: 0, formulaGap: 0, days: 0 };
    t.net += net;
    t.revenue += gross - discount;
    t.returns += returns;
    t.formulaGap += gross - discount - returns - net;
    t.days += 1;
    out.set(month, t);
  }
  for (const t of out.values()) t.formulaGap = round(t.formulaGap);
  return out;
}

/** Số tiền KiotViet người dùng gõ ("410.200.000", "410,200,000 đ", "410200000") → số đồng; không đọc được → null. */
export function parseMoneyInput(text: string): number | null {
  const digits = String(text ?? '').replace(/[^\d-]/g, '');
  if (!digits || digits === '-') return null;
  const n = Number(digits);
  return Number.isFinite(n) ? n : null;
}

/** Số đồng đầy đủ, có dấu chấm ngăn nghìn — đối chiếu cần chính xác tới từng đồng nên không rút gọn "triệu". */
export const formatDong = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(Math.round(n)).toLocaleString('vi-VN')}`;
export const formatDiff = (n: number) => (n === 0 ? '0' : `${n > 0 ? '+' : '−'}${Math.abs(Math.round(n)).toLocaleString('vi-VN')}`);
