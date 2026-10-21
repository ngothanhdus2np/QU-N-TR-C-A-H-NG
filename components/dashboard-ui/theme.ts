/**
 * Bảng màu + định dạng số dùng chung cho các màn "Toàn cảnh cửa hàng" (Kinh doanh, Tồn kho, …).
 * Màu cố định theo bản thiết kế đã chốt 2026-10-18 (không theo theme) để nghĩa màu không đổi:
 * xanh chanh = đạt/tốt, xanh tím = so sánh/AI, đỏ = cần xử lý gấp, vàng = nhắc.
 */

export const C = {
  navy: '#141B34',
  text2: '#3D4156',
  muted: '#5E6378',
  line: '#EEF0F5',
  track: '#EEF0F5',
  lime: '#B5DC55',
  limeSoft: '#EEF7D2',
  limeText: '#3E6B12',
  // Màu nhấn (xanh tím mặc định) đọc từ biến CSS --acc-* (accent.css) để đổi bảng màu một chỗ.
  peri: 'var(--acc-500, #7C8CF0)',
  periLight: 'var(--acc-200, #C9D0F8)',
  periSoft: 'var(--acc-50, #F1F2FE)',
  periText: 'var(--acc-600, #3A47B5)',
  /** Mức giữa — ô "thiếu vài size", chấm "cần theo dõi". */
  periMid: 'var(--acc-400, #8E9CF2)',
  /** Cột biểu đồ doanh thu (nhạt hơn peri). */
  periBar: 'var(--acc-bar, #A3AEF5)',
  /** Nền nhạt vừa (chip, ô thiếu size). */
  periSoft2: 'var(--acc-100, #E9ECFD)',
  red: '#D23A3A',
  redSoft: '#FDECEC',
  redText: '#B42323',
  // Màu "nhắc" — đọc từ --warn-* để bảng màu vàng kem đổi sang cam đất, không trùng màu nhấn.
  amber: 'var(--warn, #F2C56B)',
  amberSoft: 'var(--warn-soft, #FCF0DC)',
  amberText: 'var(--warn-text, #8A5A0B)',
  pale2026: '#A6ABC2',
};

export const SERIES_COLORS = ['#141B34', '#7C8CF0', '#C9D0F8'];

/** Nền màn Tổng quan. Theme có lớp "khung nổi" (index.css) đặt biến = trong suốt để thấy nền chung của app. */
export const SCREEN_BG =
  'var(--overview-screen-bg, radial-gradient(1100px 760px at 0% 100%, var(--acc-glow1, #DCE1FB) 0%, transparent 62%), ' +
  'radial-gradient(1000px 760px at 100% 100%, var(--acc-glow2, #D9EAF8) 0%, transparent 60%), ' +
  'radial-gradient(1300px 800px at 100% 0%, var(--acc-glow3, transparent) 0%, transparent 65%), var(--acc-base, #EEF1F6))';

/** 186_400_000 → "186,4" (triệu). */
export const tr = (amount: number, digits = 1) =>
  (amount / 1_000_000).toLocaleString('vi-VN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.abs(amount) >= 1_000_000_000 ? 0 : digits,
  });
/** Số tiền → triệu, 1 chữ số lẻ (gửi AI cho gọn). */
export const m = (amount: number) => Math.round(amount / 100_000) / 10;
export const round1 = (v: number | null) => (v === null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
export const trUnit = (amount: number) =>
  Math.abs(amount) >= 1_000_000_000
    ? `${(amount / 1_000_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ`
    : `${tr(amount)} tr`;
export const pct = (value: number | null, digits = 1, signed = false) =>
  value === null
    ? '—'
    : `${signed && value > 0 ? '+' : ''}${value.toLocaleString('vi-VN', { maximumFractionDigits: digits })}%`;
export const dmy = (key: string) => (key ? `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}` : '');

/** Ô kệ: nền nhạt + chữ màu (không dùng mảng màu đặc — 32 ô đỏ đặc làm màn rất nặng). `dot` = màu đậm cho chú thích. */
export const SHELF_STATUS_COLOR: Record<'full' | 'partial' | 'broken', { bg: string; fg: string; dot: string }> = {
  full: { bg: C.limeSoft, fg: C.limeText, dot: C.lime },
  partial: { bg: C.periSoft2, fg: C.periText, dot: C.periMid },
  broken: { bg: C.redSoft, fg: C.redText, dot: C.red },
};
