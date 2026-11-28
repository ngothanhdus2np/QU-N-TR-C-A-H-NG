/**
 * Kiểm tra độ tin cậy số liệu bán hàng (DATA-CHECK-01) — cho trang Cài đặt › Dữ liệu › Kiểm tra số liệu.
 * Chỉ chủ cửa hàng (owner) được gọi.
 *
 *  GET  /api/data-check/months?year=2026  → từng tháng: số tính từ hóa đơn, số ở bảng doanh thu theo ngày, chênh lệch,
 *                                            và so với số đã niêm phong. CHỈ ĐỌC dữ liệu bán hàng.
 *  POST /api/data-check/seal   { month, kiotvietNet? } → chốt số hiện tại của một tháng đã kết thúc (máy chủ tự tính lại,
 *                                            không tin số trình duyệt gửi). Chỉ ghi vào bảng data_check_seals.
 *  POST /api/data-check/unseal { month }  → bỏ niêm phong.
 *
 * Số "từ hóa đơn" dùng đúng hàm `figuresFromOrders` của trang Tổng quan (src/lib/todayMetrics.ts) trên đơn đọc qua
 * `supabaseSource` của routes/salesFigures.ts → trang kiểm tra và trang Tổng quan không thể tính khác nhau.
 */
import { Router, type Request, type RequestHandler } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { figuresFromOrders } from '../src/lib/todayMetrics';
import {
  MONTH_RE,
  buildMonthCheck,
  isMonthClosed,
  monthRange,
  monthsOfYear,
  recordTotalsByMonth,
  summarizeYear,
  vnTodayKey,
  type MonthCheck,
  type OrderTotals,
  type RecordTotals,
  type SealRow,
} from '../src/lib/dataCheck';
import { resolveNames } from '../src/lib/accountProfile';
import { supabaseSource, type SalesFiguresSource } from './salesFigures';
import { createSupabaseSalesDayStore, type SalesDayReader } from './salesDaySummary';

export interface Caller {
  role: string;
  name: string;
}

export interface DataCheckStore {
  ordersOfMonth(month: string): Promise<OrderTotals | null>;
  recordsOfYear(year: number): Promise<Map<string, RecordTotals>>;
  /** Doanh thu thuần cộng từ bảng tổng theo ngày; null khi bảng chưa sẵn sàng. */
  summaryNetOfMonth(month: string): Promise<number | null>;
  /** null = chưa có bảng niêm phong (chưa chạy migration 049) → trang vẫn so sánh được, chỉ chưa niêm phong được. */
  listSeals(year: number): Promise<SealRow[] | null>;
  saveSeal(seal: SealRow): Promise<void>;
  deleteSeal(month: string): Promise<void>;
  audit(action: string, month: string, detail: Record<string, unknown>, caller: Caller): Promise<void>;
}

const MIN_YEAR = 2015;
const CACHE_MS = 60_000;
/** Số tháng tính song song — mỗi tháng đọc toàn bộ hóa đơn của tháng đó nên không chạy cả 12 cùng lúc. */
const PARALLEL_MONTHS = 3;
/** Giới hạn số KiotViet nhập vào: 100 tỷ đồng/tháng là quá đủ cho một cửa hàng, chặn gõ nhầm thêm số 0. */
const MAX_KIOTVIET = 100_000_000_000;

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export interface YearCheck {
  year: number;
  todayKey: string;
  sealsAvailable: boolean;
  months: MonthCheck[];
  summary: ReturnType<typeof summarizeYear>;
}

/** Tính bảng kiểm tra của một năm. Tách khỏi Express để test được với nguồn giả. */
export async function buildYearCheck(store: DataCheckStore, year: number, todayKey: string): Promise<YearCheck> {
  const months = monthsOfYear(year, todayKey);
  const [records, seals] = await Promise.all([store.recordsOfYear(year), store.listSeals(year)]);
  const sealByMonth = new Map((seals ?? []).map(s => [s.month, s]));
  const rows = await mapLimit(months, PARALLEL_MONTHS, async month => {
    const closed = isMonthClosed(month, todayKey);
    const [orders, summaryNet] = await Promise.all([
      store.ordersOfMonth(month),
      // Tháng đang chạy: bảng tổng chưa có hôm qua/hôm nay nên so sẽ lệch giả → bỏ qua.
      closed ? store.summaryNetOfMonth(month).catch(() => null) : Promise.resolve(null),
    ]);
    return buildMonthCheck({ month, todayKey, orders, records: records.get(month) ?? null, summaryNet, seal: sealByMonth.get(month) ?? null });
  });
  return { year, todayKey, sealsAvailable: seals !== null, months: rows, summary: summarizeYear(rows) };
}

