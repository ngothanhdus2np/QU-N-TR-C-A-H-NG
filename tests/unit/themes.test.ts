import { describe, expect, it } from 'vitest';
import {
  APP_THEMES,
  LEGACY_THEME_IDS,
  SIDEBAR_STYLE_IDS,
  SOFT_UI_THEME_ID,
  themesForLayout,
} from '../../constants/themes';
import { parseLayoutMode } from '../../hooks/useLayoutMode';

describe('phong cách Soft UI của bố cục mới', () => {
  it('Soft UI là một theme riêng, tên hiển thị "Soft UI", tách khỏi "Đỏ Cam" cũ', () => {
    expect(APP_THEMES.find(t => t.id === SOFT_UI_THEME_ID)?.name).toBe('Soft UI');
    expect(APP_THEMES.find(t => t.id === 'phuc-sang')?.name).toBe('Đỏ Cam');
  });

  it('bố cục mới chỉ liệt kê Soft UI', () => {
    expect(themesForLayout(true).map(t => t.id)).toEqual(SIDEBAR_STYLE_IDS);
    expect(themesForLayout(true).map(t => t.name)).toEqual(['Soft UI']);
  });

  it('bố cục cũ liệt kê các giao diện cũ và không có Soft UI', () => {
    const ids = themesForLayout(false).map(t => t.id);
    expect(ids).not.toContain(SOFT_UI_THEME_ID);
    expect(ids).toEqual(expect.arrayContaining(['classic', 'codex', 'phuc-sang', 'traework', 'astryx', 'diu']));
  });

  it('id cũ "hien-dai" tự chuyển sang Soft UI và không còn trong danh sách chọn', () => {
    expect(LEGACY_THEME_IDS['hien-dai']).toBe(SOFT_UI_THEME_ID);
    expect(APP_THEMES.some(t => (t.id as string) === 'hien-dai')).toBe(false);
  });

  it('id cũ nào cũng trỏ tới theme còn tồn tại', () => {
    Object.values(LEGACY_THEME_IDS).forEach(id => expect(APP_THEMES.some(t => t.id === id)).toBe(true));
  });
});

describe('bố cục mặc định', () => {
  it('máy chưa chọn → bố cục mới; máy đã chọn bố cục cũ → giữ bố cục cũ', () => {
    expect(parseLayoutMode(null)).toBe('sidebar');
    expect(parseLayoutMode('sidebar')).toBe('sidebar');
    expect(parseLayoutMode('classic')).toBe('classic');
    expect(parseLayoutMode('rác')).toBe('sidebar');
  });
});
