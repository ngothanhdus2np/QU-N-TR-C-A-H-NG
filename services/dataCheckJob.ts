/**
 * Chạy các phép kiểm tra số liệu (CHỈ ĐỌC). Giới hạn đọc 2000 dòng/bảng theo quy tắc codebase.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  checkCancelledStillDeducted,
  checkNegativeStock,
  checkOrderTotals,
  checkReturnsWithoutStock,
  checkRevenueVsOrders,
  vnDateKey,
  type CheckOrder,
  type DataCheckResult,
} from './dataChecks';

const LIMIT = 2000;
const WINDOW_DAYS = 45;
const CHUNK = 150;

function must<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`Không đọc được ${what}: ${res.error.message}`);
  return (res.data ?? []) as T;
}

export async function runDataChecks(supabase: SupabaseClient): Promise<DataCheckResult> {
  const since = new Date(Date.now() - WINDOW_DAYS * 24 * 3600 * 1000);
  const windowStartKey = vnDateKey(since.toISOString())!;

  const orders = must<CheckOrder[]>(
    await supabase
      .from('pos_orders')
      .select('id,order_code,date,status,is_return,total_amount,items')
      .gte('created_at', since.toISOString())
      .order('created_at', { ascending: false })
      .limit(LIMIT),
    'đơn hàng'
  );
  const truncated = orders.length >= LIMIT;

  const revenue = must<{ date: string; total_gross_revenue: number | null }[]>(
    await supabase
      .from('revenue_records')
      .select('date,total_gross_revenue')
      .gte('date', windowStartKey)
      .order('date', { ascending: false })
      .limit(LIMIT),
    'doanh thu ngày'
  );

  const products = must<{ name: string | null; sku: string | null; stock: number | null }[]>(
    await supabase.from('pos_products').select('name,sku,stock').lt('stock', 0).limit(200),
    'tồn kho'
  );

  const cancelled = orders.filter(o => (o.status ?? '') === 'cancelled' && !o.is_return);
  const returns = orders.filter(o => o.is_return);
  const refIds = [...new Set([...cancelled, ...returns].map(o => o.id))];
  const txs: { reference_id: string | null; status: string | null }[] = [];
  for (let i = 0; i < refIds.length; i += CHUNK) {
    const part = must<{ reference_id: string | null; status: string | null }[]>(
      await supabase
        .from('inventory_transactions')
        .select('reference_id,status')
        .in('reference_id', refIds.slice(i, i + CHUNK))
        .limit(LIMIT),
      'phiếu kho'
    );
    txs.push(...part);
  }

  return {
    scannedOrders: orders.length,
    truncated,
    findings: [
      checkRevenueVsOrders(orders, revenue, windowStartKey),
      checkNegativeStock(products),
      checkOrderTotals(orders),
      checkReturnsWithoutStock(returns, txs),
      checkCancelledStillDeducted(cancelled, txs),
    ],
  };
}
