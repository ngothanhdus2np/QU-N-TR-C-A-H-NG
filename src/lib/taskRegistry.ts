/**
 * Sổ đăng ký tác vụ (SYSTEM-MAP-01) — danh sách DUY NHẤT các việc chạy ngầm và dịch vụ ngoài của app.
 * Từ đây sinh ra: đèn trạng thái, câu báo lỗi cho người không biết code, và cảnh báo Zalo.
 *
 * File thuần (không import fs/React) để cả máy chủ lẫn giao diện cùng dùng.
 * Khi thêm một việc chạy ngầm mới trong server.ts → PHẢI thêm một dòng vào TASKS ở đây.
 */

export type EventStatus = 'ok' | 'warn' | 'error';
/** ok = bình thường · warn = cần chú ý · error = lỗi · nodata = chưa có sự kiện nào · untracked = chưa theo dõi */
export type LampState = 'ok' | 'warn' | 'error' | 'nodata' | 'untracked';

export interface SystemEventRow {
  task_id: string;
  status: EventStatus;
  message: string | null;
  detail?: unknown;
  created_at: string; // ISO
}

export interface TaskDef {
  id: string;
  kind: 'job' | 'service';
  /** Tên hiển thị */
  title: string;
  /** Chu kỳ chạy, dạng chữ ("Mỗi 10 phút") */
  schedule: string;
  /** Một câu mô tả đời thường */
  description: string;
  /** Nếu lỗi thì ảnh hưởng gì (câu trong khung lỗi) */
  impact: string;
  /** Nếu lỗi thì chủ nên làm gì */
  advice: string;
  /** Quá số phút này không thấy sự kiện thì chuyển "cần chú ý". Bỏ trống = không kiểm tra. */
  staleAfterMin?: number;
  /** false = chưa theo dõi (ô xám) */
  tracked: boolean;
  /** Dịch vụ lấy trạng thái từ một việc khác (vd Facebook lấy từ việc đăng bài) */
  fromTask?: string;
  /** Kết hợp nhiều mã sự kiện (vd Zalo và Email) — lấy trạng thái xấu nhất */
  combine?: string[];
  /** false = không nhắn Zalo khi lỗi (tránh vòng lặp báo lỗi Zalo bằng Zalo) */
  alertable?: boolean;
}

/** Số lần lỗi liên tiếp thì đèn chuyển đỏ và nhắn Zalo */
export const FAIL_THRESHOLD = 3;
/** Giữ sổ sự kiện bao nhiêu ngày */
export const EVENT_RETENTION_DAYS = 30;
/** Việc chạy bình thường chỉ ghi "nhịp tim" tối đa 1 lần / khoảng này, để sổ không phình */
export const HEARTBEAT_MS = 30 * 60 * 1000;
/** Không nhắn lại về cùng một việc trong khoảng này (lỗi thường) / lỗi nặng */
export const ALERT_COOLDOWN_MS = 6 * 60 * 60 * 1000;
export const CRITICAL_COOLDOWN_MS = 60 * 60 * 1000;

