import { describe, expect, it } from 'vitest';
import { buildAccentVars, contrastRatio, hexToHsl, hslToHex, normalizeHex, DEFAULT_ACCENT_HEX } from '../../src/lib/accentPalette';

describe('normalizeHex', () => {
  it('chuẩn hóa #abc, abc, #AABBCC', () => {
    expect(normalizeHex('#abc')).toBe('#aabbcc');
    expect(normalizeHex('ABC')).toBe('#aabbcc');
    expect(normalizeHex(' #AABBCC ')).toBe('#aabbcc');
  });
  it('sai định dạng → null', () => {
    expect(normalizeHex('xyz')).toBeNull();
    expect(normalizeHex('#12345')).toBeNull();
    expect(normalizeHex('')).toBeNull();
  });
});

describe('hex ⇄ hsl', () => {
  it('khứ hồi gần đúng', () => {
    const { h, s, l } = hexToHsl('#5f86f2');
    expect(hslToHex(h, s, l)).toBe('#5f86f2');
  });
});

describe('buildAccentVars', () => {
  const PICKS = ['#5F86F2', '#2F9E9A', '#E4A62A', '#FFFF00', '#FFFFFF', '#000000', '#E46A8F', '#4B5563', '#00FF00'];
  it('luôn đủ biến và chữ nhấn đọc được trên nền trắng', () => {
    for (const hex of PICKS) {
      const v = buildAccentVars(hex);
      for (const key of ['--acc-50', '--acc-500', '--acc-600', '--acc-glow1', '--acc-base', '--soft-app-bg', '--acc-panel', '--acc-shadow']) {
        expect(v[key], `${hex} thiếu ${key}`).toBeTruthy();
      }
      expect(contrastRatio(v['--acc-600'], '#ffffff'), `${hex} chữ nhấn`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('nền trái đủ sáng để chữ tối đọc được (>= 4.5)', () => {
    for (const hex of PICKS) {
      const v = buildAccentVars(hex);
      const left = /linear-gradient\(100deg, (#[0-9a-f]{6}) 0%/.exec(v['--soft-app-bg'])?.[1];
      expect(left, hex).toBeTruthy();
      expect(contrastRatio(left as string, '#141B34'), `${hex} nền trái`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('màu sai → dùng màu mặc định, không ném lỗi', () => {
    expect(buildAccentVars('rác')['--acc-500']).toBe(buildAccentVars(DEFAULT_ACCENT_HEX)['--acc-500']);
  });
  it('màu chính được kéo về vùng đọc được (trắng không thành trắng)', () => {
    const v = buildAccentVars('#FFFFFF');
    expect(hexToHsl(v['--acc-500']).l).toBeLessThanOrEqual(0.62);
  });
});
