import { useCallback, useSyncExternalStore } from 'react';

/**
 * Bố cục khung app (LAYOUT-SIDEBAR-01).
 *
 * - `classic`: menu ngang 2 tầng như trước (TopNav đầy đủ).
 * - `sidebar`: menu dọc bên trái + màn Tổng quan mới (theo bản thiết kế "calm UI"). MẶC ĐỊNH (user chốt 20/10/2026):
 *   máy chưa từng chọn → bố cục mới; máy đã bấm "Quay về bố cục cũ" (lưu 'classic') → giữ bố cục cũ.
 *
 * Lưu theo từng máy trong localStorage — đây là sở thích hiển thị của người đang dùng máy đó,
 * không phải dữ liệu cửa hàng, nên không đẩy lên Supabase.
 *
 * Dùng một store nhỏ ở cấp module + useSyncExternalStore để App, MainContent, TopNav và
 * trang Cài đặt cùng thấy một giá trị: bấm đổi ở Cài đặt là khung app đổi ngay, không cần tải lại.
 */
export type LayoutMode = 'classic' | 'sidebar';

export const LAYOUT_MODE_STORAGE_KEY = 'cfo_layout_mode';
export const SIDEBAR_COLLAPSED_STORAGE_KEY = 'cfo_sidebar_collapsed';

const listeners = new Set<() => void>();

const readStorage = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    // Safari chế độ riêng tư / bị chặn site data: coi như chưa chọn.
    return null;
  }
};

const writeStorage = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* không lưu được thì vẫn đổi trong phiên hiện tại */
  }
};

export const parseLayoutMode = (value: string | null): LayoutMode =>
  value === 'classic' ? 'classic' : 'sidebar';

let currentMode: LayoutMode =
  typeof window === 'undefined' ? 'sidebar' : parseLayoutMode(readStorage(LAYOUT_MODE_STORAGE_KEY));
let currentCollapsed: boolean =
  typeof window === 'undefined' ? false : readStorage(SIDEBAR_COLLAPSED_STORAGE_KEY) === '1';

const emit = () => listeners.forEach(listener => listener());

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const setLayoutMode = (mode: LayoutMode) => {
  if (mode === currentMode) return;
  currentMode = mode;
  writeStorage(LAYOUT_MODE_STORAGE_KEY, mode);
  emit();
};

export const setSidebarCollapsed = (collapsed: boolean) => {
  if (collapsed === currentCollapsed) return;
  currentCollapsed = collapsed;
  writeStorage(SIDEBAR_COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
  emit();
};

export const useLayoutMode = () => {
  const layoutMode = useSyncExternalStore(
    subscribe,
    () => currentMode,
    () => 'sidebar' as LayoutMode
  );
  const sidebarCollapsed = useSyncExternalStore(
    subscribe,
    () => currentCollapsed,
    () => false
  );
  const toggleSidebarCollapsed = useCallback(() => setSidebarCollapsed(!currentCollapsed), []);

  return {
    layoutMode,
    setLayoutMode,
    sidebarCollapsed,
    toggleSidebarCollapsed,
  };
};
