-- 2026-10-20: Giá trị kho từng tháng (biểu đồ ở trang Tồn kho — FORMULAS.md mục 21).
-- Nhập từ báo cáo "Giá trị kho" của KiotViet (mỗi tháng 1 file xuất cuối tháng); chỉ lưu TỔNG theo tháng,
-- không lưu từng mã. Ghi đè theo khóa tháng nên nhập lại bao nhiêu lần cũng ra cùng kết quả.
-- Quyền: máy chủ ghi bằng service role; người đã đăng nhập chỉ ĐỌC; anon không có quyền.
CREATE TABLE IF NOT EXISTS public.inventory_value_month (
  month TEXT PRIMARY KEY,                    -- 'YYYY-MM'
  stock_value NUMERIC NOT NULL,              -- giá trị kho cuối tháng theo giá vốn (đồng)
  sku_count INTEGER,                         -- số mã trong báo cáo
  adjusted_value NUMERIC NOT NULL DEFAULT 0, -- số tiền đã loại khỏi báo cáo gốc (dòng nghi nhập nhầm), 0 = không loại
  note TEXT,
  source TEXT NOT NULL DEFAULT 'kiotviet_gia_tri_kho',
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.inventory_value_month ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "inventory_value_month_read" ON public.inventory_value_month;
CREATE POLICY "inventory_value_month_read" ON public.inventory_value_month FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.inventory_value_month FROM anon;
