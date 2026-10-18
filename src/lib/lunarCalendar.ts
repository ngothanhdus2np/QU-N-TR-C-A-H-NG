/**
 * Âm lịch Việt Nam (LUNAR-01).
 *
 * Thuật toán thiên văn của Hồ Ngọc Đức ("Âm lịch Việt Nam", dùng rộng rãi trong các lịch VN):
 * tính ngày Sóc (trăng mới) và trung khí theo kinh độ Mặt Trời, múi giờ +7 (giờ Hà Nội).
 * Khác lịch Trung Quốc (+8) ở vài năm — ví dụ Tết 1985, 2007 — nên KHÔNG dùng thư viện lịch TQ.
 *
 * Hàm thuần, không phụ thuộc múi giờ của máy (chỉ dùng số ngày Julius).
 * Test: tests/unit/lunarCalendar.test.ts (đối chiếu ngày Tết các năm).
 */

const TZ = 7;
const PI = Math.PI;

/** Số ngày Julius của một ngày dương lịch. */
export const jdFromDate = (dd: number, mm: number, yy: number): number => {
  const a = Math.floor((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
  if (jd < 2299161) jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
  return jd;
};

/** Ngày dương lịch [dd, mm, yy] từ số ngày Julius. */
export const jdToDate = (jd: number): [number, number, number] => {
  let a: number;
  let b: number;
  let c: number;
  if (jd > 2299160) {
    a = jd + 32044;
    b = Math.floor((4 * a + 3) / 146097);
    c = a - Math.floor((b * 146097) / 4);
  } else {
    b = 0;
    c = jd + 32082;
  }
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = b * 100 + d - 4800 + Math.floor(m / 10);
  return [day, month, year];
};

/** Ngày Julius của lần Sóc thứ k (tính từ Sóc 1/1/1900), đã đổi về ngày theo múi giờ. */
const getNewMoonDay = (k: number, timeZone: number): number => {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 -= 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const deltat =
    T < -11
      ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
  const JdNew = Jd1 + C1 - deltat;
  return Math.floor(JdNew + 0.5 + timeZone / 24);
};

/** Cung (0–11) của kinh độ Mặt Trời lúc 0h ngày jdn — dùng để biết tháng có trung khí không. */
const getSunLongitude = (jdn: number, timeZone: number): number => {
  const T = (jdn - 2451545.5 - timeZone / 24) / 36525;
  const T2 = T * T;
  const dr = PI / 180;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL = DL + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr;
  L -= PI * 2 * Math.floor(L / (PI * 2));
  return Math.floor((L / PI) * 6);
};

/** Ngày bắt đầu tháng 11 âm lịch (tháng chứa Đông chí) của năm dương yy. */
const getLunarMonth11 = (yy: number, timeZone: number): number => {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = Math.floor(off / 29.530588853);
  let nm = getNewMoonDay(k, timeZone);
  const sunLong = getSunLongitude(nm, timeZone);
  if (sunLong >= 9) nm = getNewMoonDay(k - 1, timeZone);
  return nm;
};

/** Vị trí tháng nhuận sau tháng 11 (năm nhuận có 13 tháng). */
const getLeapMonthOffset = (a11: number, timeZone: number): number => {
  const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last: number;
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  do {
    last = arc;
    i++;
    arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
};

export interface LunarDate {
  day: number;
  month: number;
  year: number;
  /** Tháng nhuận. */
  leap: boolean;
}

/** Dương lịch → âm lịch (giờ Việt Nam). */
export const solarToLunar = (dd: number, mm: number, yy: number): LunarDate => {
  const dayNumber = jdFromDate(dd, mm, yy);
  const k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = getNewMoonDay(k + 1, TZ);
  if (monthStart > dayNumber) monthStart = getNewMoonDay(k, TZ);
  let a11 = getLunarMonth11(yy, TZ);
  let b11 = a11;
  let lunarYear: number;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11(yy - 1, TZ);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11(yy + 1, TZ);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = Math.floor((monthStart - a11) / 29);
  let lunarLeap = false;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, TZ);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) lunarLeap = true;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
  return { day: lunarDay, month: lunarMonth, year: lunarYear, leap: lunarLeap };
};

/** Âm lịch → dương lịch [dd, mm, yy]; null nếu tháng nhuận không tồn tại. */
export const lunarToSolar = (
  lunarDay: number,
  lunarMonth: number,
  lunarYear: number,
  lunarLeap = false
): [number, number, number] | null => {
  let a11: number;
  let b11: number;
  if (lunarMonth < 11) {
    a11 = getLunarMonth11(lunarYear - 1, TZ);
    b11 = getLunarMonth11(lunarYear, TZ);
  } else {
    a11 = getLunarMonth11(lunarYear, TZ);
    b11 = getLunarMonth11(lunarYear + 1, TZ);
  }
  const k = Math.floor(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = lunarMonth - 11;
  if (off < 0) off += 12;
  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11, TZ);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) leapMonth += 12;
    if (lunarLeap && lunarMonth !== leapMonth) return null;
    if (lunarLeap || off >= leapOff) off += 1;
  } else if (lunarLeap) {
    return null;
  }
  const monthStart = getNewMoonDay(k + off, TZ);
  return jdToDate(monthStart + lunarDay - 1);
};

