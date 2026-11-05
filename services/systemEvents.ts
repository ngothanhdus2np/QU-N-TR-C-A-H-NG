/**
 * Sổ sự kiện hệ thống (SYSTEM-MAP-01) — CHỈ DÙNG Ở BACKEND (import errorTracking → fs).
 *
 * NGUYÊN TẮC SỐNG CÒN: ghi sổ KHÔNG BAO GIỜ được làm hỏng hay chặn việc chính (bán hàng, việc chạy ngầm).
 * Mọi hàm ở đây chạy kiểu "bắn rồi quên", nuốt mọi lỗi nội bộ.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { redact } from './errorTracking';
import {
  EVENT_RETENTION_DAYS,
  HEARTBEAT_MS,
  getTaskDef,
  shouldAlert,
  type EventStatus,
} from '../src/lib/taskRegistry';

type AlertSender = (text: string) => Promise<void>;

let db: SupabaseClient | null = null;
let alertSender: AlertSender | null = null;

const streaks = new Map<string, number>(); // số lần lỗi liên tiếp (trong bộ nhớ, mất khi khởi động lại)
const lastOkPersisted = new Map<string, number>();
const lastWarnKey = new Map<string, { key: string; at: number }>();
const lastAlertAt = new Map<string, number>();

const MESSAGE_MAX = 500;
const DETAIL_MAX = 2000;

export function errMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === 'object') {
    const m = (e as { message?: unknown }).message;
    if (typeof m === 'string') return m;
    try { return JSON.stringify(redact(e)); } catch { return 'Lỗi không rõ'; }
  }
  return String(e);
}

function clip(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function safeDetail(detail: unknown): unknown {
  if (detail == null) return null;
  try {
    const clean = redact(detail);
    const text = JSON.stringify(clean);
    if (text.length <= DETAIL_MAX) return clean;
    return { truncated: clip(text, DETAIL_MAX) };
  } catch {
    return null;
  }
}

/** Gọi 1 lần lúc khởi động máy chủ. `sender` = hàm nhắn Zalo cho chủ (không bắt buộc). */
export function initSystemEvents(client: SupabaseClient, sender?: AlertSender): void {
  db = client;
  alertSender = sender ?? null;
  // Dọn sự kiện quá hạn: lần đầu sau 5 phút, sau đó mỗi ngày
  const prune = () => { void pruneOldEvents(); };
  setTimeout(prune, 5 * 60 * 1000).unref?.();
  setInterval(prune, 24 * 60 * 60 * 1000).unref?.();
}

export async function pruneOldEvents(): Promise<void> {
  if (!db) return;
  try {
    const cutoff = new Date(Date.now() - EVENT_RETENTION_DAYS * 24 * 3600 * 1000).toISOString();
    const { error } = await db.from('system_events').delete().lt('created_at', cutoff);
    if (error) console.warn('[SystemEvents] Dọn sổ lỗi:', error.message);
  } catch (e) {
    console.warn('[SystemEvents] Dọn sổ lỗi:', errMessage(e));
  }
}

function persist(taskId: string, status: EventStatus, message: string | null, detail: unknown): void {
  if (!db) return;
  try {
    void Promise.resolve(
      db.from('system_events').insert({
        task_id: taskId,
        status,
        message: message ? clip(message, MESSAGE_MAX) : null,
        detail: safeDetail(detail),
      })
    )
      .then(res => {
        if (res?.error) console.warn('[SystemEvents] Ghi sổ lỗi:', res.error.message);
      })
      .catch(e => console.warn('[SystemEvents] Ghi sổ lỗi:', errMessage(e)));
  } catch (e) {
    console.warn('[SystemEvents] Ghi sổ lỗi:', errMessage(e));
  }
}

