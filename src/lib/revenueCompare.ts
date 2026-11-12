/**
 * So sánh doanh thu giữa các kỳ cho khung chat (CHAT-COMPARE-01).
 *
 * Nguyên tắc: AI KHÔNG tự tính. File này (1) dựng các kỳ cần so — dùng đúng cách chọn kỳ của trang Tổng quan
 * (`classifyPeriod` + `buildCompareRanges`), (2) nhận số do máy chủ tính (`/api/overview/sales-figures`, cùng hàm
 * `figuresFromOrders` với Tổng quan), (3) tính chênh lệch + % và viết sẵn câu trả lời. AI chỉ chuyển lời.
 *
 * Công thức ghi ở docs/business-knowledge/FORMULAS.md mục 25.
 */
import { addDaysKey, classifyPeriod, diffDays } from './periods';
import { buildCompareRanges, deltaPct, type SalesFigures } from './todayMetrics';

export interface RevenueCompareArgs {
  /** Ngày đầu kỳ đang hỏi (YYYY-MM-DD). */
  startDate?: unknown;
  /** Ngày cuối kỳ đang hỏi (YYYY-MM-DD) — ngày cuối tự nhiên của kỳ, kể cả khi chưa tới. */
  endDate?: unknown;
  /** Kỳ muốn so (tự chọn). Bỏ trống → kỳ liền trước + cùng kỳ 1, 2, 3 năm trước. */
  compareStartDate?: unknown;
  compareEndDate?: unknown;
}

export interface CompareLeg {
  key: string;
  label: string;
  start: string;
  end: string;
}

export interface RevenueComparePlan {
  current: CompareLeg;
  compares: CompareLeg[];
  /** Có khi kỳ đang hỏi chưa hết: chỉ tính đến hôm nay và cắt kỳ kia cho cùng số ngày. */
  note: string | null;
}

export type MetricKey = 'net' | 'revenue' | 'profit';
export type Direction = 'tăng' | 'giảm' | 'không đổi';

export interface MetricCompare {
  current: number;
  previous: number;
  /** current − previous (đồng). */
  delta: number;
  /** % thay đổi, làm tròn 1 chữ số; null khi kỳ kia bằng 0 hoặc âm (không chia được). */
  pct: number | null;
  direction: Direction;
  /** Câu trả lời viết sẵn — AI dùng nguyên văn. */
  sentence: string;
}

export interface RevenueCompareRow {
  label: string;
  start: string;
  end: string;
  hasData: boolean;
  /** Doanh thu thuần (mặc định khi người dùng chỉ nói "doanh thu"). */
  net?: MetricCompare;
  /** Doanh thu bán hàng trước khi trừ trả hàng. */
  revenue?: MetricCompare;
  /** Lợi nhuận gộp; không có khi một trong hai kỳ thiếu giá vốn. */
  profit?: MetricCompare;
  sentence?: string;
}

export interface RevenueCompareResult {
  ok: boolean;
  /** Lý do không trả lời được (kỳ sai, chưa có số liệu). */
  message?: string;
  current?: CompareLeg & { net: number; revenue: number; returns: number; profit: number | null; orders: number | null };
  note?: string | null;
  comparisons?: RevenueCompareRow[];
}

/** Khớp giới hạn MAX_RANGE_DAYS của routes/salesFigures.ts. */
export const MAX_COMPARE_DAYS = 400;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (v: unknown): v is string => typeof v === 'string' && DATE_RE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

const dm = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;
const dmy = (key: string) => `${dm(key)}/${key.slice(0, 4)}`;
/** "01/11 – 12/11/2026" (cùng năm) · "28/12/2025 – 03/01/2026" (khác năm) · "12/11/2026" (một ngày). */
export const rangeLabel = (start: string, end: string) =>
  start === end ? dmy(start) : start.slice(0, 4) === end.slice(0, 4) ? `${dm(start)} – ${dmy(end)}` : `${dmy(start)} – ${dmy(end)}`;

/** Giờ Việt Nam (UTC+7) → 'YYYY-MM-DD'. */
export const vietnamTodayKey = (now: number = Date.now()) => new Date(now + 7 * 3600_000).toISOString().slice(0, 10);

/**
 * Dựng kỳ đang hỏi + các kỳ để so.
 * - Kỳ chưa hết (ngày cuối ở tương lai) → chỉ tính đến hôm nay; kỳ kia cắt cho cùng số ngày.
 * - Không nêu kỳ so → kỳ liền trước + cùng kỳ 1, 2, 3 năm trước (y như 6 ô trang Tổng quan).
 */