/* ============================================================
   Khoảng ngày theo tháng/năm âm — dạng 'YYYY-MM-DD'
   ============================================================ */

const pad2 = (n: number) => String(n).padStart(2, '0');
const keyFromJd = (jd: number) => {
  const [d, m, y] = jdToDate(jd);
  return `${y}-${pad2(m)}-${pad2(d)}`;
};
const jdFromKey = (key: string) => {
  const [y, m, d] = key.slice(0, 10).split('-').map(Number);
  return jdFromDate(d, m, y);
};

export const lunarOfKey = (key: string): LunarDate => {
  const [y, m, d] = key.slice(0, 10).split('-').map(Number);
  return solarToLunar(d, m, y);
};

export interface LunarRange {
  start: string;
  end: string;
  /** Tháng/năm âm của khoảng (tháng = 0 với khoảng cả năm). */
  lunarMonth: number;
  lunarYear: number;
  leap: boolean;
}

/** Tháng âm chứa ngày `key`: từ mùng 1 đến ngày cuối (29 hoặc 30). */
export const lunarMonthRangeOf = (key: string): LunarRange => {
  const jd = jdFromKey(key);
  const lunar = lunarOfKey(key);
  const startJd = jd - (lunar.day - 1);
  // Tháng âm dài 29 hoặc 30 ngày: ngày thứ 30 tính từ mùng 1 là mùng 1 tháng sau → tháng thiếu.
  const day30 = solarToLunar(...jdToDate(startJd + 29));
  const length = day30.day === 1 ? 29 : 30;
  return {
    start: keyFromJd(startJd),
    end: keyFromJd(startJd + length - 1),
    lunarMonth: lunar.month,
    lunarYear: lunar.year,
    leap: lunar.leap,
  };
};

/** Ngày Tết (mùng 1 tháng Giêng) của năm âm `lunarYear`, dạng 'YYYY-MM-DD'. */
export const tetOf = (lunarYear: number): string => {
  const solar = lunarToSolar(1, 1, lunarYear, false)!;
  return `${solar[2]}-${pad2(solar[1])}-${pad2(solar[0])}`;
};

/** Năm âm chứa ngày `key`: từ Tết đến trước Tết năm sau. */
export const lunarYearRangeOf = (key: string): LunarRange => {
  const lunar = lunarOfKey(key);
  const start = tetOf(lunar.year);
  const nextTet = tetOf(lunar.year + 1);
  return { start, end: keyFromJd(jdFromKey(nextTet) - 1), lunarMonth: 0, lunarYear: lunar.year, leap: false };
};

/** Cùng tháng âm (cùng số tháng, không nhuận) của năm âm khác; null nếu không đổi được. */
export const sameLunarMonthInYear = (range: LunarRange, lunarYear: number): LunarRange | null => {
  const solar = lunarToSolar(1, range.lunarMonth, lunarYear, false);
  if (!solar) return null;
  return lunarMonthRangeOf(`${solar[2]}-${pad2(solar[1])}-${pad2(solar[0])}`);
};

const CAN = ['Canh', 'Tân', 'Nhâm', 'Quý', 'Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ'];
const CHI = ['Thân', 'Dậu', 'Tuất', 'Hợi', 'Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi'];

/** Tên năm âm: 2026 → "Bính Ngọ". */
export const lunarYearName = (lunarYear: number) => `${CAN[lunarYear % 10]} ${CHI[lunarYear % 12]}`;
