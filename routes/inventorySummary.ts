/**
 * Chốt số tồn kho & tổng hợp tháng (BUSINESS-SCREEN-01 màn 2 — kế hoạch
 * docs/02-development/KE-HOACH-TON-KHO-DOT-1.md, công thức FORMULAS.md mục 15).
 *
 * Chạy trên máy chủ iMac, mỗi 10 phút một nhịp (server.ts):
 * - Sau 23:50 mà hôm nay chưa chốt → chụp tồn kho theo nhóm (+ theo mã nếu là ngày cuối tháng).
 * - Máy tắt qua đêm → nhịp đầu tiên sau khi bật chụp bù cho HÔM QUA, đánh dấu `late`
 *   (tồn kho chỉ chụp được tại thời điểm chụp; bán / nhập thì luôn tính lại được).
 * - Đơn hàng / phiếu nhập MỚI GHI VÀO (nhập file KiotViet, bán POS…) → tháng của chúng vào hàng
 *   chờ tính lại; mỗi nhịp tính lại tối đa 1 tháng để không làm nặng máy.
 * - Lần chạy đầu tiên: xếp hàng 13 tháng gần nhất để có ngay lịch sử bán / nhập theo nhóm.
 * - Mỗi lần tính lại 1 tháng cũng tính luôn 2 bảng của màn Mua hàng & NCC / Khách hàng
 *   (`supplier_month`, `order_month_stats` — FORMULAS.md mục 16, 18). Thêm bảng mới → tăng
 *   SUMMARY_SCHEMA_VERSION để nhịp kế tiếp tự tính lại 13 tháng.
 *
 * Dữ liệu gốc vẫn là chuẩn: mọi bảng tổng hợp ghi đè theo khóa (ngày/tháng, nhóm/mã), tính lại
 * bao nhiêu lần cũng ra cùng kết quả.
 */
import { Router, type Request, type RequestHandler } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { InventoryTransaction, POSOrder, POSProduct } from '../types';
import {
  buildDayGroupRows,
  buildMonthGroupRows,
  buildMonthSkuRows,
  monthsTouched,
  type DayGroupRow,
  type MonthGroupRow,
  type MonthSkuRow,
} from '../src/lib/inventoryMetrics';
import { buildOrderMonthRow, buildSupplierMonthRows, type OrderMonthRow, type SupplierMonthRow } from '../src/lib/overviewScreens';
import { addDaysKey } from '../src/lib/periods';
import { dateKey } from '../src/lib/overviewMetrics';

/* ============================================================
   Trạng thái & kho dữ liệu (tách ra để test không cần Supabase)
   ============================================================ */

export interface SummaryState {
  /** Ngày đã chụp tồn kho gần nhất (YYYY-MM-DD). */
  lastSnapshotDay: string | null;
  /** Tháng (YYYY-MM) đang chờ tính lại tổng hợp. */
  pendingMonths: string[];
  /** Mốc quét đơn / phiếu mới ghi vào (ISO). */
  lastScanAt: string | null;
  /** Lần tính lại tháng gần nhất (ISO) — để màn hình ghi "số liệu tính lúc …". */
  lastComputedAt: string | null;
  /** Phiên bản bộ bảng tổng hợp đã tính (thiếu = 1: chỉ bảng Tồn kho). */
  schemaVersion?: number;
}

/** 1 = bảng Tồn kho (044) · 2 = thêm supplier_month + order_month_stats (045). */
export const SUMMARY_SCHEMA_VERSION = 2;

export const EMPTY_STATE: SummaryState = { lastSnapshotDay: null, pendingMonths: [], lastScanAt: null, lastComputedAt: null };

export interface MonthGroupWrite extends MonthGroupRow {
  stock_open_cost: number | null;
  stock_close_cost: number | null;
  source: 'app';
}

