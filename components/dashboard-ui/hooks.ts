import { useEffect, useMemo, useState } from 'react';
import type { POSOrder, RevenueRecord } from '../../types';
import { getAuthHeaders } from '../../services/apiService';
import { buildDailyRevenueIndex, latestRevenueDayKey } from '../../src/lib/businessMetrics';
import { addDaysKey } from '../../src/lib/periods';

/** Đọc JSON từ API máy chủ (kèm đăng nhập). `data` null khi chưa có / lỗi (màn hiện "chưa đủ dữ liệu"). */
export function useAuthedJson<T>(url: string | null) {
  const [state, setState] = useState<{ url: string; data: T | null; status: 'loading' | 'done' | 'error' } | null>(null);
  useEffect(() => {
    if (!url) return undefined;
    let alive = true;
    setState({ url, data: null, status: 'loading' });
    (async () => {
      try {
        const res = await fetch(url, { headers: await getAuthHeaders() });
        const json = res.ok ? ((await res.json()) as T) : null;
        if (alive) setState({ url, data: json, status: res.ok ? 'done' : 'error' });
      } catch {
        if (alive) setState({ url, data: null, status: 'error' });
      }
    })();
    return () => {
      alive = false;
    };
  }, [url]);
  const current = state && state.url === url ? state : null;
  return { data: current?.data ?? null, loading: Boolean(url) && (!current || current.status === 'loading') };
}

/**
 * Ngày cuối có số liệu bán hàng + ngày mốc tính: số liệu cũ hơn 2 ngày → tính lùi từ ngày cuối có số
 * (giống màn Tồn kho).
 */
export function useSalesAnchor(revenue: RevenueRecord[] | undefined, orders: POSOrder[] | undefined, todayKey: string) {
  const dailyRevenue = useMemo(() => buildDailyRevenueIndex(revenue || []), [revenue]);
  const latestDay = useMemo(() => latestRevenueDayKey(dailyRevenue, orders || []), [dailyRevenue, orders]);
  const stale = Boolean(latestDay && latestDay < addDaysKey(todayKey, -2));
  return { dailyRevenue, latestDay, stale, anchorDay: stale ? latestDay : todayKey };
}
