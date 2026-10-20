import { useEffect, useMemo, useState } from 'react';
import { getAuthHeaders } from '../../services/apiService';
import type { SalesFigures } from '../../src/lib/todayMetrics';

/**
 * Lấy số 6 ô của các kỳ CŨ từ máy chủ (routes/salesFigures.ts) — máy chủ tự đọc đơn và tính, trình duyệt chỉ nhận vài con số.
 * Kết quả được nhớ trong phiên: đổi qua lại giữa các kỳ đã xem là hiện ngay, không gọi lại.
 * status: 'off' = không có kỳ nào cần; 'error' = máy chủ lỗi → nơi dùng quay về cách tính cũ trong trình duyệt.
 */

export interface ServerRange {
  /** Tên để tra lại kết quả ('cur', 'ly', 'ly2', 'ly3'). */
  key: string;
  start: string;
  end: string;
}
export type ServerFiguresStatus = 'off' | 'loading' | 'done' | 'error';

interface ApiResult {
  ranges: { start: string; end: string; figures: SalesFigures | null }[];
}

const memo = new Map<string, ApiResult['ranges']>();

export function useServerSalesFigures(ranges: ServerRange[]): { status: ServerFiguresStatus; figures: Map<string, SalesFigures | null> } {
  const url = useMemo(
    () => (ranges.length ? `/api/overview/sales-figures?ranges=${ranges.map(r => `${r.start}_${r.end}`).join(',')}` : null),
    [ranges]
  );
  const [state, setState] = useState<{ url: string; data: ApiResult['ranges'] | null; status: 'loading' | 'done' | 'error' } | null>(null);

  useEffect(() => {
    if (!url) return undefined;
    const hit = memo.get(url);
    if (hit) {
      setState({ url, data: hit, status: 'done' });
      return undefined;
    }
    let alive = true;
    setState({ url, data: null, status: 'loading' });
    (async () => {
      try {
        const res = await fetch(url, { headers: await getAuthHeaders() });
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as ApiResult;
        memo.set(url, json.ranges);
        if (alive) setState({ url, data: json.ranges, status: 'done' });
      } catch {
        if (alive) setState({ url, data: null, status: 'error' });
      }
    })();
    return () => {
      alive = false;
    };
  }, [url]);

  return useMemo(() => {
    if (!url) return { status: 'off' as const, figures: new Map() };
    const cur = state && state.url === url ? state : null;
    if (!cur || cur.status === 'loading') return { status: 'loading' as const, figures: new Map() };
    if (cur.status === 'error' || !cur.data) return { status: 'error' as const, figures: new Map() };
    const figures = new Map<string, SalesFigures | null>();
    ranges.forEach((r, i) => figures.set(r.key, cur.data?.[i]?.figures ?? null));
    return { status: 'done' as const, figures };
  }, [url, state, ranges]);
}
