/**
 * Bảng tổng theo NGÀY cho 6 ô trang Tổng quan (OVERVIEW-SERVER-02).
 *
 * Vòng chạy nền (10 phút/lần, cùng nhịp với tồn kho) giữ bảng `sales_day_summary` luôn đúng:
 *  1. Lần đầu: tính lại toàn bộ lịch sử theo từng tháng (đánh dấu xong rồi mới được đọc).
 *  2. Mỗi nhịp: tính lại các ngày có đơn mới ghi vào (theo created_at) + 3 ngày gần nhất.
 *  3. Mỗi ngày 1 lần: tính lại 62 ngày gần nhất (bắt các sửa đổi đơn cũ, trả hàng, đổi giá vốn do phiếu nhập).
 * Công thức = `figuresByDay` (src/lib/todayMetrics.ts), cộng các ngày lại = `figuresFromOrders` của cả kỳ.
 * Người đọc (routes/salesFigures.ts) cộng bảng cho các ngày trước hôm qua, riêng hôm qua + hôm nay tính trực tiếp từ đơn nên luôn mới.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { InventoryTransaction, POSOrder, POSProduct } from '../types';
import { addDaysKey } from '../src/lib/periods';
import { dateKey } from '../src/lib/overviewMetrics';
import { figuresByDay, type SalesFigures } from '../src/lib/todayMetrics';

export const SALES_DAY_STATE_KEY = 'sales_day_summary_state';
export const SALES_DAY_SCHEMA_VERSION = 1;
const REBUILD_DAYS = 62;
const RECENT_DAYS = 3;

export interface SalesDayState {
  schemaVersion: number;
  /** Đã tính xong toàn bộ lịch sử → người đọc được phép dùng bảng. */
  ready: boolean;
  /** Tháng ('YYYY-MM') kế tiếp cần tính trong lần tính lại toàn bộ; null = chưa bắt đầu. */
  backfillNext: string | null;
  /** Mốc created_at đã xử lý đến. */
  lastSince: string | null;
  /** Ngày đã chạy lần tính lại 62 ngày. */
  lastRebuildDay: string | null;
}

export const EMPTY_SALES_DAY_STATE: SalesDayState = {
  schemaVersion: SALES_DAY_SCHEMA_VERSION,
  ready: false,
  backfillNext: null,
  lastSince: null,
  lastRebuildDay: null,
};

export interface DayRow {
  day: string;
  revenue: number;
  returns: number;
  net: number;
  cogs: number;
  orders: number;
}

export interface SalesDayStore {
  getState(): Promise<SalesDayState>;
  setState(state: SalesDayState): Promise<void>;
  loadProducts(): Promise<POSProduct[]>;
  loadTransactions(): Promise<InventoryTransaction[]>;
  loadOrders(start: string, end: string): Promise<POSOrder[]>;
  /** Ngày bán của đơn đầu tiên trong hệ thống ('YYYY-MM-DD'); null nếu chưa có đơn. */
  earliestOrderDay(): Promise<string | null>;
  /** Ngày bán của các đơn ghi vào hệ thống sau mốc `sinceIso`. */
  orderDaysWrittenSince(sinceIso: string): Promise<string[]>;
  /** Ghi đè các ngày có số; xóa dòng của ngày trong [start, end] mà không còn số. */
  writeSpan(start: string, end: string, rows: DayRow[]): Promise<void>;
}

const monthOf = (key: string) => key.slice(0, 7);
const monthStart = (month: string) => `${month}-01`;
const monthEnd = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return dateKey(new Date(y, m, 0));
};
const nextMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

/** Tính lại [start, end] và ghi vào bảng. */
export async function recomputeSpan(
  store: SalesDayStore,
  deps: { products: POSProduct[]; transactions: InventoryTransaction[] },
  start: string,
  end: string
): Promise<number> {
  const orders = await store.loadOrders(start, end);
  const perDay = figuresByDay(orders, deps.products, deps.transactions, start, end);
  const rows: DayRow[] = [];
  perDay.forEach((f, day) => rows.push({ day, revenue: f.revenue, returns: f.returns, net: f.net, cogs: f.cogs ?? 0, orders: f.orders ?? 0 }));
  await store.writeSpan(start, end, rows);
  return rows.length;
}

export interface SalesDayTickResult {
  backfilledMonths: number;
  recomputedSpans: number;
  rebuilt: boolean;
}

export async function runSalesDayTick(store: SalesDayStore, now = new Date()): Promise<SalesDayTickResult> {
  let state = { ...EMPTY_SALES_DAY_STATE, ...(await store.getState()) };
  if (state.schemaVersion !== SALES_DAY_SCHEMA_VERSION) state = { ...EMPTY_SALES_DAY_STATE };
  const today = dateKey(now);
  const startedAt = now.toISOString();
  const result: SalesDayTickResult = { backfilledMonths: 0, recomputedSpans: 0, rebuilt: false };

  const [products, transactions] = await Promise.all([store.loadProducts(), store.loadTransactions()]);
  const deps = { products, transactions };

  // 1) Tính lại toàn bộ lịch sử, từng tháng, lưu tiến độ sau mỗi tháng.
  if (!state.ready) {
    if (!state.backfillNext) {
      const first = await store.earliestOrderDay();
      state.backfillNext = first ? monthOf(first) : monthOf(today);
    }
    const lastMonth = monthOf(today);
    for (let m = state.backfillNext; m <= lastMonth; m = nextMonth(m)) {
      await recomputeSpan(store, deps, monthStart(m), monthEnd(m));
      state.backfillNext = nextMonth(m);
      result.backfilledMonths += 1;
      await store.setState(state);
    }
    state.ready = true;
    state.lastSince = startedAt;
    state.lastRebuildDay = today;
    await store.setState(state);
    return result;
  }

  // 2) Đơn mới ghi vào + vài ngày gần nhất.
  const days = new Set<string>();
  for (let i = 0; i < RECENT_DAYS; i++) days.add(addDaysKey(today, -i));
  if (state.lastSince) (await store.orderDaysWrittenSince(state.lastSince)).forEach(d => days.add(d.slice(0, 10)));
  const byMonth = new Map<string, string[]>();
  days.forEach(d => byMonth.set(monthOf(d), [...(byMonth.get(monthOf(d)) ?? []), d]));
  for (const list of byMonth.values()) {
    list.sort();
    await recomputeSpan(store, deps, list[0], list[list.length - 1]);
    result.recomputedSpans += 1;
  }

  // 3) Mỗi ngày một lần: 62 ngày gần nhất.
  if (state.lastRebuildDay !== today) {
    await recomputeSpan(store, deps, addDaysKey(today, -(REBUILD_DAYS - 1)), today);
    state.lastRebuildDay = today;
    result.rebuilt = true;
  }
  state.lastSince = startedAt;
  await store.setState(state);
  return result;
}

