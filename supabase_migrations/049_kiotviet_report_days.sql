-- Báo cáo tổng KiotViet (theo thời gian / theo lợi nhuận / sync API) chỉ để đối soát.
-- Không ghi vào revenue_records. Sổ ngày chỉ được dựng từ pos_orders.

CREATE TABLE IF NOT EXISTS public.kiotviet_report_days (
  date DATE NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('theo_thoi_gian', 'theo_loi_nhuan', 'sync_api')),
  total_gross NUMERIC NOT NULL DEFAULT 0,
  discount NUMERIC NOT NULL DEFAULT 0,
  returns_value NUMERIC NOT NULL DEFAULT 0,
  net_revenue NUMERIC NOT NULL DEFAULT 0,
  total_cogs NUMERIC NOT NULL DEFAULT 0,
  gross_profit NUMERIC NOT NULL DEFAULT 0,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (date, source)
);

ALTER TABLE public.kiotviet_report_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.kiotviet_report_days FROM anon;
REVOKE ALL ON public.kiotviet_report_days FROM authenticated;

COMMENT ON TABLE public.kiotviet_report_days IS
  'Số báo cáo KiotViet để đối soát. Không phải sổ doanh thu.';