function maybeAlert(taskId: string, message: string | null, critical: boolean): void {
  if (!alertSender) return;
  const def = getTaskDef(taskId);
  if (!def || def.alertable === false) return;
  const now = Date.now();
  const streak = streaks.get(taskId) ?? 0;
  if (!shouldAlert({ consecutiveFails: streak, critical, lastAlertAt: lastAlertAt.get(taskId) ?? null, nowMs: now })) return;
  lastAlertAt.set(taskId, now);
  const lines = [
    `⛔ CFO Brain: "${def.title}" đang gặp lỗi${critical ? '' : ` (${streak} lần liên tiếp)`}.`,
    `Ảnh hưởng: ${def.impact}`,
  ];
  if (def.advice) lines.push(`Nên làm: ${def.advice}`);
  lines.push('Xem chi tiết: Cài đặt › Sơ đồ hệ thống.');
  void Promise.resolve(alertSender(lines.join('\n'))).catch(e =>
    console.warn('[SystemEvents] Gửi Zalo cảnh báo thất bại:', errMessage(e))
  );
  // `message` chỉ để dành cho sổ; không đưa vào Zalo để tránh lộ chi tiết kỹ thuật ra ngoài
  void message;
}

export interface RecordOptions {
  /** Việc đã thật sự làm ra thay đổi (vd chèn đơn mới) → luôn ghi, không chờ nhịp tim */
  work?: boolean;
  /** Lỗi nặng → nhắn Zalo ngay */
  critical?: boolean;
}

/**
 * Ghi một sự kiện. Bắn rồi quên: không trả Promise, không ném lỗi.
 * - ok: chỉ ghi khi có việc thật (work), hoặc đã quá HEARTBEAT_MS kể từ lần ghi ok trước, hoặc vừa hết lỗi.
 * - warn: ghi khi nội dung đổi hoặc đã quá HEARTBEAT_MS (tránh ghi lặp mỗi 10 phút).
 * - error: luôn ghi, đếm lỗi liên tiếp, có thể nhắn Zalo.
 */
export function recordTaskEvent(
  taskId: string,
  status: EventStatus,
  message?: string | null,
  detail?: unknown,
  opts: RecordOptions = {}
): void {
  try {
    const now = Date.now();
    const msg = message ?? null;

    if (status === 'ok') {
      const hadFails = (streaks.get(taskId) ?? 0) > 0;
      streaks.set(taskId, 0);
      const lastAt = lastOkPersisted.get(taskId) ?? 0;
      if (opts.work || hadFails || now - lastAt >= HEARTBEAT_MS) {
        lastOkPersisted.set(taskId, now);
        persist(taskId, 'ok', msg, detail);
      }
      return;
    }

    if (status === 'warn') {
      const key = msg ?? '';
      const prev = lastWarnKey.get(taskId);
      if (!prev || prev.key !== key || now - prev.at >= HEARTBEAT_MS) {
        lastWarnKey.set(taskId, { key, at: now });
        persist(taskId, 'warn', msg, detail);
      }
      return;
    }

    // error
    streaks.set(taskId, (streaks.get(taskId) ?? 0) + 1);
    persist(taskId, 'error', msg, detail);
    maybeAlert(taskId, msg, !!opts.critical);
  } catch (e) {
    console.warn('[SystemEvents] recordTaskEvent lỗi:', errMessage(e));
  }
}

export interface RunSummary {
  status: EventStatus;
  message?: string | null;
  detail?: unknown;
  work?: boolean;
}

/**
 * Chạy một việc và tự ghi kết quả. Lỗi được ghi rồi ném lại nguyên vẹn (hành vi cũ của caller không đổi).
 * `summarize` trả null = bỏ qua, không ghi (vd việc bị bỏ qua vì đang chạy).
 */
export async function runTracked<T>(
  taskId: string,
  fn: () => Promise<T>,
  summarize?: (result: T) => RunSummary | null
): Promise<T> {
  let result: T;
  try {
    result = await fn();
  } catch (e) {
    recordTaskEvent(taskId, 'error', errMessage(e), { error: errMessage(e), stack: e instanceof Error ? e.stack?.split('\n').slice(0, 4).join('\n') : undefined });
    throw e;
  }
  try {
    const s = summarize ? summarize(result) : { status: 'ok' as EventStatus };
    if (s) recordTaskEvent(taskId, s.status, s.message ?? null, s.detail, { work: s.work });
  } catch (e) {
    console.warn('[SystemEvents] summarize lỗi:', errMessage(e));
  }
  return result;
}
