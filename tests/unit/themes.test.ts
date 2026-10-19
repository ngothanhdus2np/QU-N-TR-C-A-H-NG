import { describe, expect, it } from 'vitest';
import { APP_THEMES, LEGACY_THEME_IDS, SIDEBAR_STYLE_IDS, SOFT_UI_THEME_ID } from '../../constants/themes';

describe('phong cách Soft UI của bố cục mới', () => {
  it('Soft UI là một theme có thật và tên hiển thị là "Soft UI"', () => {
    const theme = APP_THEMES.find(t => t.id === SOFT_UI_THEME_ID);
    expect(theme?.name).toBe('Soft UI');
  });

  it('mọi phong cách của bố cục mới đều có trong danh sách theme', () => {
    SIDEBAR_STYLE_IDS.forEach(id => expect(APP_THEMES.some(t => t.id === id)).toBe(true));
  });

  it('id cũ "hien-dai" tự chuyển sang Soft UI và không còn trong danh sách chọn', () => {
    expect(LEGACY_THEME_IDS['hien-dai']).toBe(SOFT_UI_THEME_ID);
    expect(APP_THEMES.some(t => (t.id as string) === 'hien-dai')).toBe(false);
  });

  it('id cũ nào cũng trỏ tới theme còn tồn tại', () => {
    Object.values(LEGACY_THEME_IDS).forEach(id => expect(APP_THEMES.some(t => t.id === id)).toBe(true));
  });
});