/* ============================================================
   Cài đặt với Supabase
   ============================================================ */

type Row = Record<string, unknown>;
const PAGE = 1000;
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

const isMissingTable = (error: { code?: string; message?: string } | null) =>
  !!error && (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find the table/i.test(error.message ?? ''));

export function createSupabaseDataCheckStore(
  supabase: SupabaseClient,
  source: SalesFiguresSource = supabaseSource(supabase),
  reader: SalesDayReader | null = createSupabaseSalesDayStore(supabase, source)
): DataCheckStore {
  return {
    async ordersOfMonth(month) {
      const { start, end } = monthRange(month);
      const orders = await source.loadOrders({ start, end });
      // Doanh thu, trả hàng, số hóa đơn không phụ thuộc giá vốn → không cần tải sản phẩm / phiếu nhập.
      const f = figuresFromOrders(orders, [], undefined, start, end);
      if (f.revenue === 0 && f.returns === 0 && !f.orders) return null;
      return { revenue: f.revenue, returns: f.returns, net: f.net, orders: f.orders ?? 0 };
    },
    async recordsOfYear(year) {
      const rows: Row[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from('revenue_records')
          .select('id, date, total_gross_revenue, discount, returns_value, net_revenue')
          .gte('date', `${year}-01-01`)
          .lt('date', `${year + 1}-01-01`)
          .order('date', { ascending: true })
          .order('id', { ascending: true })
          .range(from, from + PAGE - 1);
        if (error) throw new Error(error.message);
        rows.push(...((data ?? []) as Row[]));
        if (!data || data.length < PAGE) break;
      }
      return recordTotalsByMonth(rows);
    },
    async summaryNetOfMonth(month) {
      if (!reader || !(await reader.isReady())) return null;
      const { start, end } = monthRange(month);
      const t = await reader.sumDays(start, end);
      return t.rows === 0 ? null : t.net;
    },
    async listSeals(year) {
      const { data, error } = await supabase
        .from('data_check_seals')
        .select('month, orders_net, orders_count, records_net, kiotviet_net, sealed_by, sealed_at')
        .gte('month', `${year}-01`)
        .lte('month', `${year}-12`);
      if (isMissingTable(error)) return null;
      if (error) throw new Error(error.message);
      return ((data ?? []) as Row[]).map(r => ({
        month: String(r.month),
        ordersNet: num(r.orders_net),
        ordersCount: num(r.orders_count),
        recordsNet: num(r.records_net),
        kiotvietNet: num(r.kiotviet_net),
        sealedBy: (r.sealed_by as string | null) ?? null,
        sealedAt: String(r.sealed_at),
      }));
    },
    async saveSeal(seal) {
      const { error } = await supabase.from('data_check_seals').upsert(
        {
          month: seal.month,
          orders_net: seal.ordersNet,
          orders_count: seal.ordersCount,
          records_net: seal.recordsNet,
          kiotviet_net: seal.kiotvietNet,
          sealed_by: seal.sealedBy,
          sealed_at: seal.sealedAt,
        },
        { onConflict: 'month' }
      );
      if (isMissingTable(error)) throw new Error('Chưa có bảng niêm phong trong kho dữ liệu (cần chạy migration 049).');
      if (error) throw new Error(error.message);
    },
    async deleteSeal(month) {
      const { error } = await supabase.from('data_check_seals').delete().eq('month', month);
      if (error) throw new Error(error.message);
    },
    async audit(action, month, detail, caller) {
      // Lỗi ghi nhật ký không chặn thao tác chính (cùng cách với routes/auth.ts).
      try {
        const { error } = await supabase.from('audit_logs').insert({
          table_name: 'data_check_seals',
          record_id: month,
          action,
          snapshot: { ...detail, actor_name: caller.name, actor_role: caller.role },
        });
        if (error) console.error('[DataCheck] audit error:', error.message);
      } catch (e) {
        console.error('[DataCheck] audit error:', e instanceof Error ? e.message : e);
      }
    },
  };
}

/** Người gọi là ai — cùng quy tắc với routes/system.ts: có JWT thì đọc vai trò từ hồ sơ (thiếu → 'cashier'); gọi nội bộ không JWT → chủ. */
export function supabaseCallerResolver(supabase: SupabaseClient) {
  return async (req: Request): Promise<Caller | null> => {
    const authHeader = req.headers.authorization;
    const jwt = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!jwt) return { role: 'owner', name: 'Máy chủ' };
    const { data: { user }, error } = await supabase.auth.getUser(jwt);
    if (error || !user) return null;
    const meta = user.user_metadata ?? {};
    return {
      role: String(meta.role ?? 'cashier').toLowerCase(),
      name: resolveNames(meta, user.email ?? '').fullName || user.email?.split('@')[0] || '',
    };
  };
}

