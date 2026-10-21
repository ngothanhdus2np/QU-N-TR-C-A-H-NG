import { useCallback, useSyncExternalStore } from 'react';
import { buildAccentVars, normalizeHex, type AccentVars } from '../src/lib/accentPalette';

/**
 * Màu chính người dùng chọn (Cài đặt › Giao diện › Màu chính) — lưu theo từng máy, giống kiểu chữ.
 * Từ MỘT màu, app tự sinh nền chuyển màu + màu nhấn (src/lib/accentPalette.ts) và gắn lên <html>
 * (biến CSS inline + data-accent="custom"). Chưa chọn → bỏ hết, app giữ bảng màu mặc định.
 */
const STORAGE_KEY = 'cfo-brain-accent-color';

const read = (): string | null => {
  try {
    const saved = typeof window === 'undefined' ? null : window.localStorage.getItem(STORAGE_KEY);
    return saved ? normalizeHex(saved) : null;
  } catch {
    return null;
  }
};

let appliedKeys: string[] = [];

const apply = (hex: string | null) => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  appliedKeys.forEach(key => root.style.removeProperty(key));
  appliedKeys = [];
  if (!hex) {
    if (root.dataset.accent === 'custom') delete root.dataset.accent;
    return;
  }
  const vars: AccentVars = buildAccentVars(hex);
  Object.entries(vars).forEach(([key, value]) => {
    root.style.setProperty(key, value);
    appliedKeys.push(key);
  });
  root.dataset.accent = 'custom';
};

let current: string | null = read();
apply(current);
const listeners = new Set<() => void>();

/** Đặt màu chính (hex); null = về mặc định. Trả về màu đã chuẩn hóa. */
export const setAccentColor = (hex: string | null): string | null => {
  const next = hex === null ? null : normalizeHex(hex);
  if (hex !== null && next === null) return current; // chuỗi sai → bỏ qua
  current = next;
  apply(next);
  try {
    if (next) window.localStorage.setItem(STORAGE_KEY, next);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Chế độ riêng tư / hết chỗ — vẫn áp trong phiên này.
  }
  listeners.forEach(listener => listener());
  return next;
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useAccentColor = () => {
  const accent = useSyncExternalStore(subscribe, () => current, () => current);
  const set = useCallback((hex: string | null) => setAccentColor(hex), []);
  return { accentColor: accent, setAccentColor: set };
};
