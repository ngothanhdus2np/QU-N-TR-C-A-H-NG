/**
 * Số liệu 6 ô trang Tổng quan (Doanh thu, Trả hàng, Doanh thu thuần, Giá vốn, Lợi nhuận, Số hóa đơn) tính Ở MÁY CHỦ
 * cho các kỳ cũ (OVERVIEW-SERVER-01). Trình duyệt chỉ nhận vài con số thay vì kéo hàng chục nghìn đơn qua đường truyền.
 *
 * KHÔNG viết lại công thức: máy chủ đọc đơn/sản phẩm/phiếu nhập rồi gọi ĐÚNG hàm `figuresFromOrders`
 * (src/lib/todayMetrics.ts) mà trình duyệt đang dùng → số khớp màn Kinh doanh. Đầu vào giữ giống trình duyệt:
 * đơn không tính đơn hủy, phiếu nhập = 2000 dòng mới nhất (DEFAULT_LIMIT của apiService), đơn đọc qua mapPosOrderRow chung.
 */
import { Router, type RequestHandler } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { InventoryTransaction, POSProduct } from '../types';
import { mapPosOrderRow, POS_ORDER_BOOTSTRAP_COLUMNS } from '../services/posOrderMapper';
import { figuresFromOrders, type SalesFigures } from '../src/lib/todayMetrics';
import { addDaysKey, diffDays } from '../src/lib/periods';
import { createSupabaseSalesDayStore, totalsToFigures, type SalesDayReader } from './salesDaySummary';

export interface FigureRange {
  start: string;
  end: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Tối đa bấy nhiêu kỳ mỗi lần gọi (kỳ hiện tại + vài kỳ cùng kỳ năm trước). */
export const MAX_RANGES = 6;
/** Kỳ dài nhất cho phép (ngày) — đủ cho 1 năm. */
export const MAX_RANGE_DAYS = 400;
const TXN_LIMIT = 2000;
const PAGE = 1000;

/** `ranges=2026-01-01_2026-10-20,2025-01-01_2025-10-20` → danh sách kỳ; sai định dạng → null. */
export const parseRanges = (raw: unknown): FigureRange[] | null => {
  if (typeof raw !== 'string' || !raw) return null;
  const parts = raw.split(',');
  if (parts.length > MAX_RANGES) return null;
  const out: FigureRange[] = [];
  for (const part of parts) {
    const [start, end, extra] = part.split('_');
    if (extra !== undefined || !DATE_RE.test(start || '') || !DATE_RE.test(end || '')) return null;
    if (end < start || diffDays(start, end) + 1 > MAX_RANGE_DAYS) return null;
    out.push({ start, end });
  }
  return out;
};

export interface SalesFiguresSource {
  loadProducts(): Promise<POSProduct[]>;
  loadTransactions(): Promise<InventoryTransaction[]>;
  loadOrders(range: FigureRange): Promise<ReturnType<typeof mapPosOrderRow>[]>;
}

export type RangeResult = FigureRange & { figures: SalesFigures | null };

/** Tính từng kỳ bằng hàm dùng chung. Kỳ không có đơn nào → figures null (giống cách trình duyệt coi là "chưa có số"). */
export async function computeRangeFigures(source: SalesFiguresSource, ranges: FigureRange[]): Promise<RangeResult[]> {
  const [products, transactions] = await Promise.all([source.loadProducts(), source.loadTransactions()]);
  return Promise.all(
    ranges.map(async range => {
      const orders = await source.loadOrders(range);
      const f = figuresFromOrders(orders, products, transactions, range.start, range.end);
      const empty = f.revenue === 0 && f.returns === 0 && !f.orders;
      return { ...range, figures: empty ? null : f };
    })
  );
}


/**
 * Cách nhanh (OVERVIEW-SERVER-02): cộng bảng tổng theo ngày cho các ngày trước hôm qua; hôm qua và hôm nay vẫn tính trực tiếp từ đơn
 * (luôn mới, không phụ thuộc vòng chạy nền). Cộng các ngày = số của cả kỳ nên khớp `computeRangeFigures`.
 */
export async function computeRangeFiguresFromDays(
  source: SalesFiguresSource,
  reader: SalesDayReader,
  ranges: FigureRange[],
  todayKey: string
): Promise<RangeResult[]> {
  const liveFrom = addDaysKey(todayKey, -1);
  const [products, transactions] = await Promise.all([source.loadProducts(), source.loadTransactions()]);
  return Promise.all(
    ranges.map(async range => {
      const tableEnd = range.end < liveFrom ? range.end : addDaysKey(liveFrom, -1);
      const t = range.start <= tableEnd ? await reader.sumDays(range.start, tableEnd) : null;
      const base = t ? totalsToFigures(t) : { revenue: 0, returns: 0, net: 0, cogs: 0, profit: 0, orders: 0 };
      let f = base;
      const liveStart = range.start > liveFrom ? range.start : liveFrom;
      if (range.end >= liveFrom && liveStart <= range.end) {
        const orders = await source.loadOrders({ start: liveStart, end: range.end });
        const live = figuresFromOrders(orders, products, transactions, liveStart, range.end);
        f = {
          revenue: base.revenue + live.revenue,
          returns: base.returns + live.returns,
          net: base.net + live.net,
          cogs: (base.cogs ?? 0) + (live.cogs ?? 0),
          profit: base.net + live.net - ((base.cogs ?? 0) + (live.cogs ?? 0)),
          orders: (base.orders ?? 0) + (live.orders ?? 0),
        };
      }
      const empty = f.revenue === 0 && f.returns === 0 && !f.orders;
      return { ...range, figures: empty ? null : f };
    })
  );
}

async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; ) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    const rows = data || [];
    out.push(...rows);
    if (rows.length === 0) break;
    from += rows.length;
  }
  return out;
}

