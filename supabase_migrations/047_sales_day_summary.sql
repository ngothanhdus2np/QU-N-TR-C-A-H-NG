-- 2026-10-21: Bảng tổng theo NGÀY cho 6 ô trang Tổng quan (OVERVIEW-SERVER-02).
-- Máy chủ tính sẵn trong vòng chạy nền (routes/salesDaySummary.ts) bằng đúng hàm của trình duyệt (figuresByDay);
-- kỳ dài (năm, quý, tháng cũ, cùng kỳ năm trước) chỉ cộng bảng này thay vì đọc hàng chục nghìn đơn.
-- Ngày không có đơn thì không có dòng. Tính lại bất cứ lúc nào (ghi đè theo khóa chính).
--
-- Quyền: máy chủ ghi bằng service role; người đã đăng nhập chỉ ĐỌC; anon không có quyền.

CREATE TABLE IF NOT EXISTS public.sales_day_summary (
  day TEXT PRIMARY KEY,                      -- 'YYYY-MM-DD'
  revenue NUMERIC NOT NULL DEFAULT 0,        -- doanh thu bán hàng (sau giảm giá, trước trừ trả hàng)
  returns NUMERIC NOT NULL DEFAULT 0,        -- giá trị hàng trả
  net NUMERIC NOT NULL DEFAULT 0,            -- doanh thu thuần = revenue − returns
  cogs NUMERIC NOT NULL DEFAULT 0,           -- giá vốn đã trừ giá vốn hàng trả
  orders INTEGER NOT NULL DEFAULT 0,         -- số hóa đơn bán (không tính đơn trả)
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.sales_day_summary ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sales_day_summary_read" ON public.sales_day_summary;
CREATE POLICY "sales_day_summary_read" ON public.sales_day_summary FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.sales_day_summary FROM anon;
