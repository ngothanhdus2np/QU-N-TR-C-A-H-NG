/**
 * Sinh bảng màu cả app từ MỘT màu chính người dùng chọn (Cài đặt › Giao diện › Màu chính).
 * Trả về các biến CSS (--acc-*, --soft-app-bg…) mà accent.css / dashboard-ui dùng.
 * Thuần hàm, không đụng DOM — có test ở tests/unit/accentPalette.test.ts.
 *
 * Quy tắc an toàn: màu chọn bừa (quá sáng, quá chói, quá xám) được kéo về vùng đọc được;
 * chữ nhấn (--acc-600) luôn đạt độ tương phản >= 4.5 trên nền trắng, chữ tối trên nền trái luôn >= 4.5.
 */

export const DEFAULT_ACCENT_HEX = '#5F86F2';
const TEXT_DARK = '#141B34';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** "#abc" / "#aabbcc" (có hoặc không #) → "#aabbcc"; sai định dạng → null. */
export const normalizeHex = (input: string): string | null => {
  const raw = (input || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(raw)) {
    return `#${raw.split('').map(c => c + c).join('').toLowerCase()}`;
  }
  if (/^[0-9a-f]{6}$/i.test(raw)) return `#${raw.toLowerCase()}`;
  return null;
};

export const hexToHsl = (hex: string): { h: number; s: number; l: number } => {
  const n = normalizeHex(hex) ?? DEFAULT_ACCENT_HEX;
  const r = parseInt(n.slice(1, 3), 16) / 255;
  const g = parseInt(n.slice(3, 5), 16) / 255;
  const b = parseInt(n.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
};

export const hslToHex = (h: number, s: number, l: number): string => {
  const hh = ((h % 360) + 360) % 360;
  const ss = clamp(s, 0, 1);
  const ll = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let rgb: [number, number, number];
  if (hh < 60) rgb = [c, x, 0];
  else if (hh < 120) rgb = [x, c, 0];
  else if (hh < 180) rgb = [0, c, x];
  else if (hh < 240) rgb = [0, x, c];
  else if (hh < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return `#${rgb.map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('')}`;
};

const luminance = (hex: string): number => {
  const n = normalizeHex(hex) ?? '#000000';
  const ch = [1, 3, 5].map(i => {
    const v = parseInt(n.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};

export const contrastRatio = (a: string, b: string): number => {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

/** Giảm độ sáng dần tới khi chữ màu này đạt tương phản `min` so với nền trắng. */
const darkenUntil = (h: number, s: number, l: number, against: string, min: number): string => {
  let ll = l;
  let hex = hslToHex(h, s, ll);
  while (contrastRatio(hex, against) < min && ll > 0.08) {
    ll -= 0.02;
    hex = hslToHex(h, s, ll);
  }
  return hex;
};

/** Tăng độ sáng dần tới khi chữ tối đọc được trên màu nền này. */
const lightenUntil = (h: number, s: number, l: number, textColor: string, min: number): string => {
  let ll = l;
  let hex = hslToHex(h, s, ll);
  while (contrastRatio(hex, textColor) < min && ll < 0.95) {
    ll += 0.02;
    hex = hslToHex(h, s, ll);
  }
  return hex;
};

export type AccentVars = Record<string, string>;

/** Từ một màu chính → toàn bộ biến CSS của bảng màu (nền chuyển màu + màu nhấn + kính). */
export const buildAccentVars = (inputHex: string): AccentVars => {
  const base = normalizeHex(inputHex) ?? DEFAULT_ACCENT_HEX;
  const { h, s: s0, l: l0 } = hexToHsl(base);
  // Kéo về vùng đọc được: không quá xám, không quá chói; sáng vừa phải.
  const s = clamp(s0, 0.3, 0.88);
  const l = clamp(l0, 0.42, 0.62);
  // Vàng/lục chanh nhìn đục khi đậm → đẩy nền sáng hơn.
  const warm = h >= 40 && h <= 100 ? 0.1 : 0;

  const main = hslToHex(h, s, l);
  const ramp = (light: number, sat = s * 0.92) => hslToHex(h, sat, light);
  const c600 = darkenUntil(h, s, Math.min(l, 0.5), '#ffffff', 4.5);
  const c600l = hexToHsl(c600).l;

  // Nền trái → phải: đậm → nhạt cùng tông; trái đủ sáng để chữ tối đọc được.
  const bs = clamp(s * 0.55, 0.18, 0.5);
  const left = lightenUntil(h, bs, 0.58 + warm, TEXT_DARK, 4.8);
  const leftL = hexToHsl(left).l;
  const stop2 = hslToHex(h, bs * 0.9, Math.min(leftL + 0.12, 0.8));
  const stop3 = hslToHex(h, bs * 0.65, 0.86);
  const stop4 = hslToHex(h, bs * 0.4, 0.94);
  const bloom = `hsla(${Math.round(h)}, ${Math.round(s * 100)}%, 60%, 0.42)`;
  const shade = `hsla(${Math.round(h)}, 45%, 25%`;

  return {
    '--acc-50': ramp(0.96),
    '--acc-100': ramp(0.93),
    '--acc-200': ramp(0.86),
    '--acc-300': ramp(0.78),
    '--acc-400': ramp(0.69),
    '--acc-500': main,
    '--acc-bar': ramp(0.74, s * 0.85),
    '--acc-600': c600,
    '--acc-700': hslToHex(h, s, clamp(c600l - 0.08, 0.1, 0.9)),
    '--acc-800': hslToHex(h, s, clamp(c600l - 0.16, 0.08, 0.9)),
    '--acc-900': TEXT_DARK,
    // Nền màn có khung riêng (POS): 3 vệt sáng + màu nền
    '--acc-glow1': hslToHex(h, bs, 0.7 + warm / 2),
    '--acc-glow2': hslToHex(h, bs * 0.4, 0.92),
    '--acc-glow3': hslToHex(h, bs * 0.25, 0.96),
    '--acc-base': hslToHex(h, bs * 0.6, 0.85),
    // Kính
    '--acc-panel': 'rgba(255, 255, 255, 0.52)',
    '--acc-blur': 'blur(24px) saturate(1.6)',
    '--acc-edge': '1.5px solid rgba(255, 255, 255, 0.75)',
    '--acc-edge-pos': '1.5px solid rgba(255, 255, 255, 0.75)',
    '--acc-shadow': `0 0 0 1px rgba(255,255,255,.35), 0 2px 6px ${shade}, .10), 0 18px 40px -16px ${shade}, .38)`,
    // Nền chung của app (theme Soft UI)
    '--soft-app-bg': `radial-gradient(900px 700px at 0% 100%, ${bloom}, transparent 70%), linear-gradient(100deg, ${left} 0%, ${stop2} 26%, ${stop3} 58%, ${stop4} 100%)`,
  };
};
