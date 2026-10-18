/**
 * Kỳ xem số liệu cho Màn Kinh doanh (BUSINESS-PERIOD-01): ngày / tuần / tháng / quý / năm,
 * tháng âm / năm âm, hoặc khoảng tự chọn.
 *
 * Popup chọn ngày (TimeFilter) chỉ trả về "từ ngày – đến ngày"; file này đoán loại kỳ từ
 * hai ngày đó, tính kỳ liền trước / kỳ sau (nút ‹ ›) và các kỳ để so sánh.
 * Mọi ngày dạng 'YYYY-MM-DD'; tính bằng UTC để không lệch múi giờ.
 */
import {
  lunarMonthRangeOf,
  lunarYearName,
  lunarYearRangeOf,
  sameLunarMonthInYear,
  tetOf,
} from './lunarCalendar';

export type PeriodKind = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'lunarMonth' | 'lunarYear' | 'custom';

export interface Period {
  kind: PeriodKind;
  start: string;
  /** Ngày cuối TỰ NHIÊN của kỳ (vd tháng này → ngày cuối tháng, kể cả ở tương lai). */
  end: string;
  label: string;
  /** Tháng/năm âm của kỳ âm lịch. */
  lunar?: { month: number; year: number; leap: boolean };
}

export interface DateRangeKeys {
  start: string;
  end: string;
}

/* ---------- ngày ---------- */

const pad2 = (n: number) => String(n).padStart(2, '0');
const toUtc = (key: string) => {
  const [y, m, d] = key.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (ms: number) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
};
export const addDaysKey = (key: string, days: number) => fromUtc(toUtc(key) + days * 86_400_000);
export const diffDays = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
export const daysBetweenInclusive = (from: string, to: string) => diffDays(from, to) + 1;
const ymd = (key: string) => key.slice(0, 10).split('-').map(Number) as [number, number, number];
const dim = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const monthEndKey = (y: number, m: number) => `${y}-${pad2(m)}-${pad2(dim(y, m))}`;
/** Thứ trong tuần, 0 = thứ Hai. */
const weekdayMon0 = (key: string) => (new Date(toUtc(key)).getUTCDay() + 6) % 7;
const dm = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;
const dmy = (key: string) => `${dm(key)}/${key.slice(0, 4)}`;
const WEEKDAY = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];

/** Lùi/tiến n năm, ngày 29/2 thành 28/2. */
export const shiftYearsKey = (key: string, years: number) => {
  const [y, m, d] = ymd(key);
  return `${y + years}-${pad2(m)}-${pad2(Math.min(d, dim(y + years, m)))}`;
};

/* ---------- dựng kỳ ---------- */

export const dayPeriod = (key: string, todayKey: string): Period => ({
  kind: 'day',
  start: key,
  end: key,
  label: key === todayKey ? `Hôm nay · ${dmy(key)}` : `${WEEKDAY[weekdayMon0(key)]} ${dmy(key)}`,
});

export const weekPeriod = (anyKey: string): Period => {
  const start = addDaysKey(anyKey, -weekdayMon0(anyKey));
  const end = addDaysKey(start, 6);
  return { kind: 'week', start, end, label: `Tuần ${dm(start)} – ${dmy(end)}` };
};

export const monthPeriod = (y: number, m: number): Period => ({
  kind: 'month',
  start: `${y}-${pad2(m)}-01`,
  end: monthEndKey(y, m),
  label: `Tháng ${m}/${y}`,
});

export const quarterPeriod = (y: number, q: number): Period => ({
  kind: 'quarter',
  start: `${y}-${pad2((q - 1) * 3 + 1)}-01`,
  end: monthEndKey(y, q * 3),
  label: `Quý ${q}/${y}`,
});

export const yearPeriod = (y: number): Period => ({ kind: 'year', start: `${y}-01-01`, end: `${y}-12-31`, label: `Năm ${y}` });

export const lunarMonthPeriod = (anyKey: string): Period => {
  const r = lunarMonthRangeOf(anyKey);
  return {
    kind: 'lunarMonth',
    start: r.start,
    end: r.end,
    label: `Tháng ${r.lunarMonth}${r.leap ? ' nhuận' : ''} âm lịch · ${lunarYearName(r.lunarYear)}`,
    lunar: { month: r.lunarMonth, year: r.lunarYear, leap: r.leap },
  };
};

