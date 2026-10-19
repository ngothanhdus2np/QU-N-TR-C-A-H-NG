import { useEffect, useMemo, useState } from 'react';
import type { POSOrder, RevenueRecord } from '../../types';
import { apiService, getAuthHeaders } from '../../services/apiService';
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

/**
 * Đơn trong [fromKey, toKey]: dùng đơn app đã tải sẵn (POS_ORDER_BOOTSTRAP_DAYS ngày gần nhất) nếu đủ,
 * không thì tải riêng theo khoảng ngày (giống màn Tồn kho / Kinh doanh).
 * `complete` = đã có đủ đơn của khoảng (dùng để quyết định có tính lãi gộp hay không).
 */
export function useOrdersRange(fromKey: string, toKey: string, loadedOrders: POSOrder[], bootstrapStartKey: string) {
  const covered = fromKey >= bootstrapStartKey;
  const key = `${fromKey}_${toKey}`;
  const [fetched, setFetched] = useState<{ key: string; orders: POSOrder[]; status: 'loading' | 'done' | 'error' } | null>(null);
  useEffect(() => {
    if (covered || fromKey > toKey) return undefined;
    let alive = true;
    setFetched({ key, orders: [], status: 'loading' });
    apiService
      .fetchPosOrdersByDateRange(fromKey, toKey)
      .then(({ data: rows, error }) => alive && setFetched({ key, orders: error ? [] : rows, status: error ? 'error' : 'done' }))
      .catch(() => alive && setFetched({ key, orders: [], status: 'error' }));
    return () => {
      alive = false;
    };
  }, [covered, key, fromKey, toKey]);
  const orders = useMemo(
    () => (covered ? loadedOrders : fetched?.key === key ? fetched.orders : []),
    [covered, loadedOrders, fetched, key]
  );
  return {
    orders,
    loading: !covered && fromKey <= toKey && (fetched?.key !== key || fetched.status === 'loading'),
    complete: covered || (fetched?.key === key && fetched.status === 'done'),
  };
}
