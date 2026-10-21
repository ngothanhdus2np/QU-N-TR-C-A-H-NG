import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';

/**
 * Tên hiển thị của tài khoản đang đăng nhập (lời chào "Chào buổi trưa, Du", tên ở menu trái).
 * Nguồn: user_metadata.display_name của Supabase; chưa có thì dùng tên đã gõ trong Cài đặt › Tài khoản
 * (lưu thêm ở máy này để vẫn hiện nếu Supabase từ chối ghi). Chưa có cả hai → rỗng (không chào bằng email).
 */
const LOCAL_KEY = 'cfo-brain-display-name';
export const DISPLAY_NAME_EVENT = 'cfo-display-name-changed';

export const readLocalDisplayName = (): string => {
  try {
    return typeof window === 'undefined' ? '' : window.localStorage.getItem(LOCAL_KEY) || '';
  } catch {
    return '';
  }
};

const writeLocal = (name: string) => {
  try {
    if (name) window.localStorage.setItem(LOCAL_KEY, name);
    else window.localStorage.removeItem(LOCAL_KEY);
  } catch {
    /* chế độ riêng tư — bỏ qua */
  }
};

/** Chuẩn hóa tên người dùng gõ: bỏ khoảng trắng thừa, tối đa 60 ký tự. */
export const cleanDisplayName = (input: string): string => input.replace(/\s+/g, ' ').trim().slice(0, 60);

/** Lưu tên (Supabase + máy này) rồi báo cho các nơi đang hiển thị. Trả về { ok, remote }. */
export async function saveDisplayName(input: string): Promise<{ name: string; remote: boolean }> {
  const name = cleanDisplayName(input);
  writeLocal(name);
  let remote = false;
  try {
    const { error } = await supabase.auth.updateUser({ data: { display_name: name } });
    remote = !error;
  } catch {
    remote = false;
  }
  window.dispatchEvent(new CustomEvent(DISPLAY_NAME_EVENT, { detail: name }));
  return { name, remote };
}

/** Tên đang dùng (rỗng nếu chưa có) + hàm đọc lại khi tên đổi. `fallback` dùng khi chưa đặt tên (vd email cho menu trái). */
export function useMyDisplayName(fallback = ''): string {
  const [name, setName] = useState('');
  const load = useCallback(async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const meta = String(session?.user?.user_metadata?.display_name || '');
      setName(meta || readLocalDisplayName());
    } catch {
      setName(readLocalDisplayName());
    }
  }, []);
  useEffect(() => {
    let alive = true;
    void load();
    const onChange = (e: Event) => {
      if (!alive) return;
      const next = (e as CustomEvent<string>).detail;
      setName(typeof next === 'string' ? next : readLocalDisplayName());
    };
    window.addEventListener(DISPLAY_NAME_EVENT, onChange);
    return () => {
      alive = false;
      window.removeEventListener(DISPLAY_NAME_EVENT, onChange);
    };
  }, [load]);
  return name || fallback;
}
