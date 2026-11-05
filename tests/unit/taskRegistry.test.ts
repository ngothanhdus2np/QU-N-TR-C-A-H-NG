import { describe, it, expect } from 'vitest';
import {
  TASKS,
  FAIL_THRESHOLD,
  computeLamp,
  countLamps,
  formatVnTime,
  getTaskDef,
  shouldAlert,
  worstLamp,
  type SystemEventRow,
} from '../../src/lib/taskRegistry';

const NOW = new Date('2026-11-05T06:00:00Z'); // 13:00 giờ Việt Nam
const ev = (status: SystemEventRow['status'], minutesAgo: number, message: string | null = null): SystemEventRow => ({
  task_id: 'x',
  status,
  message,
  created_at: new Date(NOW.getTime() - minutesAgo * 60000).toISOString(),
});
const def = (id: string) => TASKS.find(t => t.id === id)!;

describe('taskRegistry — sổ đăng ký', () => {
  it('có đủ 8 việc chạy ngầm (7 việc + kiểm tra số liệu) và mã không trùng', () => {
    expect(TASKS.filter(t => t.kind === 'job')).toHaveLength(8);
    expect(new Set(TASKS.map(t => t.id)).size).toBe(TASKS.length);
  });
  it('mỗi việc đang theo dõi có đủ câu mô tả cho người không biết code', () => {
    for (const t of TASKS.filter(t => t.tracked)) {
      expect(t.title).toBeTruthy();
      expect(t.impact).toBeTruthy();
      expect(t.advice).toBeTruthy();
    }
  });
  it('tìm được mã con của Zalo và Email', () => {
    expect(getTaskDef('svc-zalo')?.title).toBe('Zalo');
    expect(getTaskDef('svc-email')?.title).toBe('Email');
  });
});

describe('computeLamp — quy tắc đèn', () => {
  it('chưa có sự kiện → nodata', () => {
    expect(computeLamp(def('sales-day'), [], NOW).state).toBe('nodata');
  });
  it('việc chưa theo dõi → untracked', () => {
    expect(computeLamp(def('svc-r2'), [], NOW).state).toBe('untracked');
  });
  it('bình thường, mới chạy → ok', () => {
    const l = computeLamp(def('sales-day'), [ev('ok', 5)], NOW);
    expect(l.state).toBe('ok');
    expect(l.summary).toContain('12:55');
  });
  it('bình thường nhưng quá lâu không chạy → warn', () => {
    const l = computeLamp(def('sales-day'), [ev('ok', 200)], NOW);
    expect(l.state).toBe('warn');
    expect(l.summary).toContain('Chưa thấy chạy');
  });
  it('lỗi 1-2 lần liên tiếp → warn, đủ ngưỡng → error', () => {
    expect(computeLamp(def('sales-day'), [ev('error', 1)], NOW).state).toBe('warn');
    expect(computeLamp(def('sales-day'), [ev('error', 1), ev('error', 11)], NOW).state).toBe('warn');
    const l = computeLamp(def('sales-day'), [ev('error', 1), ev('error', 11), ev('error', 21), ev('ok', 31)], NOW);
    expect(l.state).toBe('error');
    expect(l.consecutiveFails).toBe(FAIL_THRESHOLD);
    expect(l.summary).toBe('Thất bại 3 lần liên tiếp');
  });
  it('một lần ok xen giữa cắt chuỗi lỗi', () => {
    const l = computeLamp(def('sales-day'), [ev('error', 1), ev('ok', 11), ev('error', 21), ev('error', 31)], NOW);
    expect(l.consecutiveFails).toBe(1);
    expect(l.state).toBe('warn');
  });
  it('sự kiện warn → warn kèm nội dung', () => {
    const l = computeLamp(def('svc-shopee-bot'), [ev('warn', 3, '1 bot im lặng')], NOW);
    expect(l.state).toBe('warn');
    expect(l.summary).toBe('1 bot im lặng');
  });
  it('dịch vụ không có staleAfterMin thì không bao giờ bị coi là "lâu không chạy"', () => {
    expect(computeLamp(def('svc-claude'), [ev('ok', 60 * 24 * 5)], NOW).state).toBe('ok');
  });
});

describe('worstLamp / countLamps', () => {
  it('lấy trạng thái xấu nhất, bỏ qua nodata khi có dữ liệu', () => {
    const a = computeLamp(def('svc-claude'), [ev('ok', 1)], NOW);
    const b = computeLamp(def('svc-claude'), [], NOW);
    expect(worstLamp('svc-zalo-email', [a, b]).state).toBe('ok');
    const c = computeLamp(def('sales-day'), [ev('warn', 1, 'x')], NOW);
    expect(worstLamp('svc-zalo-email', [a, c]).state).toBe('warn');
    expect(worstLamp('svc-zalo-email', [a, c]).id).toBe('svc-zalo-email');
  });
  it('đếm đèn', () => {
    const c = countLamps([{ state: 'ok' }, { state: 'ok' }, { state: 'warn' }, { state: 'error' }, { state: 'untracked' }]);
    expect(c).toEqual({ error: 1, warn: 1, ok: 2, nodata: 0, untracked: 1 });
  });
});

describe('shouldAlert — khi nào nhắn Zalo', () => {
  const nowMs = NOW.getTime();
  it('chưa đủ 3 lần thì không nhắn', () => {
    expect(shouldAlert({ consecutiveFails: 2, nowMs })).toBe(false);
  });
  it('đủ 3 lần thì nhắn', () => {
    expect(shouldAlert({ consecutiveFails: 3, nowMs })).toBe(true);
  });
  it('không nhắn lại trong 6 giờ, nhắn lại sau đó', () => {
    expect(shouldAlert({ consecutiveFails: 5, lastAlertAt: nowMs - 3600_000, nowMs })).toBe(false);
    expect(shouldAlert({ consecutiveFails: 5, lastAlertAt: nowMs - 7 * 3600_000, nowMs })).toBe(true);
  });
  it('lỗi nặng nhắn ngay từ lần đầu, nhưng không dồn dập trong 1 giờ', () => {
    expect(shouldAlert({ consecutiveFails: 1, critical: true, nowMs })).toBe(true);
    expect(shouldAlert({ consecutiveFails: 2, critical: true, lastAlertAt: nowMs - 30 * 60_000, nowMs })).toBe(false);
    expect(shouldAlert({ consecutiveFails: 2, critical: true, lastAlertAt: nowMs - 61 * 60_000, nowMs })).toBe(true);
  });
});

describe('formatVnTime', () => {
  it('đổi UTC sang giờ Việt Nam', () => {
    expect(formatVnTime('2026-11-05T06:04:00Z')).toBe('13:04');
    expect(formatVnTime('2026-11-05T17:30:00Z')).toBe('00:30');
  });
});
