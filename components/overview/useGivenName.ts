import { useEffect, useState } from 'react';
import { supabase } from '../../services/supabase';

/** Tên hiển thị của tài khoản đang đăng nhập (rỗng khi chưa có). Dùng để chào "Chào buổi chiều, Du". */
export function useDisplayName(): string {
  const [name, setName] = useState('');
  useEffect(() => {
    let alive = true;
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (alive) setName(String(session?.user?.user_metadata?.display_name || ''));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return name;
}
