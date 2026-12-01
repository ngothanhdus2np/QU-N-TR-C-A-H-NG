// Dựng lại revenue_records từ pos_orders (ghi đè tuyệt đối theo ngày).
// Đơn bán tại quầy vẫn cộng dồn trong hàm SQL — đường đó không đi qua đây.
// File báo cáo tổng của KiotViet không được gọi hàm này; nó chỉ vào kiotviet_report_days.

import type { SupabaseClient } from '@supabase/supabase-js';
import { addOrderToDayRevenue, emptyDayRevenue, netFromDay, type DayRevenueParts } from '../src/lib/revenueFromOrders';

type DbOrder = {
  date: string;
  total_amount: number | null;
  discount: number | null;
  final_amount: number | null;
  is_return: boolean | null;
  status: string | null;
};

export type KiotVietReportSource = 'theo_thoi_gian' | 'theo_loi_nhuan' | 'sync_api';

export interface KiotVietReportDay {
  date: string;
  gross: number;
  discount: number;
  returns: number;
  net: number;
  cogs: number;
  profit: number;
}

const dayAfter = (iso: string): string => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + 1);
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${dt.getFullYear()}-${mm}-${dd}`;
};

const round = (n: number) => Math.round(n);

async function loadOrdersBetween(
  supabase: SupabaseClient,
  from: string,
  toExclusive: string
): Promise<DbOrder[]> {
  const rows: DbOrder[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from('pos_orders')
      .select('date, total_amount, discount, final_amount, is_return, status')
      .gte('date', from)
      .lt('date', toExclusive)
      .or('status.is.null,status.neq.cancelled')
      .range(offset, offset + 999);
    if (error) throw new Error(error.message);
    const chunk = (data ?? []) as DbOrder[];
    rows.push(...chunk);
    if (chunk.length < 1000) break;
    offset += 1000;
  }
  return rows;
}

function bucketOrders(orders: DbOrder[]): Map<string, DayRevenueParts> {
  const byDay = new Map<string, DayRevenueParts>();
  for (const order of orders) {
    const day = String(order.date || '').slice(0, 10);
    if (!day) continue;
    let agg = byDay.get(day);
    if (!agg) {
      agg = emptyDayRevenue();
      byDay.set(day, agg);
    }
    addOrderToDayRevenue(agg, {
      totalAmount: order.total_amount,
      discount: order.discount,
      finalAmount: order.final_amount,
      isReturn: order.is_return,
      status: order.status,
    });
  }
  return byDay;
}

async function writeDays(
  supabase: SupabaseClient,
  days: Map<string, DayRevenueParts>
): Promise<number> {
  const keys = [...days.keys()];
  if (keys.length === 0) return 0;
  const idByDate = new Map<string, string>();
  const { data: existing, error: readError } = await supabase
    .from('revenue_records')
    .select('id, date')
    .in('date', keys);
  if (readError) throw new Error(readError.message);
  for (const row of (existing ?? []) as Array<{ id: string; date: string }>) {
    idByDate.set(String(row.date).slice(0, 10), row.id);
  }

  const payload = keys.map(day => {
    const agg = days.get(day)!;
    const gross = round(agg.gross);
    const discount = round(agg.discount);
    const returns = round(agg.returns);
    const other = round(agg.other);
    return {
      id: idByDate.get(day) ?? crypto.randomUUID(),
      date: day,
      total_gross_revenue: gross,
      discount,
      net_revenue: round(netFromDay(agg)),
      returns_value: returns,
      revenue_other: other,
    };
  });

  const BATCH = 500;
  for (let i = 0; i < payload.length; i += BATCH) {
    const { error } = await supabase.from('revenue_records').upsert(payload.slice(i, i + BATCH), {
      onConflict: 'date',
    });
    if (error) throw new Error(error.message);
  }
  return payload.length;
}

/** Ghi đè các ngày được chỉ định. Ngày không còn đơn thì đưa các cột doanh thu về 0, không đụng giá vốn. */
export async function rebuildRevenueDays(
  supabase: SupabaseClient,
  dates: string[]
): Promise<{ daysRebuilt: number; net: number }> {
  const unique = [...new Set(dates.map(d => d.slice(0, 10)).filter(Boolean))].sort();
  if (unique.length === 0) return { daysRebuilt: 0, net: 0 };
  const orders = await loadOrdersBetween(supabase, unique[0], dayAfter(unique[unique.length - 1]));
  const found = bucketOrders(orders);
  const days = new Map<string, DayRevenueParts>();
  for (const day of unique) days.set(day, found.get(day) ?? emptyDayRevenue());
  const daysRebuilt = await writeDays(supabase, days);
  let net = 0;
  for (const agg of days.values()) net += round(netFromDay(agg));
  return { daysRebuilt, net };
}

/**
 * Dựng lại những ngày TRONG THÁNG đang có đơn.
 * Không xóa ngày chỉ có số báo cáo tổng cũ — xóa nhầm sẽ mất lịch sử chưa có hóa đơn.
 */
export async function rebuildRevenueMonth(
  supabase: SupabaseClient,
  month: string
): Promise<{ daysRebuilt: number; net: number }> {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('month phải là YYYY-MM');
  const [y, m] = month.split('-').map(Number);
  const lastDayNum = new Date(y, m, 0).getDate();
  const from = `${month}-01`;
  const last = `${month}-${String(lastDayNum).padStart(2, '0')}`;
  const orders = await loadOrdersBetween(supabase, from, dayAfter(last));
  const days = bucketOrders(orders);
  const daysRebuilt = await writeDays(supabase, days);
  let net = 0;
  for (const agg of days.values()) net += round(netFromDay(agg));
  return { daysRebuilt, net };
}

/** Số KiotViet đã cộng sẵn — chỉ để đối soát, không ghi sổ. */
export async function saveKiotVietReportDays(
  supabase: SupabaseClient,
  source: KiotVietReportSource,
  rows: KiotVietReportDay[]
): Promise<number> {
  if (rows.length === 0) return 0;
  const payload = rows.map(row => ({
    date: row.date.slice(0, 10),
    source,
    total_gross: round(row.gross),
    discount: round(Math.abs(row.discount)),
    returns_value: round(Math.abs(row.returns)),
    net_revenue: round(row.net),
    total_cogs: round(row.cogs),
    gross_profit: round(row.profit),
    imported_at: new Date().toISOString(),
  }));
  const BATCH = 500;
  for (let i = 0; i < payload.length; i += BATCH) {
    const { error } = await supabase.from('kiotviet_report_days').upsert(payload.slice(i, i + BATCH), {
      onConflict: 'date,source',
    });
    if (error) {
      throw new Error(
        `${error.message}. Chạy supabase_migrations/049_kiotviet_report_days.sql trên Supabase trước khi nhập báo cáo tổng.`
      );
    }
  }
  return payload.length;
}