export interface SummaryStore {
  getState(): Promise<SummaryState>;
  setState(state: SummaryState): Promise<void>;
  loadProducts(): Promise<POSProduct[]>;
  /** Đơn có ngày trong [fromKey, toKey]. */
  loadOrders(fromKey: string, toKey: string): Promise<POSOrder[]>;
  /** Phiếu nhập có ngày trong [fromKey, toKey]. */
  loadImports(fromKey: string, toKey: string): Promise<InventoryTransaction[]>;
  /** Phiếu nhập + phiếu trả hàng nhà cung cấp (kèm NCC, tiền, trạng thái) trong [fromKey, toKey]. */
  loadSupplierTxns(fromKey: string, toKey: string): Promise<InventoryTransaction[]>;
  /** Ngày (đơn + phiếu nhập) của các dòng ghi vào sau mốc `sinceIso`. */
  datesWrittenSince(sinceIso: string): Promise<string[]>;
  replaceDayGroup(day: string, rows: DayGroupRow[], late: boolean): Promise<void>;
  replaceMonthSku(month: string, rows: MonthSkuRow[]): Promise<void>;
  replaceMonthGroup(month: string, rows: MonthGroupWrite[]): Promise<void>;
  replaceSupplierMonth(month: string, rows: SupplierMonthRow[]): Promise<void>;
  replaceOrderMonth(row: OrderMonthRow): Promise<void>;
  /** Tiền tồn theo nhóm của ngày đã chụp (null = chưa chụp ngày đó). */
  dayGroupCosts(day: string): Promise<Map<string, number> | null>;
}

/* ============================================================
   Tính toán
   ============================================================ */