export function createDataCheckRouter(
  supabase: SupabaseClient,
  requireAuth: RequestHandler,
  store: DataCheckStore = createSupabaseDataCheckStore(supabase),
  resolveCaller: (req: Request) => Promise<Caller | null> = supabaseCallerResolver(supabase),
  now: () => number = Date.now
): Router {
  const router = Router();
  const cache = new Map<number, { at: number; data: YearCheck }>();

  const requireOwner: RequestHandler = async (req, res, next) => {
    try {
      const caller = await resolveCaller(req);
      if (!caller) return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ' });
      if (caller.role !== 'owner') return res.status(403).json({ error: 'Chỉ chủ cửa hàng mới được kiểm tra số liệu' });
      res.locals.caller = caller;
      next();
    } catch {
      res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ' });
    }
  };

  router.get('/api/data-check/months', requireAuth, requireOwner, async (req, res) => {
    const todayKey = vnTodayKey(now());
    const curYear = Number(todayKey.slice(0, 4));
    const year = req.query.year === undefined ? curYear : Number(req.query.year);
    if (!Number.isInteger(year) || year < MIN_YEAR || year > curYear) return res.status(400).json({ error: 'Năm không hợp lệ' });
    const hit = cache.get(year);
    if (hit && req.query.refresh !== '1' && now() - hit.at < CACHE_MS) return res.json({ ...hit.data, cached: true });
    try {
      const data = await buildYearCheck(store, year, todayKey);
      cache.set(year, { at: now(), data });
      res.json({ ...data, cached: false });
    } catch (err) {
      console.error('[DataCheck] months failed:', err);
      res.status(500).json({ error: 'Không đọc được số liệu để kiểm tra' });
    }
  });

  router.post('/api/data-check/seal', requireAuth, requireOwner, async (req, res) => {
    const { month, kiotvietNet } = (req.body ?? {}) as { month?: unknown; kiotvietNet?: unknown };
    const todayKey = vnTodayKey(now());
    if (typeof month !== 'string' || !MONTH_RE.test(month)) return res.status(400).json({ error: 'Tháng không hợp lệ' });
    if (!isMonthClosed(month, todayKey)) return res.status(400).json({ error: 'Chỉ niêm phong được tháng đã kết thúc — tháng đang chạy số còn thay đổi mỗi ngày.' });
    let kv: number | null = null;
    if (kiotvietNet !== undefined && kiotvietNet !== null && kiotvietNet !== '') {
      kv = Number(kiotvietNet);
      if (!Number.isFinite(kv) || kv < 0 || kv > MAX_KIOTVIET) return res.status(400).json({ error: 'Số KiotViet không hợp lệ' });
      kv = Math.round(kv);
    }
    try {
      // Tính lại ngay lúc niêm phong (không dùng số đang nhớ tạm, không tin số trình duyệt gửi lên).
      const year = Number(month.slice(0, 4));
      const [orders, records] = await Promise.all([store.ordersOfMonth(month), store.recordsOfYear(year)]);
      const rec = records.get(month) ?? null;
      if (!orders && !rec) return res.status(400).json({ error: 'Tháng này chưa có số liệu bán hàng nên không có gì để niêm phong.' });
      const caller = res.locals.caller as Caller;
      const seal: SealRow = {
        month,
        ordersNet: orders ? Math.round(orders.net) : null,
        ordersCount: orders ? orders.orders : null,
        recordsNet: rec ? Math.round(rec.net) : null,
        kiotvietNet: kv,
        sealedBy: caller.name || null,
        sealedAt: new Date(now()).toISOString(),
      };
      await store.saveSeal(seal);
      cache.delete(year);
      await store.audit('seal', month, { ...seal }, caller);
      res.json({ seal });
    } catch (err) {
      console.error('[DataCheck] seal failed:', err);
      res.status(500).json({ error: err instanceof Error && /migration 049/.test(err.message) ? err.message : 'Không niêm phong được tháng này' });
    }
  });

  router.post('/api/data-check/unseal', requireAuth, requireOwner, async (req, res) => {
    const { month } = (req.body ?? {}) as { month?: unknown };
    if (typeof month !== 'string' || !MONTH_RE.test(month)) return res.status(400).json({ error: 'Tháng không hợp lệ' });
    try {
      await store.deleteSeal(month);
      cache.delete(Number(month.slice(0, 4)));
      await store.audit('unseal', month, {}, res.locals.caller as Caller);
      res.json({ ok: true });
    } catch (err) {
      console.error('[DataCheck] unseal failed:', err);
      res.status(500).json({ error: 'Không bỏ niêm phong được' });
    }
  });

  return router;
}