export const TASKS: TaskDef[] = [
  // ───── 7 việc iMac tự chạy ─────
  {
    id: 'fb-autopost',
    kind: 'job',
    title: 'Đăng Facebook theo lịch',
    schedule: 'Mỗi 1 phút',
    description: 'Tới giờ hẹn thì tự đăng bài đã lên lịch.',
    impact: 'Bài hẹn giờ có thể không được đăng đúng giờ.',
    advice: 'Vào Cài đặt › Tích hợp kiểm tra kết nối Facebook. Nếu vẫn đỏ, gửi chi tiết cho người kỹ thuật.',
    staleAfterMin: 90,
    tracked: true,
  },
  {
    id: 'eod-report',
    kind: 'job',
    title: 'Báo cáo cuối ngày',
    schedule: 'Hằng ngày 21:00',
    description: 'AI viết báo cáo, gửi qua Zalo và email.',
    impact: 'Báo cáo cuối ngày hôm nay có thể không được gửi.',
    advice: 'Mở Cài đặt › Thông báo, bấm tạo báo cáo thủ công. Nếu lỗi lặp lại, gửi chi tiết cho người kỹ thuật.',
    staleAfterMin: 26 * 60,
    tracked: true,
  },
  {
    id: 'smart-alerts',
    kind: 'job',
    title: 'Cảnh báo thông minh',
    schedule: 'Mỗi 6 giờ',
    description: 'Chỉ gửi Zalo khi có cảnh báo mức nghiêm trọng.',
    impact: 'Cảnh báo hết hàng, nợ, bất thường có thể không tới bạn.',
    advice: 'Kiểm tra đèn Zalo ở trang Bức tranh tổng thể. Nếu Zalo bình thường mà việc này vẫn đỏ, gửi chi tiết cho người kỹ thuật.',
    staleAfterMin: 7 * 60,
    tracked: true,
  },
  {
    id: 'inventory-out-sync',
    kind: 'job',
    title: 'Kéo đơn xuất kho từ bot Shopee',
    schedule: 'Mỗi 10 phút',
    description: 'Cập nhật đơn mới và trạng thái đơn Shopee về app.',
    impact: 'Đơn Shopee mới và trạng thái đơn có thể chưa vào app.',
    advice: 'Kiểm tra bot Shopee trên iMac còn chạy không. Nếu một bot im lặng, mở lại bot đó.',
    staleAfterMin: 90,
    tracked: true,
  },
  {
    id: 'inventory-summary',
    kind: 'job',
    title: 'Chốt tồn kho cuối ngày',
    schedule: 'Mỗi 10 phút',
    description: 'Chụp lại số tồn, tính lại tổng hợp tháng.',
    impact: 'Số tồn cuối ngày chưa được chốt; màn Tồn kho có thể đang hiện số cũ.',
    advice: 'Đợi thêm một nhịp (10 phút), việc sẽ tự chạy lại. Nếu đèn vẫn đỏ, sao chép chi tiết và gửi cho người kỹ thuật.',
    staleAfterMin: 90,
    tracked: true,
  },
  {
    id: 'sales-day',
    kind: 'job',
    title: 'Tính bảng doanh thu theo ngày',
    schedule: 'Mỗi 10 phút',
    description: 'Để 6 ô ở màn Tổng quan có số ngay.',
    impact: 'Các ô doanh thu ở màn Tổng quan có thể hiện số cũ.',
    advice: 'Đợi thêm một nhịp (10 phút). Nếu đèn vẫn đỏ, sao chép chi tiết và gửi cho người kỹ thuật.',
    staleAfterMin: 90,
    tracked: true,
  },
  {
    id: 'ads-spend-sync',
    kind: 'job',
    title: 'Chia tiền quảng cáo vào từng đơn',
    schedule: 'Mỗi 30 phút',
    description: 'Ghi chi phí quảng cáo vào các đơn tương ứng.',
    impact: 'Lãi lỗ theo đơn có thể chưa trừ đủ tiền quảng cáo.',
    advice: 'Kiểm tra token quảng cáo Facebook còn hạn không. Nếu vẫn đỏ, gửi chi tiết cho người kỹ thuật.',
    staleAfterMin: 120,
    tracked: true,
  },

  {
    id: 'data-check',
    kind: 'job',
    title: 'Kiểm tra số liệu hằng đêm',
    schedule: 'Hằng ngày khoảng 02:00',
    description: 'Đối chiếu đơn hàng, doanh thu ngày và tồn kho để tìm số liệu lệch. Chỉ đọc, không sửa gì.',
    impact: 'Số liệu lệch (đơn đã hủy mà kho vẫn bị trừ, doanh thu không khớp đơn…) có thể chưa được phát hiện.',
    advice: 'Vào Sơ đồ hệ thống › Bán hàng, bấm "Chạy kiểm tra ngay". Nếu vẫn lỗi, gửi chi tiết cho người kỹ thuật.',
    staleAfterMin: 27 * 60,
    tracked: true,
  },

  // ───── Dịch vụ / thành phần ─────
  {
    id: 'svc-server',
    kind: 'service',
    title: 'Người quản lý',
    schedule: 'Luôn chạy',
    description: 'Kiểm tra đăng nhập, ra lệnh cho mọi phần.',
    impact: 'Cả app không dùng được.',
    advice: 'Kiểm tra iMac còn bật và còn mạng không.',
    tracked: true,
  },
  {
    id: 'svc-db',
    kind: 'service',
    title: 'Kho sổ sách',
    schedule: 'Kiểm tra mỗi lần mở trang',
    description: 'Lưu đơn hàng, tồn kho, công nợ.',
    impact: 'Không đọc/ghi được dữ liệu: bán hàng sẽ báo lỗi.',
    advice: 'Kiểm tra Docker Desktop trên iMac còn chạy không; nếu không, mở lại.',
    tracked: true,
  },
  {
    id: 'svc-shopee-bot',
    kind: 'service',
    title: 'Bot Shopee',
    schedule: 'Theo việc kéo đơn mỗi 10 phút',
    description: 'Chương trình riêng, lấy đơn Shopee về.',
    impact: 'Đơn Shopee của gian hàng đó chưa vào app.',
    advice: 'Mở lại bot Shopee đang im lặng trên iMac.',
    staleAfterMin: 90,
    tracked: true,
    alertable: false, // việc "Kéo đơn xuất kho" đã nhắn Zalo khi tất cả bot im — tránh nhắn đôi
  },
  {
    id: 'svc-claude',
    kind: 'service',
    title: 'Claude AI',
    schedule: 'Khi có người dùng tính năng AI',
    description: 'Phân tích, hỏi đáp, đọc ảnh hóa đơn.',
    impact: 'Các tính năng AI và báo cáo cuối ngày không chạy.',
    advice: 'Kiểm tra khóa Claude (ANTHROPIC_API_KEY) và số dư tài khoản Anthropic.',
    tracked: true,
  },
  {
    id: 'svc-facebook',
    kind: 'service',
    title: 'Facebook',
    schedule: 'Theo việc đăng bài mỗi phút',
    description: 'Đăng bài theo lịch hẹn.',
    impact: 'Bài hẹn giờ không được đăng.',
    advice: 'Kiểm tra kết nối Facebook trong Cài đặt › Tích hợp.',
    tracked: true,
    fromTask: 'fb-autopost',
  },
  {
    id: 'svc-zalo-email',
    kind: 'service',
    title: 'Zalo và Email',
    schedule: 'Khi có tin cần gửi',
    description: 'Gửi cảnh báo cho chủ cửa hàng.',
    impact: 'Cảnh báo và báo cáo có thể không tới bạn.',
    advice: 'Bấm "gửi thử Zalo" trong Cài đặt › Thông báo. Nếu không nhận được, mã Zalo có thể đã hết hạn, cần cấp lại.',
    tracked: true,
    combine: ['svc-zalo', 'svc-email'],
    alertable: false,
  },
  {
    id: 'pos-place-order',
    kind: 'service',
    title: 'Ghi đơn bán hàng',
    schedule: 'Mỗi lần nhân viên bấm Thanh toán',
    description: 'iMac tạo đơn, trừ kho, cộng doanh thu trong một lượt.',
    impact: 'Đơn bán không được ghi; nhân viên thấy báo lỗi và phải bấm lại.',
    advice: 'Kiểm tra đèn "Kho sổ sách". Nếu lỗi lặp lại, gửi chi tiết cho người kỹ thuật.',
    tracked: true,
  },
  {
    id: 'pos-void',
    kind: 'service',
    title: 'Xóa / sửa / hủy phiếu trả',
    schedule: 'Mỗi lần có người xóa đơn, sửa đơn, hủy phiếu trả',
    description: 'iMac hoàn kho, đảo doanh thu và cập nhật đơn trong một lượt.',
    impact: 'Thao tác không được thực hiện; số liệu giữ nguyên như cũ.',
    advice: 'Thử lại sau ít phút. Nếu lỗi lặp lại, gửi chi tiết cho người kỹ thuật.',
    tracked: true,
  },
  {
    id: 'pos-customer-points',
    kind: 'service',
    title: 'Cộng điểm cho khách',
    schedule: 'Sau mỗi đơn có khách',
    description: 'Máy bán hàng tự cộng điểm và chi tiêu cho khách sau khi đơn đã lưu.',
    impact: 'Đơn đã lưu đúng nhưng điểm hoặc tổng chi tiêu của khách có thể thiếu.',
    advice: 'Mở khách đó, kiểm tra điểm và cộng bù nếu cần. Nếu lặp lại, gửi chi tiết cho người kỹ thuật.',
    tracked: true,
  },
  {
    id: 'svc-r2',
    kind: 'service',
    title: 'Cloudflare R2',
    schedule: '—',
    description: 'Kho lưu ảnh trên mạng.',
    impact: 'Ảnh sản phẩm có thể không hiện.',
    advice: '',
    tracked: false,
  },
];

