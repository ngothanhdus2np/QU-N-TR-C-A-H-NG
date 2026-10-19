/**
 * Đọc số đã tính sẵn cho màn Mua hàng & NCC và Khách hàng (BUSINESS-SCREEN-01 màn 3, 5 —
 * kế hoạch docs/02-development/KE-HOACH-3-MAN-TONG-QUAN.md). Bảng do vòng chạy nền trong
 * routes/inventorySummary.ts ghi; ở đây chỉ đọc.
 */
import { Router, type RequestHandler } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { dateKey } from '../src/lib/overviewMetrics';
import { lastMonths } from './inventorySummary';

const monthsParam = (value: unknown) => Math.min(36, Math.max(1, Number(value) || 13));

export function createOverviewRouter(supabase: SupabaseClient, requireAuth: RequestHandler): Router {
  const router = Router();

  // Nhập hàng theo NCC × tháng (N tháng gần nhất).
  router.get('/api/overview/suppliers', requireAuth, async (req, res) => {
    try {
      const fromMonth = lastMonths(dateKey(new Date()), monthsParam(req.query.months))[0];
      const { data, error } = await supabase
        .from('supplier_month')
        .select('*')
        .gte('month', fromMonth)
        .order('month', { ascending: false })
        .limit(2000);
      if (error) throw error;
      res.json({ rows: data || [] });
    } catch (err) {
      console.error('[Overview] suppliers failed:', err);
      res.status(500).json({ error: 'Không đọc được số liệu nhập hàng đã tính sẵn' });
    }
  });

  // Hành vi mua theo tháng (chỉ số đếm, không có thông tin khách).
  router.get('/api/overview/orders', requireAuth, async (req, res) => {
    try {
      const fromMonth = lastMonths(dateKey(new Date()), monthsParam(req.query.months))[0];
      const { data, error } = await supabase
        .from('order_month_stats')
        .select('*')
        .gte('month', fromMonth)
        .order('month', { ascending: false })
        .limit(100);
      if (error) throw error;
      res.json({ rows: data || [] });
    } catch (err) {
      console.error('[Overview] orders failed:', err);
      res.status(500).json({ error: 'Không đọc được số liệu đơn hàng đã tính sẵn' });
    }
  });

  return router;
}