export function planRevenueCompare(args: RevenueCompareArgs, todayKey: string): RevenueComparePlan | { error: string } {
  if (!isDate(args.startDate) || !isDate(args.endDate)) return { error: 'Thiếu hoặc sai ngày của kỳ cần hỏi (cần dạng YYYY-MM-DD).' };
  let start = args.startDate;
  let end = args.endDate;
  if (end < start) [start, end] = [end, start];
  if (start > todayKey) return { error: `Kỳ ${rangeLabel(start, end)} chưa bắt đầu nên chưa có doanh thu.` };
  if (diffDays(start, end) + 1 > MAX_COMPARE_DAYS) return { error: 'Kỳ dài quá 400 ngày — hãy hỏi theo từng năm, quý hoặc tháng.' };

  const cutoff = end > todayKey ? todayKey : end;
  const partial = cutoff < end;
  const period = classifyPeriod(start, end, todayKey);
  const current: CompareLeg = { key: 'cur', label: rangeLabel(start, cutoff), start, end: cutoff };
  const offset = diffDays(start, cutoff);

  let compares: CompareLeg[];
  const hasCustom = args.compareStartDate !== undefined || args.compareEndDate !== undefined;
  if (hasCustom) {
    if (!isDate(args.compareStartDate) || !isDate(args.compareEndDate)) return { error: 'Thiếu hoặc sai ngày của kỳ muốn so (cần dạng YYYY-MM-DD).' };
    let cs = args.compareStartDate;
    let ce = args.compareEndDate;
    if (ce < cs) [cs, ce] = [ce, cs];
    if (cs > todayKey) return { error: `Kỳ ${rangeLabel(cs, ce)} chưa bắt đầu nên không so được.` };
    if (ce > todayKey) ce = todayKey;
    if (diffDays(cs, ce) + 1 > MAX_COMPARE_DAYS) return { error: 'Kỳ muốn so dài quá 400 ngày — hãy hỏi theo từng năm, quý hoặc tháng.' };
    // Kỳ đang hỏi chưa hết → cắt kỳ kia cho cùng số ngày, nếu không lúc nào cũng ra "giảm".
    if (partial) {
      const cut = addDaysKey(cs, offset);
      if (cut < ce) ce = cut;
    }
    compares = [{ key: 'custom', label: rangeLabel(cs, ce), start: cs, end: ce }];
  } else {
    compares = buildCompareRanges(period, cutoff, todayKey).map(r => ({
      key: r.key,
      label: `${r.label} (${rangeLabel(r.start, r.end)})`,
      start: r.start,
      end: r.end,
    }));
  }

  const note = partial
    ? `Kỳ đang hỏi chưa hết: chỉ tính đến ${dmy(cutoff)} và so với cùng số ngày của kỳ kia.`
    : null;
  return { current, compares, note };
}

/** Tiền đọc cho dễ: 410,2 triệu · 1,25 tỷ · 850.000 đ. */
export const formatMoneyVi = (amount: number): string => {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '−' : '';
  const dec = (n: number, digits: number) => n.toFixed(digits).replace('.', ',');
  if (abs >= 1e9) return `${sign}${dec(abs / 1e9, 2)} tỷ`;
  if (abs >= 1e6) return `${sign}${dec(abs / 1e6, 1)} triệu`;
  return `${sign}${Math.round(abs).toLocaleString('vi-VN')} đ`;
};

const lcFirst = (text: string) => text.charAt(0).toLocaleLowerCase('vi-VN') + text.slice(1);

const METRIC_NAME: Record<MetricKey, string> = { net: 'Doanh thu thuần', revenue: 'Doanh thu', profit: 'Lợi nhuận' };

const compareMetric = (metric: MetricKey, current: number, previous: number, curLabel: string, cmpLabel: string): MetricCompare => {
  const delta = current - previous;
  const raw = deltaPct(current, previous);
  const pct = raw === null ? null : Math.round(raw * 10) / 10;
  const direction: Direction = delta > 0 ? 'tăng' : delta < 0 ? 'giảm' : 'không đổi';
  const signed = `${delta > 0 ? '+' : ''}${formatMoneyVi(delta)}`;
  const head = `${METRIC_NAME[metric]} ${curLabel}: ${formatMoneyVi(current)}`;
  const tail = `so với ${lcFirst(cmpLabel)}: ${formatMoneyVi(previous)}`;
  const sentence =
    direction === 'không đổi'
      ? `${head}, không đổi ${tail}.`
      : pct === null
        ? `${head}, ${direction} ${formatMoneyVi(Math.abs(delta))} ${tail} (không tính được % vì kỳ kia bằng 0 hoặc âm).`
        : `${head}, ${direction} ${String(Math.abs(pct)).replace('.', ',')}% (${signed}) ${tail}.`;
  return { current, previous, delta, pct, direction, sentence };
};

/**
 * Ghép số máy chủ trả về (đúng thứ tự: kỳ đang hỏi, rồi từng kỳ so) thành kết quả có sẵn chênh lệch, % và câu trả lời.
 * `figures[i] === null` nghĩa là kỳ đó không có đơn nào trong app.
 */
export function summarizeRevenueCompare(plan: RevenueComparePlan, figures: (SalesFigures | null)[]): RevenueCompareResult {
  const cur = figures[0] ?? null;
  if (!cur) {
    return {
      ok: false,
      message: `Kỳ ${plan.current.label} chưa có số liệu bán hàng trong app (chưa có đơn nào được ghi hoặc nhập cho kỳ này) nên không so sánh được.`,
    };
  }
  const comparisons: RevenueCompareRow[] = plan.compares.map((leg, i) => {
    const f = figures[i + 1] ?? null;
    if (!f) {
      return { label: leg.label, start: leg.start, end: leg.end, hasData: false, sentence: `${leg.label}: app chưa có số liệu bán hàng nên không so được.` };
    }
    const row: RevenueCompareRow = {
      label: leg.label,
      start: leg.start,
      end: leg.end,
      hasData: true,
      net: compareMetric('net', cur.net, f.net, plan.current.label, leg.label),
      revenue: compareMetric('revenue', cur.revenue, f.revenue, plan.current.label, leg.label),
    };
    if (cur.profit !== null && f.profit !== null) row.profit = compareMetric('profit', cur.profit, f.profit, plan.current.label, leg.label);
    return row;
  });
  return {
    ok: true,
    current: { ...plan.current, net: cur.net, revenue: cur.revenue, returns: cur.returns, profit: cur.profit, orders: cur.orders },
    note: plan.note,
    comparisons,
  };
}

/** Chuỗi `ranges=` cho `/api/overview/sales-figures` (kỳ đang hỏi đứng đầu). */
export const rangesParam = (plan: RevenueComparePlan) => [plan.current, ...plan.compares].map(r => `${r.start}_${r.end}`).join(',');