export const lunarYearPeriod = (anyKey: string): Period => {
  const r = lunarYearRangeOf(anyKey);
  return {
    kind: 'lunarYear',
    start: r.start,
    end: r.end,
    label: `Năm ${lunarYearName(r.lunarYear)} (âm lịch)`,
    lunar: { month: 0, year: r.lunarYear, leap: false },
  };
};

export const customPeriod = (start: string, end: string): Period => ({
  kind: 'custom',
  start,
  end,
  label: start.slice(0, 4) === end.slice(0, 4) ? `${dm(start)} – ${dmy(end)}` : `${dmy(start)} – ${dmy(end)}`,
});

/**
 * Đoán loại kỳ từ "từ ngày – đến ngày". Kỳ đang chạy (đến ngày = hôm nay) vẫn nhận ra
 * (vd 01/10 – 18/10 khi hôm nay 18/10 = Tháng 10).
 */
export const classifyPeriod = (start: string, end: string, todayKey: string): Period => {
  if (!start || !end) return monthPeriod(...(ymd(todayKey).slice(0, 2) as [number, number]));
  if (end < start) [start, end] = [end, start];
  const endsAt = (naturalEnd: string) => end === naturalEnd || (end === todayKey && todayKey < naturalEnd && todayKey >= start);
  const [sy, sm, sd] = ymd(start);

  if (start === end) return dayPeriod(start, todayKey);
  if (weekdayMon0(start) === 0 && endsAt(addDaysKey(start, 6))) return weekPeriod(start);
  if (sd === 1 && endsAt(monthEndKey(sy, sm))) return monthPeriod(sy, sm);
  if (sd === 1 && (sm - 1) % 3 === 0 && endsAt(monthEndKey(sy, sm + 2))) return quarterPeriod(sy, (sm - 1) / 3 + 1);
  if (sm === 1 && sd === 1 && endsAt(`${sy}-12-31`)) return yearPeriod(sy);
  const lm = lunarMonthRangeOf(start);
  if (lm.start === start && endsAt(lm.end)) return lunarMonthPeriod(start);
  const ly = lunarYearRangeOf(start);
  if (ly.start === start && endsAt(ly.end)) return lunarYearPeriod(start);
  return customPeriod(start, end);
};

/** Kỳ liền trước (-1) / liền sau (+1) cùng loại. null nếu kỳ sau bắt đầu sau hôm nay. */
export const shiftPeriod = (period: Period, dir: -1 | 1, todayKey: string): Period | null => {
  const [y, m] = ymd(period.start);
  let next: Period;
  switch (period.kind) {
    case 'day':
      next = dayPeriod(addDaysKey(period.start, dir), todayKey);
      break;
    case 'week':
      next = weekPeriod(addDaysKey(period.start, 7 * dir));
      break;
    case 'month': {
      const d = new Date(Date.UTC(y, m - 1 + dir, 1));
      next = monthPeriod(d.getUTCFullYear(), d.getUTCMonth() + 1);
      break;
    }
    case 'quarter': {
      const d = new Date(Date.UTC(y, m - 1 + 3 * dir, 1));
      next = quarterPeriod(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) + 1);
      break;
    }
    case 'year':
      next = yearPeriod(y + dir);
      break;
    case 'lunarMonth':
      next = lunarMonthPeriod(dir < 0 ? addDaysKey(period.start, -1) : addDaysKey(period.end, 1));
      break;
    case 'lunarYear':
      next = lunarYearPeriod(dir < 0 ? addDaysKey(period.start, -1) : addDaysKey(period.end, 1));
      break;
    default: {
      const len = daysBetweenInclusive(period.start, period.end);
      next = customPeriod(addDaysKey(period.start, len * dir), addDaysKey(period.end, len * dir));
    }
  }
  return next.start > todayKey ? null : next;
};

/* ---------- kỳ so sánh ---------- */

export interface ComparePeriod {
  key: 'prev' | 'ly' | 'ly2';
  label: string;
  start: string;
  end: string;
  /** Ngày tương ứng với "ngày cuối được tính" của kỳ đang xem. */
  cut: string;
}

const isMonthAligned = (kind: PeriodKind) => kind === 'month' || kind === 'quarter' || kind === 'year';