/** Mã sự kiện thật sự được ghi vào sổ (gồm cả mã con của "Zalo và Email") */
export const RECORDED_IDS = ['svc-zalo', 'svc-email'];

export function getTaskDef(id: string): TaskDef | undefined {
  return TASKS.find(t => t.id === id) ?? (RECORDED_IDS.includes(id) ? ZALO_EMAIL_CHILD(id) : undefined);
}

function ZALO_EMAIL_CHILD(id: string): TaskDef {
  const isZalo = id === 'svc-zalo';
  return {
    id,
    kind: 'service',
    title: isZalo ? 'Zalo' : 'Email',
    schedule: 'Khi có tin cần gửi',
    description: '',
    impact: 'Cảnh báo và báo cáo có thể không tới bạn.',
    advice: '',
    tracked: true,
    alertable: false,
  };
}

// ───────────────────────── Tính đèn ─────────────────────────

export interface Lamp {
  id: string;
  state: LampState;
  /** Câu ngắn hiện trong ô, vd "Thất bại 3 lần liên tiếp" */
  summary: string;
  consecutiveFails: number;
  lastEventAt: string | null;
  lastOkAt: string | null;
  lastErrorAt: string | null;
  firstErrorAt: string | null;
  lastMessage: string | null;
  lastDetail: unknown;
}

