-- 2026-10-19: Bảng tổng hợp cho 3 màn Tổng quan — Mua hàng & NCC, Khách hàng
-- (BUSINESS-SCREEN-01 màn 3–5, kế hoạch docs/02-development/KE-HOACH-3-MAN-TONG-QUAN.md).
-- Máy chủ tính sẵn trong cùng vòng chạy nền với bảng Tồn kho (routes/inventorySummary.ts);
-- màn hình chỉ đọc ra. Tính lại bất cứ lúc nào (ghi đè theo khóa chính).
-- KHÔNG lưu tên / số điện thoại khách — chỉ số đếm.
--
-- Quyền: máy chủ ghi bằng service role; người đã đăng nhập chỉ ĐỌC; anon không có quyền.

-- 1) Nhập hàng theo nhà cung cấp × tháng ------------------------------------------------
CREATE TABLE IF NOT EXISTS public.supplier_month (
  month TEXT NOT NULL,                       -- 'YYYY-MM'
  supplier_key TEXT NOT NULL,                -- 'id:<id NCC>' hoặc 'name:<tên viết thường>'
  supplier_id TEXT,
  supplier_name TEXT NOT NULL DEFAULT '',
  receipts INTEGER NOT NULL DEFAULT 0,       -- số phiếu nhập
  received_qty NUMERIC NOT NULL DEFAULT 0,
  received_value NUMERIC NOT NULL DEFAULT 0,
  returned_qty NUMERIC NOT NULL DEFAULT 0,   -- trả hàng nhà cung cấp
  returned_value NUMERIC NOT NULL DEFAULT 0,
  lot_qty NUMERIC NOT NULL DEFAULT 0,        -- đôi nhập trong tháng
  lot_sold_30d NUMERIC NOT NULL DEFAULT 0,   -- trong đó bán được trong 30 ngày kể từ ngày nhập
  lot_complete BOOLEAN NOT NULL DEFAULT false,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (month, supplier_key)
);

-- 2) Hành vi mua theo tháng ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.order_month_stats (
  month TEXT PRIMARY KEY,                    -- 'YYYY-MM'
  orders INTEGER NOT NULL DEFAULT 0,         -- đơn bán hoàn tất (không tính đơn trả)
  revenue NUMERIC NOT NULL DEFAULT 0,
  pairs NUMERIC NOT NULL DEFAULT 0,
  return_orders INTEGER NOT NULL DEFAULT 0,
  return_amount NUMERIC NOT NULL DEFAULT 0,
  with_customer INTEGER NOT NULL DEFAULT 0,  -- đơn có gắn khách
  with_staff INTEGER NOT NULL DEFAULT 0,     -- đơn có ghi người bán
  by_hour JSONB NOT NULL DEFAULT '[]'::jsonb,     -- 24 số: đơn theo giờ
  by_weekday JSONB NOT NULL DEFAULT '[]'::jsonb,  -- 7 số: CN, T2 … T7
  groups JSONB NOT NULL DEFAULT '{}'::jsonb,      -- nhóm hàng → { sold, returned }
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_supplier_month_month ON public.supplier_month (month DESC);

-- Quyền ---------------------------------------------------------------------------------
ALTER TABLE public.supplier_month ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "supplier_month_read" ON public.supplier_month;
CREATE POLICY "supplier_month_read" ON public.supplier_month FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.supplier_month FROM anon;

ALTER TABLE public.order_month_stats ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "order_month_stats_read" ON public.order_month_stats;
CREATE POLICY "order_month_stats_read" ON public.order_month_stats FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.order_month_stats FROM anon;