const monthOf = (day: string) => day.slice(0, 7);
const monthStart = (month: string) => `${month}-01`;
const monthEndKey = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};
const isMonthEnd = (day: string) => monthEndKey(monthOf(day)) === day;
export const lastMonths = (todayKey: string, count: number) => {
  const out: string[] = [];
  let [y, m] = todayKey.slice(0, 7).split('-').map(Number);
  for (let i = 0; i < count; i++) {
    out.unshift(`${y}-${String(m).padStart(2, '0')}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return out;
};
const mergeMonths = (a: string[], b: string[]) => Array.from(new Set([...a, ...b])).sort();

export async function snapshotDay(store: SummaryStore, day: string, late: boolean) {
  const products = await store.loadProducts();
  await store.replaceDayGroup(day, buildDayGroupRows(products, day), late);
  if (isMonthEnd(day)) await store.replaceMonthSku(monthOf(day), buildMonthSkuRows(products, monthOf(day)));
}

export async function recomputeMonth(store: SummaryStore, month: string, todayKey: string) {
  const start = monthStart(month);
  const end = monthEndKey(month);
  // Lô nhập trong tháng cần thêm 30 ngày bán sau đó.
  const salesTo = addDaysKey(end, 30) < todayKey ? addDaysKey(end, 30) : todayKey;
  const [products, orders, imports, supplierTxns, open, close] = await Promise.all([
    store.loadProducts(),
    store.loadOrders(start, salesTo),
    store.loadImports(start, end),
    store.loadSupplierTxns(start, end),
    store.dayGroupCosts(addDaysKey(start, -1)),
    end <= todayKey ? store.dayGroupCosts(end) : Promise.resolve(null),
  ]);
  const rows: MonthGroupWrite[] = buildMonthGroupRows(products, orders, imports, month, todayKey).map(row => ({
    ...row,
    stock_open_cost: open ? (open.get(row.group_path) ?? 0) : null,
    stock_close_cost: close ? (close.get(row.group_path) ?? 0) : null,
    source: 'app',
  }));
  // Nhóm có tồn nhưng tháng đó không bán / không nhập vẫn cần dòng để tính tiền tồn bình quân.
  const seen = new Set(rows.map(r => r.group_path));
  for (const source of [open, close]) {
    source?.forEach((_, group) => {
      if (seen.has(group)) return;
      seen.add(group);
      rows.push({
        month,
        group_path: group,
        sold_qty: 0,
        revenue: 0,
        cogs: 0,
        received_qty: 0,
        received_value: 0,
        lot_qty: 0,
        lot_sold_30d: 0,
        lot_complete: addDaysKey(end, 30) <= todayKey,
        stock_open_cost: open ? (open.get(group) ?? 0) : null,
        stock_close_cost: close ? (close.get(group) ?? 0) : null,
        source: 'app',
      });
    });
  }
  await store.replaceMonthGroup(month, rows);
  // Bảng của màn Mua hàng / Khách hàng: lỗi ở đây (vd chưa chạy migration 045) không được chặn số Tồn kho.
  try {
    await store.replaceSupplierMonth(month, buildSupplierMonthRows(products, orders, supplierTxns, month, todayKey));
    await store.replaceOrderMonth(buildOrderMonthRow(orders, products, month));
  } catch (err) {
    console.error(`[Overview] supplier/order summary ${month} failed:`, err);
    // Cố ý không chặn số Tồn kho — nhưng báo lên sổ sự kiện để đèn không xanh giả (SYSTEM-MAP-01)
    runWarnings.push(`Tháng ${month}: không cập nhật được bảng tổng hợp Mua hàng/Khách hàng (${err instanceof Error ? err.message : String(err)})`);
  }
}

// Cảnh báo "nuốt lỗi có chủ đích" trong một nhịp chạy; server.ts lấy ra bằng consumeSummaryWarnings().
let runWarnings: string[] = [];
export function consumeSummaryWarnings(): string[] {
  const out = runWarnings;
  runWarnings = [];
  return out;
}

export interface TickResult {
  snapshot?: { day: string; late: boolean };
  recomputed?: string;
  queued: string[];
}

const SNAPSHOT_AFTER_MINUTES = 23 * 60 + 50;

/** Một nhịp hẹn giờ. `now` = giờ máy chủ (iMac đặt giờ Việt Nam). */
export async function runInventorySummaryTick(store: SummaryStore, now: Date): Promise<TickResult> {
  const today = dateKey(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const state: SummaryState = { ...EMPTY_STATE, ...(await store.getState()) };
  const result: TickResult = { queued: [] };

  // Lần đầu (hoặc vừa thêm bảng tổng hợp mới): có ngay lịch sử 13 tháng; từ nay chỉ quét dòng mới.
  if (!state.lastScanAt || (state.schemaVersion ?? 1) < SUMMARY_SCHEMA_VERSION) {
    state.pendingMonths = mergeMonths(state.pendingMonths, lastMonths(today, 13));
    state.schemaVersion = SUMMARY_SCHEMA_VERSION;
  }
  if (state.lastScanAt) {
    const dates = await store.datesWrittenSince(state.lastScanAt);
    const touched = monthsTouched(dates).filter(m => m <= monthOf(today));
    state.pendingMonths = mergeMonths(state.pendingMonths, touched);
  }
  state.lastScanAt = now.toISOString();

  if (minutes >= SNAPSHOT_AFTER_MINUTES) {
    if (state.lastSnapshotDay !== today) {
      await snapshotDay(store, today, false);
      state.lastSnapshotDay = today;
      result.snapshot = { day: today, late: false };
      state.pendingMonths = mergeMonths(state.pendingMonths, [monthOf(today)]);
    }
  } else {
    const yesterday = addDaysKey(today, -1);
    if (state.lastSnapshotDay && state.lastSnapshotDay < yesterday) {
      await snapshotDay(store, yesterday, true);
      state.lastSnapshotDay = yesterday;
      result.snapshot = { day: yesterday, late: true };
      state.pendingMonths = mergeMonths(state.pendingMonths, [monthOf(yesterday)]);
    }
  }

  const next = state.pendingMonths.shift();
  if (next) {
    await recomputeMonth(store, next, today);
    result.recomputed = next;
    state.lastComputedAt = now.toISOString();
  }
  result.queued = [...state.pendingMonths];
  await store.setState(state);
  return result;
}

/** Xếp hàng tính lại các tháng (nút "Tính lại"). */
export async function queueMonths(store: SummaryStore, months: string[]) {
  const state: SummaryState = { ...EMPTY_STATE, ...(await store.getState()) };
  state.pendingMonths = mergeMonths(state.pendingMonths, months);
  await store.setState(state);
  return state.pendingMonths;
}

/* ============================================================
   Kho dữ liệu Supabase
   ============================================================ */

const STATE_KEY = 'inventory_summary_state';
const CHUNK = 500;

/** Lấy hết các trang (PostgREST tự giới hạn mỗi lần ≤ 1000 dòng). */
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  const size = 1000;
  for (let from = 0; ; ) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw error;
    const rows = data || [];
    out.push(...rows);
    if (rows.length === 0) break;
    from += rows.length;
  }
  return out;
}

async function insertChunks(supabase: SupabaseClient, table: string, rows: object[]) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await supabase.from(table).insert(rows.slice(i, i + CHUNK));
    if (error) throw error;
  }
}

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v) || 0;

export function createSupabaseSummaryStore(supabase: SupabaseClient): SummaryStore {
  const nextDay = (key: string) => addDaysKey(key, 1);
  return {
    async getState() {
      const { data } = await supabase.from('system_configs').select('value').eq('key', STATE_KEY).maybeSingle();
      return { ...EMPTY_STATE, ...((data?.value as Partial<SummaryState>) || {}) };
    },
    async setState(state) {
      const { error } = await supabase.from('system_configs').upsert({ key: STATE_KEY, value: state });
      if (error) throw error;
    },
    async loadProducts() {
      const rows = await fetchAll<Row>((from, to) =>
        supabase
          .from('pos_products')
          .select('id, sku, name, category_path, import_price, sale_price, stock, status, product_type, is_parent, parent_id, created_at')
          .order('id', { ascending: true })
          .range(from, to)
      );
      return rows.map(
        r =>
          ({
            id: String(r.id),
            sku: String(r.sku ?? ''),
            name: String(r.name ?? ''),
            categoryId: '',
            categoryPath: (r.category_path as string) || '',
            importPrice: num(r.import_price),
            salePrice: num(r.sale_price),
            stock: num(r.stock),
            minStock: 0,
            unit: '',
            status: (r.status as POSProduct['status']) || 'Active',
            productType: (r.product_type as string) || undefined,
            isParent: Boolean(r.is_parent),
            parentId: (r.parent_id as string) || undefined,
            createdAt: (r.created_at as string) || undefined,
          }) as unknown as POSProduct
      );
    },
    async loadOrders(fromKey, toKey) {
      const rows = await fetchAll<Row>((from, to) =>
        supabase
          .from('pos_orders')
          .select('id, date, items, status, is_return, total_amount, final_amount, customer_id, staff_id')
          .gte('date', fromKey)
          .lt('date', nextDay(toKey))
          .order('date', { ascending: true })
          .range(from, to)
      );
      return rows.map(
        r =>
          ({
            id: String(r.id),
            date: String(r.date),
            items: Array.isArray(r.items) ? r.items : [],
            status: (r.status as string) || 'completed',
            isReturn: Boolean(r.is_return),
            totalAmount: num(r.total_amount),
            finalAmount: num(r.final_amount),
            customerId: (r.customer_id as string) || undefined,
            staffId: (r.staff_id as string) || '',
          }) as unknown as POSOrder
      );
    },
    async loadImports(fromKey, toKey) {
      const rows = await fetchAll<Row>((from, to) =>
        supabase
          .from('inventory_transactions')
          .select('id, date, type, items')
          .eq('type', 'Import')
          .gte('date', fromKey)
          .lt('date', nextDay(toKey))
          .order('date', { ascending: true })
          .range(from, to)
      );
      return rows.map(
        r => ({ id: String(r.id), date: String(r.date), type: 'Import', items: Array.isArray(r.items) ? r.items : [] }) as unknown as InventoryTransaction
      );
    },
    async loadSupplierTxns(fromKey, toKey) {
      const rows = await fetchAll<Row>((from, to) =>
        supabase
          .from('inventory_transactions')
          .select('id, date, type, items, supplier_id, supplier_name, total_amount, status')
          .in('type', ['Import', 'PurchaseReturn'])
          .gte('date', fromKey)
          .lt('date', nextDay(toKey))
          .order('date', { ascending: true })
          .range(from, to)
      );
      return rows.map(
        r =>
          ({
            id: String(r.id),
            date: String(r.date),
            type: r.type as InventoryTransaction['type'],
            items: Array.isArray(r.items) ? r.items : [],
            supplierId: (r.supplier_id as string) || undefined,
            supplierName: (r.supplier_name as string) || undefined,
            totalAmount: num(r.total_amount),
            status: (r.status as InventoryTransaction['status']) || undefined,
          }) as unknown as InventoryTransaction
      );
    },
    async datesWrittenSince(sinceIso) {
      const [orders, txns] = await Promise.all([
        fetchAll<Row>((from, to) =>
          supabase.from('pos_orders').select('date').gt('created_at', sinceIso).order('created_at', { ascending: true }).range(from, to)
        ),
        fetchAll<Row>((from, to) =>
          supabase
            .from('inventory_transactions')
            .select('date')
            .gt('created_at', sinceIso)
            .order('created_at', { ascending: true })
            .range(from, to)
        ),
      ]);
      return [...orders, ...txns].map(r => String(r.date || '')).filter(Boolean);
    },
    async replaceDayGroup(day, rows, late) {
      const { error } = await supabase.from('inventory_day_group').delete().eq('day', day);
      if (error) throw error;
      const takenAt = new Date().toISOString();
      await insertChunks(supabase, 'inventory_day_group', rows.map(r => ({ ...r, late, taken_at: takenAt })));
    },
    async replaceMonthSku(month, rows) {
      const { error } = await supabase.from('inventory_month_sku').delete().eq('month', month);
      if (error) throw error;
      await insertChunks(supabase, 'inventory_month_sku', rows);
    },
    async replaceMonthGroup(month, rows) {
      const { error } = await supabase.from('inventory_month_group').delete().eq('month', month).eq('source', 'app');
      if (error) throw error;
      const computedAt = new Date().toISOString();
      await insertChunks(supabase, 'inventory_month_group', rows.map(r => ({ ...r, computed_at: computedAt })));
    },
    async replaceSupplierMonth(month, rows) {
      const { error } = await supabase.from('supplier_month').delete().eq('month', month);
      if (error) throw error;
      const computedAt = new Date().toISOString();
      await insertChunks(supabase, 'supplier_month', rows.map(r => ({ ...r, computed_at: computedAt })));
    },
    async replaceOrderMonth(row) {
      const { error } = await supabase.from('order_month_stats').upsert({ ...row, computed_at: new Date().toISOString() });
      if (error) throw error;
    },
    async dayGroupCosts(day) {
      const { data, error } = await supabase.from('inventory_day_group').select('group_path, stock_cost').eq('day', day);
      if (error) throw error;
      if (!data || data.length === 0) return null;
      return new Map(data.map(r => [String(r.group_path), num(r.stock_cost)]));
    },
  };
}

/* ============================================================
   Hẹn giờ + API
   ============================================================ */

let running = false;

/** Gọi từ server.ts mỗi 10 phút. Không chạy chồng nhịp. */
export async function runInventorySummaryJob(supabase: SupabaseClient, now = new Date()) {
  if (running) return null;
  running = true;
  try {
    return await runInventorySummaryTick(createSupabaseSummaryStore(supabase), now);
  } finally {
    running = false;
  }
}

async function callerRole(supabase: SupabaseClient, req: Request): Promise<{ ok: boolean; actor: Row | null; error?: string }> {
  const authHeader = req.headers.authorization;
  const jwt = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!jwt) return { ok: true, actor: null }; // dev/LAN local đã qua requireAuth, giống pattern audit-logs
  const { data: { user }, error } = await supabase.auth.getUser(jwt);
  if (error || !user) return { ok: false, actor: null, error: 'Phiên đăng nhập không hợp lệ' };
  const role = String(user.user_metadata?.role ?? 'cashier').toLowerCase();
  const actor = { actorId: user.id, actorName: String(user.user_metadata?.display_name || user.email || ''), actorRole: role };
  if (role !== 'owner' && role !== 'manager') return { ok: false, actor, error: 'Chỉ chủ cửa hàng hoặc quản lý mới được tính lại số liệu.' };
  return { ok: true, actor };
}

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function createInventoryRouter(supabase: SupabaseClient, requireAuth: RequestHandler): Router {
  const router = Router();

  // Số liệu đã tính sẵn: tổng hợp tháng (N tháng gần nhất) + trạng thái chốt + ngày cùng kỳ năm trước.
  router.get('/api/inventory/summary', requireAuth, async (req, res) => {
    try {
      const months = Math.min(36, Math.max(1, Number(req.query.months) || 13));
      const today = dateKey(new Date());
      const fromMonth = lastMonths(today, months)[0];
      const yearAgo = addDaysKey(today, -365);
      const store = createSupabaseSummaryStore(supabase);
      const [state, monthRows, yearAgoRows, valueRows] = await Promise.all([
        store.getState(),
        supabase.from('inventory_month_group').select('*').gte('month', fromMonth).order('month', { ascending: false }).limit(2000),
        supabase.from('inventory_day_group').select('group_path, stock_cost, models_displayed, models_full').eq('day', yearAgo),
        // Giá trị kho từng tháng (nhập từ KiotViet). Chưa tạo bảng → bỏ qua, biểu đồ chỉ dùng số app chốt.
        supabase.from('inventory_value_month').select('month, stock_value, note').order('month', { ascending: true }).limit(240),
      ]);
      if (monthRows.error) throw monthRows.error;
      res.json({
        state,
        monthGroups: monthRows.data || [],
        yearAgo: { day: yearAgo, groups: yearAgoRows.data || [] },
        valueHistory: valueRows.error ? [] : valueRows.data || [],
      });
    } catch (err) {
      console.error('[Inventory] summary failed:', err);
      res.status(500).json({ error: 'Không đọc được số liệu tồn kho đã tính sẵn' });
    }
  });

  // Nút "Tính lại" — chỉ chủ / quản lý; ghi nhật ký.
  router.post('/api/inventory/recompute', requireAuth, async (req, res) => {
    const caller = await callerRole(supabase, req);
    if (!caller.ok) return res.status(403).json({ error: caller.error });
    const from = String(req.body?.from || '');
    const to = String(req.body?.to || from);
    if (!MONTH_RE.test(from) || !MONTH_RE.test(to) || from > to) return res.status(400).json({ error: 'Khoảng tháng không hợp lệ' });
    const months: string[] = [];
    for (let m = from; m <= to && months.length < 36; ) {
      months.push(m);
      const [y, mm] = m.split('-').map(Number);
      m = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, '0')}`;
    }
    try {
      const queued = await queueMonths(createSupabaseSummaryStore(supabase), months);
      await supabase.from('audit_logs').insert({
        table_name: 'inventory_summaries',
        record_id: `${from}..${to}`,
        action: 'recompute',
        snapshot: { months, ...(caller.actor || {}) },
      });
      // Chạy ngay 1 nhịp ở nền; phần còn lại theo nhịp 10 phút.
      runInventorySummaryJob(supabase).catch(e => console.error('[Inventory] recompute tick failed:', e));
      res.json({ ok: true, queued });
    } catch (err) {
      console.error('[Inventory] recompute failed:', err);
      res.status(500).json({ error: 'Không xếp được lịch tính lại' });
    }
  });

  return router;
}