/* ============================================================
   Đọc: cộng bảng cho kỳ bất kỳ
   ============================================================ */

export interface DayTotals {
  revenue: number;
  returns: number;
  net: number;
  cogs: number;
  orders: number;
  rows: number;
}

export interface SalesDayReader {
  isReady(): Promise<boolean>;
  sumDays(start: string, end: string): Promise<DayTotals>;
}

export const totalsToFigures = (t: DayTotals): SalesFigures => ({
  revenue: t.revenue,
  returns: t.returns,
  net: t.net,
  cogs: t.cogs,
  profit: t.net - t.cogs,
  orders: t.orders,
});

/* ============================================================
   Cài đặt với Supabase
   ============================================================ */

type Row = Record<string, unknown>;
const PAGE = 1000;
const CHUNK = 500;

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

export function createSupabaseSalesDayStore(supabase: SupabaseClient, source: import('./salesFigures').SalesFiguresSource): SalesDayStore & SalesDayReader {
  return {
    async getState() {
      const { data } = await supabase.from('system_configs').select('value').eq('key', SALES_DAY_STATE_KEY).maybeSingle();
      return { ...EMPTY_SALES_DAY_STATE, ...((data?.value as Partial<SalesDayState>) || {}) };
    },
    async setState(state) {
      const { error } = await supabase.from('system_configs').upsert({ key: SALES_DAY_STATE_KEY, value: state });
      if (error) throw error;
    },
    loadProducts: () => source.loadProducts(),
    loadTransactions: () => source.loadTransactions(),
    loadOrders: (start, end) => source.loadOrders({ start, end }),
    async earliestOrderDay() {
      const { data, error } = await supabase.from('pos_orders').select('date').order('date', { ascending: true }).limit(1);
      if (error) throw error;
      const first = data?.[0]?.date;
      return first ? dateKey(new Date(String(first))) : null;
    },
    async orderDaysWrittenSince(sinceIso) {
      const rows = await fetchAll<Row>((from, to) =>
        supabase.from('pos_orders').select('date').gt('created_at', sinceIso).order('created_at', { ascending: true }).range(from, to)
      );
      return rows.map(r => dateKey(new Date(String(r.date)))).filter(Boolean);
    },
    async writeSpan(start, end, rows) {
      const computedAt = new Date().toISOString();
      for (let i = 0; i < rows.length; i += CHUNK) {
        const { error } = await supabase
          .from('sales_day_summary')
          .upsert(rows.slice(i, i + CHUNK).map(r => ({ ...r, computed_at: computedAt })));
        if (error) throw error;
      }
      // Ngày trong kỳ không còn số (đơn bị hủy/xóa) → xóa dòng cũ.
      const keep = new Set(rows.map(r => r.day));
      const existing = await fetchAll<Row>((from, to) =>
        supabase.from('sales_day_summary').select('day').gte('day', start).lte('day', end).order('day', { ascending: true }).range(from, to)
      );
      const stale = existing.map(r => String(r.day)).filter(d => !keep.has(d));
      for (let i = 0; i < stale.length; i += CHUNK) {
        const { error } = await supabase.from('sales_day_summary').delete().in('day', stale.slice(i, i + CHUNK));
        if (error) throw error;
      }
    },
    async isReady() {
      const state = await this.getState();
      return state.ready && state.schemaVersion === SALES_DAY_SCHEMA_VERSION;
    },
    async sumDays(start, end) {
      const rows = await fetchAll<Row>((from, to) =>
        supabase
          .from('sales_day_summary')
          .select('revenue, returns, net, cogs, orders')
          .gte('day', start)
          .lte('day', end)
          .order('day', { ascending: true })
          .range(from, to)
      );
      const t: DayTotals = { revenue: 0, returns: 0, net: 0, cogs: 0, orders: 0, rows: rows.length };
      for (const r of rows) {
        t.revenue += Number(r.revenue) || 0;
        t.returns += Number(r.returns) || 0;
        t.net += Number(r.net) || 0;
        t.cogs += Number(r.cogs) || 0;
        t.orders += Number(r.orders) || 0;
      }
      return t;
    },
  };
}

let running = false;
/** Chạy 1 nhịp; đang chạy dở thì bỏ qua (tính lại lịch sử lần đầu có thể lâu hơn 10 phút). */
export async function runSalesDayJob(supabase: SupabaseClient, source: import('./salesFigures').SalesFiguresSource, now = new Date()) {
  if (running) return null;
  running = true;
  try {
    return await runSalesDayTick(createSupabaseSalesDayStore(supabase, source), now);
  } finally {
    running = false;
  }
}
