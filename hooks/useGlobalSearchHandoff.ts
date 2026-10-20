import { useEffect, useRef } from 'react';
import { onSearchTerm, takePendingSearchTerm, type SearchHandoffPage } from '../src/lib/globalSearchHandoff';

/** Trang gọi hook này để nhận từ khóa từ ô tìm kiếm chung (lúc vừa mở trang và cả khi đang mở sẵn). */
export function useGlobalSearchHandoff(page: SearchHandoffPage, apply: (term: string) => void): void {
  const applyRef = useRef(apply);
  applyRef.current = apply;
  useEffect(() => {
    const first = takePendingSearchTerm(page);
    if (first !== undefined) applyRef.current(first);
    return onSearchTerm(page, t => applyRef.current(t));
  }, [page]);
}
