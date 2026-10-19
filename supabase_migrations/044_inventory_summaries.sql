-- 2026-10-19: Bảng tổng hợp cho màn Tồn kho (BUSINESS-SCREEN-01 màn 2, kế hoạch
-- docs/02-development/KE-HOACH-TON-KHO-DOT-1.md). Máy chủ tính sẵn rồi ghi vào đây;
-- màn hình chỉ đọc ra. Dữ liệu gốc (pos_orders, inventory_transactions, pos_products)
-- vẫn là chuẩn — các bảng này tính lại được bất cứ lúc nào (ghi đè theo khóa chính).
--
-- Quyền: máy chủ ghi bằng service role (bỏ qua RLS); người dùng đã đăng nhập chỉ ĐỌC;
-- anon không có quyền gì. Chạy được nhiều lần không hại (IF NOT EXISTS / DROP POLICY IF EXISTS).

-- 1) Tồn kho cuối ngày theo nhóm hàng ------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory_day_group (
  day DATE NOT NULL,
  group_path TEXT NOT NULL,
  models_displayed INTEGER NOT NULL DEFAULT 0,
  models_full INTEGER NOT NULL DEFAULT 0,
  models_partial INTEGER NOT NULL DEFAULT 0,
  models_broken INTEGER NOT NULL DEFAULT 0,
  models_out INTEGER NOT NULL DEFAULT 0,
  stock_qty NUMERIC NOT NULL DEFAULT 0,
  stock_cost NUMERIC NOT NULL DEFAULT 0,
  stock_sale NUMERIC NOT NULL DEFAULT 0,
  taken_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- true = chụp lúc máy bật lại (iMac tắt qua đêm), không đúng 23:50 của ngày đó
  late BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (day, group_path)
);

-- 2) Tồn kho cuối tháng theo từng mã ---------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory_month_sku (
  month TEXT NOT NULL,              -- 'YYYY-MM'
  model_key TEXT NOT NULL,          -- id mã cha (gộp biến thể size) hoặc id hàng hóa
  sku TEXT,
  group_path TEXT NOT NULL,
  stock_qty NUMERIC NOT NULL DEFAULT 0,
  unit_cost NUMERIC NOT NULL DEFAULT 0,
  stock_cost NUMERIC NOT NULL DEFAULT 0,
  taken_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (month, model_key)
);

-- 3) Tổng hợp tháng theo nhóm hàng -----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory_month_group (
  month TEXT NOT NULL,              -- 'YYYY-MM'
  group_path TEXT NOT NULL,
  sold_qty NUMERIC NOT NULL DEFAULT 0,
  revenue NUMERIC NOT NULL DEFAULT 0,
  cogs NUMERIC NOT NULL DEFAULT 0,
  received_qty NUMERIC NOT NULL DEFAULT 0,
  received_value NUMERIC NOT NULL DEFAULT 0,
  lot_qty NUMERIC NOT NULL DEFAULT 0,       -- đôi nhập trong tháng
  lot_sold_30d NUMERIC NOT NULL DEFAULT 0,  -- trong đó bán được trong 30 ngày kể từ ngày nhập
  lot_complete BOOLEAN NOT NULL DEFAULT false,
  stock_open_cost NUMERIC,                  -- tiền tồn đầu tháng (null = chưa có số chốt)
  stock_close_cost NUMERIC,                 -- tiền tồn cuối tháng
  source TEXT NOT NULL DEFAULT 'app',       -- 'app' | 'kiotviet_xnt' (đợt 2)
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (month, group_path)
);

CREATE INDEX IF NOT EXISTS idx_inventory_day_group_day ON public.inventory_day_group (day DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_month_group_month ON public.inventory_month_group (month DESC);

-- Quyền ---------------------------------------------------------------------------------
ALTER TABLE public.inventory_day_group ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inventory_day_group_read" ON public.inventory_day_group;
CREATE POLICY "inventory_day_group_read" ON public.inventory_day_group FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.inventory_day_group FROM anon;

ALTER TABLE public.inventory_month_sku ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inventory_month_sku_read" ON public.inventory_month_sku;
CREATE POLICY "inventory_month_sku_read" ON public.inventory_month_sku FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.inventory_month_sku FROM anon;

ALTER TABLE public.inventory_month_group ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inventory_month_group_read" ON public.inventory_month_group;
CREATE POLICY "inventory_month_group_read" ON public.inventory_month_group FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.inventory_month_group FROM anon;
