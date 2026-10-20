import { useMemo } from 'react';
import type { InventoryTransaction, POSOrder, POSProduct, RevenueRecord } from '../../types';
import {
  countSaleOrders,
  figuresFromOrders,
  figuresFromRecords,
  type CompareRange,
  type SalesFigures,
} from '../../src/lib/todayMetrics';
import { diffDays } from '../../src/lib/periods';
import { useOrdersRange } from '../dashboard-ui/hooks';
import type { CompareFigures } from './SalesKpis';
import type { ServerFiguresStatus } from './useServerSalesFigures';

const NONE: [string, string] = ['9999-12-31', '9999-12-30']; // từ > đến → không tải gì
/** Chỉ tải đơn cũ cho kỳ ngắn; kỳ dài (quý, năm) thì số hóa đơn kỳ cũ chưa có. */
const MAX_FETCH_DAYS = 62;

/**
 * Số liệu các kỳ so sánh (kỳ liền trước, cùng kỳ 1–3 năm trước).
 * Kỳ nằm trong số đơn app đã tải → tính từ đơn (cùng hàm với ô chính). Kỳ cũ hơn → lấy từ bảng doanh thu KiotViet
 * (doanh thu, trả hàng, giá vốn), số hóa đơn đếm từ đơn tải riêng khi kỳ ngắn.
 */
export function useCompareFigures(args: {
  ranges: CompareRange[];
  loadedOrders: POSOrder[];
  products: POSProduct[];
  inventoryTransactions?: InventoryTransaction[];
  records: RevenueRecord[];
  bootstrapStart: string;
  /** Số máy chủ tính cho các kỳ cũ. Đang tải / đã có → không tải đơn cũ về trình duyệt; lỗi → tính như trước. */
  server?: { status: ServerFiguresStatus; figures: Map<string, SalesFigures | null> };
}): CompareFigures[] {
  const { ranges, loadedOrders, products, inventoryTransactions, records, bootstrapStart, server } = args;
  const useServer = server?.status === 'loading' || server?.status === 'done';
  const slot = (key: CompareRange['key']) => ranges.find(r => r.key === key);
  const fetchSpan = (r?: CompareRange): [string, string] =>
    r && !useServer && r.start < bootstrapStart && diffDays(r.start, r.end) + 1 <= MAX_FETCH_DAYS ? [r.start, r.end] : NONE;
  const prev = slot('prev');
  const ly = slot('ly');
  const ly2 = slot('ly2');
  const ly3 = slot('ly3');
  const f1 = useOrdersRange(...fetchSpan(prev), loadedOrders, bootstrapStart);
  const f2 = useOrdersRange(...fetchSpan(ly), loadedOrders, bootstrapStart);
  const f3 = useOrdersRange(...fetchSpan(ly2), loadedOrders, bootstrapStart);
  const f4 = useOrdersRange(...fetchSpan(ly3), loadedOrders, bootstrapStart);
  const fetched: Record<string, { orders: POSOrder[]; complete: boolean }> = {
    prev: { orders: f1.orders, complete: f1.complete },
    ly: { orders: f2.orders, complete: f2.complete },
    ly2: { orders: f3.orders, complete: f3.complete },
    ly3: { orders: f4.orders, complete: f4.complete },
  };

  return useMemo(
    () =>
      ranges.map(range => {
        let figures: SalesFigures | null;
        if (range.start >= bootstrapStart) {
          const f = figuresFromOrders(loadedOrders, products, inventoryTransactions, range.start, range.end);
          figures = f.revenue === 0 && f.returns === 0 && !f.orders ? null : f;
        } else if (useServer) {
          return { range, figures: server?.status === 'done' ? (server.figures.get(range.key) ?? null) : null, loading: server?.status === 'loading' };
        } else {
          figures = figuresFromRecords(records, range.start, range.end);
          const got = fetched[range.key];
          if (figures && got?.complete && got.orders.length > 0) {
            figures = { ...figures, orders: countSaleOrders(got.orders, range.start, range.end) };
          }
        }
        return { range, figures };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ranges, loadedOrders, products, inventoryTransactions, records, bootstrapStart, useServer, server, f1.orders, f1.complete, f2.orders, f2.complete, f3.orders, f3.complete, f4.orders, f4.complete]
  );
}