type Row = Record<string, unknown>;

export function supabaseSource(supabase: SupabaseClient): SalesFiguresSource {
  return {
    async loadProducts() {
      const rows = await fetchAll<Row>((from, to) =>
        supabase.from('pos_products').select('id, sku, import_price').order('id', { ascending: true }).range(from, to)
      );
      return rows.map(r => ({ id: String(r.id), sku: (r.sku as string) || '', importPrice: Number(r.import_price) || 0 }) as unknown as POSProduct);
    },
    async loadTransactions() {
      const { data, error } = await supabase
        .from('inventory_transactions')
        .select('id, date, type, items, total_amount')
        .order('date', { ascending: false })
        .limit(TXN_LIMIT);
      if (error) throw error;
      return (data || []).map(
        t =>
          ({
            id: t.id,
            date: t.date,
            type: t.type,
            items: t.items || [],
            totalAmount: Number(t.total_amount || 0),
          }) as unknown as InventoryTransaction
      );
    },
    async loadOrders({ start, end }) {
      const rows = await fetchAll<Row>((from, to) =>
        supabase
          .from('pos_orders')
          .select(POS_ORDER_BOOTSTRAP_COLUMNS)
          .gte('date', `${start}T00:00:00+07:00`)
          .lte('date', `${end}T23:59:59+07:00`)
          // Giống trình duyệt: báo cáo không tính đơn đã hủy.
          .or('status.is.null,status.neq.cancelled')
          .order('date', { ascending: false })
          .range(from, to) as unknown as PromiseLike<{ data: Row[] | null; error: unknown }>
      );
      return rows.map(mapPosOrderRow);
    },
  };
}

/** Nhớ kết quả ít phút: kỳ đã qua ít đổi → 10 phút; kỳ chạm hôm nay → 1 phút. */
const cache = new Map<string, { at: number; data: RangeResult[] }>();
const ttlFor = (ranges: FigureRange[], todayKey: string) => (ranges.some(r => r.end >= todayKey) ? 60_000 : 600_000);
export const clearSalesFiguresCache = () => cache.clear();

export function createSalesFiguresRouter(
  supabase: SupabaseClient,
  requireAuth: RequestHandler,
  source: SalesFiguresSource = supabaseSource(supabase),
  /** Bảng tổng theo ngày; null = luôn tính từ đơn. */
  reader: SalesDayReader | null = createSupabaseSalesDayStore(supabase, source)
): Router {
  const router = Router();
  router.get('/api/overview/sales-figures', requireAuth, async (req, res) => {
    const ranges = parseRanges(req.query.ranges);
    if (!ranges) return res.status(400).json({ error: 'Tham số ranges không hợp lệ' });
    const key = ranges.map(r => `${r.start}_${r.end}`).join(',');
    const todayKey = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10); // giờ Việt Nam
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < ttlFor(ranges, todayKey)) return res.json({ ranges: hit.data, cached: true });
    try {
      let ready = false;
      try {
        ready = reader ? await reader.isReady() : false;
      } catch {
        ready = false; // chưa có bảng / chưa có trạng thái → tính từ đơn như cũ
      }
      let data: RangeResult[];
      if (reader && ready) {
        try {
          data = await computeRangeFiguresFromDays(source, reader, ranges, todayKey);
        } catch (err) {
          console.error('[Overview] sales-figures đọc bảng tổng lỗi, tính từ đơn:', err);
          data = await computeRangeFigures(source, ranges);
        }
      } else {
        data = await computeRangeFigures(source, ranges);
      }
      cache.set(key, { at: Date.now(), data });
      res.json({ ranges: data, cached: false });
    } catch (err) {
      console.error('[Overview] sales-figures failed:', err);
      res.status(500).json({ error: 'Không tính được số liệu bán hàng' });
    }
  });
  return router;
}
