import { useCallback, useSyncExternalStore } from 'react';
import { FONT_CHOICES, type FontChoice } from '../constants/themes';

/**
 * Kiểu chữ người dùng chọn (Theo bộ màu / Gọn / Thoáng) — lưu theo từng máy như bộ màu.
 * Gắn lên <html data-font="gon|thoang">; "Theo bộ màu" thì bỏ thuộc tính để theme tự quyết.
 * Dùng chung một kho nhỏ để Cài đặt › Giao diện và menu ảnh đại diện luôn khớp nhau.
 */
const STORAGE_KEY = 'cfo-brain-font';

const isChoice = (value: string | null): value is FontChoice =>
  value !== null && FONT_CHOICES.some(choice => choice.id === value);

const read = (): FontChoice => {
  try {
    const saved = typeof window === 'undefined' ? null : window.localStorage.getItem(STORAGE_KEY);
    return isChoice(saved) ? saved : 'theme';
  } catch {
    return 'theme';
  }
};

const apply = (choice: FontChoice) => {
  if (typeof document === 'undefined') return;
  if (choice === 'theme') delete document.documentElement.dataset.font;
  else document.documentElement.dataset.font = choice;
};

let current: FontChoice = read();
apply(current);
const listeners = new Set<() => void>();

export const setFontChoice = (choice: FontChoice) => {
  current = choice;
  apply(choice);
  try {
    window.localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // Chế độ riêng tư / hết chỗ — vẫn áp trong phiên này.
  }
  listeners.forEach(listener => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useFontChoice = () => {
  const choice = useSyncExternalStore(subscribe, () => current, () => current);
  const set = useCallback((next: FontChoice) => setFontChoice(next), []);
  return { fontChoice: choice, setFontChoice: set };
};