/**
 * Kỳ để so sánh, cắt "đến cùng ngày" với `cut` của kỳ đang xem:
 * - tháng/quý/năm (dương): cùng kỳ 1 và 2 năm trước;
 * - tháng/năm âm: cùng tháng/năm âm 1 và 2 năm trước (Tết rơi đúng chỗ);
 * - ngày/tuần: kỳ liền trước và cùng thứ năm ngoái (lùi 364 ngày để trùng thứ);
 * - tự chọn: khoảng liền trước cùng độ dài và cùng ngày năm ngoái.
 */
export const comparePeriodsOf = (period: Period, cut: string): ComparePeriod[] => {
  const offset = diffDays(period.start, cut);
  const aligned = (start: string, end: string) => {
    const c = addDaysKey(start, offset);
    return c > end ? end : c;
  };

  if (isMonthAligned(period.kind)) {
    return ([1, 2] as const).map(back => {
      const start = shiftYearsKey(period.start, -back);
      const [ey, em] = ymd(period.end);
      const end = monthEndKey(ey - back, em);
      const c = shiftYearsKey(cut, -back);
      return { key: back === 1 ? 'ly' : 'ly2', label: `Cùng kỳ ${ey - back}`, start, end, cut: c > end ? end : c };
    });
  }

  if (period.kind === 'lunarMonth' && period.lunar) {
    const out: ComparePeriod[] = [];
    ([1, 2] as const).forEach(back => {
      const r = sameLunarMonthInYear(
        { start: period.start, end: period.end, lunarMonth: period.lunar!.month, lunarYear: period.lunar!.year, leap: false },
        period.lunar!.year - back
      );
      if (r) {
        out.push({
          key: back === 1 ? 'ly' : 'ly2',
          label: `Tháng ${r.lunarMonth} âm ${lunarYearName(r.lunarYear)}`,
          start: r.start,
          end: r.end,
          cut: aligned(r.start, r.end),
        });
      }
    });
    return out;
  }

  if (period.kind === 'lunarYear' && period.lunar) {
    return ([1, 2] as const).map(back => {
      const year = period.lunar!.year - back;
      const start = tetOf(year);
      const end = addDaysKey(tetOf(year + 1), -1);
      return { key: back === 1 ? 'ly' : 'ly2', label: `Năm ${lunarYearName(year)}`, start, end, cut: aligned(start, end) };
    });
  }

  if (period.kind === 'day' || period.kind === 'week') {
    const step = period.kind === 'day' ? 7 : 7;
    const prevStart = addDaysKey(period.start, -step);
    const prevEnd = addDaysKey(period.end, -step);
    const lyStart = addDaysKey(period.start, -364);
    const lyEnd = addDaysKey(period.end, -364);
    return [
      {
        key: 'prev',
        label: period.kind === 'day' ? `Cùng thứ tuần trước (${dm(prevStart)})` : 'Tuần trước',
        start: prevStart,
        end: prevEnd,
        cut: aligned(prevStart, prevEnd),
      },
      {
        key: 'ly',
        label: period.kind === 'day' ? `Cùng thứ năm ngoái (${dmy(lyStart)})` : 'Cùng tuần năm ngoái',
        start: lyStart,
        end: lyEnd,
        cut: aligned(lyStart, lyEnd),
      },
    ];
  }

  // Tự chọn
  const len = daysBetweenInclusive(period.start, period.end);
  const prevStart = addDaysKey(period.start, -len);
  const prevEnd = addDaysKey(period.start, -1);
  const lyStart = shiftYearsKey(period.start, -1);
  const lyEnd = shiftYearsKey(period.end, -1);
  return [
    { key: 'prev', label: `${len} ngày liền trước`, start: prevStart, end: prevEnd, cut: aligned(prevStart, prevEnd) },
    { key: 'ly', label: 'Cùng ngày năm ngoái', start: lyStart, end: lyEnd, cut: shiftYearsKey(cut, -1) },
  ];
};

/** Các tháng dương 'YYYY-MM' nằm trọn trong kỳ tháng/quý/năm (để cộng mục tiêu, chi phí). */
export const monthsOfPeriod = (period: Period): string[] => {
  if (!isMonthAligned(period.kind)) return [];
  const out: string[] = [];
  const [y, m] = ymd(period.start);
  const [ey, em] = ymd(period.end);
  for (let yy = y, mm = m; yy < ey || (yy === ey && mm <= em); mm === 12 ? ((mm = 1), (yy += 1)) : (mm += 1)) {
    out.push(`${yy}-${pad2(mm)}`);
  }
  return out;
};

export const isMonthAlignedPeriod = (period: Period) => isMonthAligned(period.kind);
