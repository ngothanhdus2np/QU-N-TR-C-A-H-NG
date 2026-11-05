-- 2026-11-05: Sổ sự kiện hệ thống (SYSTEM-MAP-01) — ghi lại mỗi lần một việc chạy ngầm / dịch vụ ngoài
-- chạy xong, cảnh báo hoặc bị lỗi, để trang Cài đặt › Sơ đồ hệ thống hiện đèn trạng thái.
-- Máy chủ ghi và đọc bằng service role (route /api/system/status, chỉ chủ cửa hàng gọi được).
-- Giữ 30 ngày: máy chủ tự xóa dòng cũ mỗi ngày (services/systemEvents.ts).
--
-- Quyền: KHÔNG mở cho anon / authenticated (nội dung lỗi có thể chứa chi tiết kỹ thuật). RLS bật, không có policy.

CREATE TABLE IF NOT EXISTS public.system_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id TEXT NOT NULL,                       -- mã việc/dịch vụ, vd 'inventory-summary', 'svc-zalo'
  status TEXT NOT NULL CHECK (status IN ('ok', 'warn', 'error')),
  message TEXT,                                -- câu ngắn, đã cắt tối đa 500 ký tự
  detail JSONB,                                -- chi tiết kỹ thuật đã che mật khẩu/token
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_system_events_task_created ON public.system_events (task_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_system_events_created ON public.system_events (created_at DESC);

ALTER TABLE public.system_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.system_events FROM anon;
REVOKE ALL ON public.system_events FROM authenticated;
