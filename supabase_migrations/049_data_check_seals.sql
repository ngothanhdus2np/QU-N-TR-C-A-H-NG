-- 2026-11-12: Niêm phong số liệu bán hàng đã kiểm tra (DATA-CHECK-01) — trang Cài đặt › Dữ liệu › Kiểm tra số liệu.
-- Mỗi tháng đã kết thúc và đã được chủ cửa hàng đối chiếu có thể "niêm phong": lưu lại con số tại lúc đó.
-- Về sau trang kiểm tra so số hiện tại với số đã niêm phong; lệch từ 1 đồng là báo "đã thay đổi".
-- Bảng này KHÔNG chứa số liệu gốc và không ảnh hưởng tới bán hàng / báo cáo — xóa bảng chỉ mất các mốc đã chốt.
--
-- Quyền: KHÔNG mở cho anon / authenticated. Máy chủ ghi và đọc bằng service role
-- (route /api/data-check/*, chỉ chủ cửa hàng gọi được). RLS bật, không có policy.

CREATE TABLE IF NOT EXISTS public.data_check_seals (
  month TEXT PRIMARY KEY CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),  -- 'YYYY-MM'
  orders_net NUMERIC,      -- doanh thu thuần tính từ từng hóa đơn (pos_orders) lúc niêm phong; NULL = lúc đó chưa có hóa đơn
  orders_count INTEGER,    -- số hóa đơn bán lúc niêm phong
  records_net NUMERIC,     -- doanh thu thuần cộng từ bảng theo ngày (revenue_records) lúc niêm phong; NULL = lúc đó chưa có dòng
  kiotviet_net NUMERIC,    -- số doanh thu thuần của KiotViet do chủ nhập để đối chiếu (không bắt buộc)
  sealed_by TEXT,
  sealed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.data_check_seals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.data_check_seals FROM anon;
REVOKE ALL ON public.data_check_seals FROM authenticated;
