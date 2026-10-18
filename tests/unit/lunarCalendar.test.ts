import { describe, expect, it } from 'vitest';
import {
  lunarMonthRangeOf,
  lunarOfKey,
  lunarToSolar,
  lunarYearName,
  lunarYearRangeOf,
  sameLunarMonthInYear,
  solarToLunar,
  tetOf,
} from '../../src/lib/lunarCalendar';

/** Đối chiếu với lịch Việt Nam đã công bố (giờ +7). */
describe('âm lịch Việt Nam', () => {
  it('ngày Tết các năm', () => {
    expect(tetOf(2007)).toBe('2007-02-17'); // VN khác TQ (TQ: 18/02)
    expect(tetOf(2023)).toBe('2023-01-22');
    expect(tetOf(2024)).toBe('2024-02-10');
    expect(tetOf(2025)).toBe('2025-01-29');
    expect(tetOf(2026)).toBe('2026-02-17');
    expect(tetOf(2027)).toBe('2027-02-06');
  });

  it('dương → âm: Trung thu 2026 là 15/8 âm', () => {
    expect(solarToLunar(25, 9, 2026)).toEqual({ day: 15, month: 8, year: 2026, leap: false });
  });

  it('đổi đi đổi lại khớp nhau', () => {
    for (const key of ['2024-02-10', '2025-08-15', '2026-10-18', '2023-12-31']) {
      const l = lunarOfKey(key);
      const s = lunarToSolar(l.day, l.month, l.year, l.leap)!;
      expect(`${s[2]}-${String(s[1]).padStart(2, '0')}-${String(s[0]).padStart(2, '0')}`).toBe(key);
    }
  });

  it('năm 2025 có tháng 6 nhuận', () => {
    expect(lunarToSolar(1, 6, 2025, true)).not.toBeNull();
    expect(lunarToSolar(1, 5, 2025, true)).toBeNull();
  });

  it('khoảng tháng âm dài 29–30 ngày, bắt đầu mùng 1', () => {
    const r = lunarMonthRangeOf('2026-09-25');
    expect(r.lunarMonth).toBe(8);
    expect(lunarOfKey(r.start).day).toBe(1);
    const len = (new Date(r.end).getTime() - new Date(r.start).getTime()) / 86400000 + 1;
    expect([29, 30]).toContain(len);
  });

  it('khoảng năm âm: từ Tết đến trước Tết năm sau; tên năm', () => {
    expect(lunarYearRangeOf('2026-10-18')).toMatchObject({ start: '2026-02-17', end: '2027-02-05', lunarYear: 2026 });
    expect(lunarYearRangeOf('2026-01-20')).toMatchObject({ start: '2025-01-29', end: '2026-02-16', lunarYear: 2025 });
    expect(lunarYearName(2026)).toBe('Bính Ngọ');
    expect(lunarYearName(2025)).toBe('Ất Tỵ');
  });

  it('cùng tháng âm năm trước', () => {
    const r = lunarMonthRangeOf('2026-09-25');
    const ly = sameLunarMonthInYear(r, 2025)!;
    expect(ly.lunarMonth).toBe(8);
    expect(ly.lunarYear).toBe(2025);
  });
});