/** Giờ Việt Nam dạng HH:mm từ chuỗi ISO */
export function formatVnTime(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 7 * 3600 * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

const SEVERITY: Record<LampState, number> = { error: 4, warn: 3, ok: 2, nodata: 1, untracked: 0 };

/**
 * Tính đèn của một việc từ các sự kiện của nó (mới nhất đứng trước).
 * Quy tắc: lỗi liên tiếp >= FAIL_THRESHOLD → đỏ; lỗi ít hơn hoặc cảnh báo → vàng;
 * bình thường nhưng quá lâu không thấy chạy (staleAfterMin) → vàng; chưa có sự kiện → "chưa có dữ liệu".
 */
export function computeLamp(def: TaskDef, eventsNewestFirst: SystemEventRow[], now: Date = new Date()): Lamp {
  const base: Lamp = {
    id: def.id,
    state: 'nodata',
    summary: 'Chưa có dữ liệu',
    consecutiveFails: 0,
    lastEventAt: null,
    lastOkAt: null,
    lastErrorAt: null,
    firstErrorAt: null,
    lastMessage: null,
    lastDetail: null,
  };
  if (!def.tracked) return { ...base, state: 'untracked', summary: 'Chưa theo dõi' };

  const events = eventsNewestFirst;
  if (events.length === 0) return base;

  const latest = events[0];
  let streak = 0;
  for (const e of events) {
    if (e.status === 'error') streak++;
    else break;
  }
  const lastOk = events.find(e => e.status === 'ok');
  const lastErr = events.find(e => e.status === 'error');
  const firstErrOfStreak = streak > 0 ? events[streak - 1] : undefined;

  const out: Lamp = {
    ...base,
    consecutiveFails: streak,
    lastEventAt: latest.created_at,
    lastOkAt: lastOk?.created_at ?? null,
    lastErrorAt: lastErr?.created_at ?? null,
    firstErrorAt: firstErrOfStreak?.created_at ?? null,
    lastMessage: latest.message,
    lastDetail: latest.detail ?? null,
  };

  if (latest.status === 'error') {
    if (streak >= FAIL_THRESHOLD) {
      return { ...out, state: 'error', summary: `Thất bại ${streak} lần liên tiếp` };
    }
    return { ...out, state: 'warn', summary: 'Lần chạy gần nhất bị lỗi' };
  }
  if (latest.status === 'warn') {
    return { ...out, state: 'warn', summary: latest.message || 'Cần chú ý' };
  }

  // latest.status === 'ok'
  if (def.staleAfterMin) {
    const ageMin = (now.getTime() - new Date(latest.created_at).getTime()) / 60000;
    if (ageMin > def.staleAfterMin) {
      return { ...out, state: 'warn', summary: `Chưa thấy chạy từ ${formatVnTime(latest.created_at)}` };
    }
  }
  return { ...out, state: 'ok', summary: `Chạy gần nhất ${formatVnTime(latest.created_at)}` };
}

/** Lấy trạng thái xấu nhất trong nhiều đèn (dùng cho "Zalo và Email") */
export function worstLamp(id: string, lamps: Lamp[]): Lamp {
  const tracked = lamps.filter(l => l.state !== 'nodata' && l.state !== 'untracked');
  const pool = tracked.length > 0 ? tracked : lamps;
  const worst = pool.reduce((a, b) => (SEVERITY[b.state] > SEVERITY[a.state] ? b : a), pool[0]);
  return { ...worst, id };
}

export interface LampCounts {
  error: number;
  warn: number;
  ok: number;
  nodata: number;
  untracked: number;
}

export function countLamps(lamps: Pick<Lamp, 'state'>[]): LampCounts {
  const c: LampCounts = { error: 0, warn: 0, ok: 0, nodata: 0, untracked: 0 };
  for (const l of lamps) c[l.state]++;
  return c;
}

// ───────────────────────── Khi nào nhắn Zalo ─────────────────────────

/**
 * Quyết định có nhắn Zalo cho chủ không.
 * - Lỗi thường: khi đạt FAIL_THRESHOLD lần liên tiếp, và không nhắn lại về cùng việc trong 6 giờ.
 * - Lỗi nặng (critical): nhắn ngay, không nhắn lại trong 1 giờ.
 */
export function shouldAlert(opts: {
  consecutiveFails: number;
  critical?: boolean;
  lastAlertAt?: number | null;
  nowMs: number;
}): boolean {
  const { consecutiveFails, critical, lastAlertAt, nowMs } = opts;
  const cooldown = critical ? CRITICAL_COOLDOWN_MS : ALERT_COOLDOWN_MS;
  if (lastAlertAt != null && nowMs - lastAlertAt < cooldown) return false;
  if (critical) return consecutiveFails >= 1;
  return consecutiveFails >= FAIL_THRESHOLD;
}
