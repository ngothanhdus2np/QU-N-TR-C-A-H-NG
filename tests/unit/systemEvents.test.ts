import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { initSystemEvents, recordTaskEvent, runTracked } from '../../services/systemEvents';

type InsertRow = { task_id: string; detail: Record<string, unknown> };
const makeDb = (insertImpl?: () => Promise<{ error: { message: string } | null }>) => {
  const insert = vi.fn<(row: InsertRow) => Promise<{ error: { message: string } | null }>>(insertImpl ?? (async () => ({ error: null })));
  const db = { from: vi.fn(() => ({ insert, delete: () => ({ lt: async () => ({ error: null }) }) })) } as unknown as SupabaseClient;
  return { db, insert };
};
const flush = () => new Promise(r => setTimeout(r, 0));

describe('systemEvents — ghi sổ không bao giờ làm hỏng việc chính', () => {
  let sender: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>;
  let insert: ReturnType<typeof makeDb>['insert'];

  beforeEach(() => {
    const m = makeDb();
    insert = m.insert;
    sender = vi.fn<(text: string) => Promise<void>>(async () => undefined);
    initSystemEvents(m.db, sender);
  });

  it('lỗi liên tiếp: nhắn Zalo đúng ở lần thứ 3, không nhắn ở lần 1-2 và không nhắn lặp', async () => {
    recordTaskEvent('sales-day', 'error', 'lần 1');
    recordTaskEvent('sales-day', 'error', 'lần 2');
    expect(sender).not.toHaveBeenCalled();
    recordTaskEvent('sales-day', 'error', 'lần 3');
    expect(sender).toHaveBeenCalledTimes(1);
    expect(String(sender.mock.calls[0][0])).toContain('Tính bảng doanh thu theo ngày');
    recordTaskEvent('sales-day', 'error', 'lần 4');
    expect(sender).toHaveBeenCalledTimes(1);
    await flush();
    expect(insert).toHaveBeenCalledTimes(4);
  });

  it('một lần ok xen giữa làm đếm lại từ đầu', () => {
    recordTaskEvent('ads-spend-sync', 'error', 'a');
    recordTaskEvent('ads-spend-sync', 'error', 'b');
    recordTaskEvent('ads-spend-sync', 'ok');
    recordTaskEvent('ads-spend-sync', 'error', 'c');
    recordTaskEvent('ads-spend-sync', 'error', 'd');
    expect(sender).not.toHaveBeenCalled();
  });

  it('Zalo/Email lỗi thì KHÔNG nhắn bằng chính Zalo', () => {
    for (let i = 0; i < 6; i++) recordTaskEvent('svc-zalo', 'error', 'x');
    expect(sender).not.toHaveBeenCalled();
  });

  it('lỗi nặng nhắn ngay lần đầu', () => {
    recordTaskEvent('svc-claude', 'error', 'hết tiền', null, { critical: true });
    expect(sender).toHaveBeenCalledTimes(1);
  });

  it('ok bình thường chỉ ghi 1 lần trong khoảng nhịp tim; có việc thật thì luôn ghi', async () => {
    recordTaskEvent('eod-report', 'ok');
    recordTaskEvent('eod-report', 'ok');
    recordTaskEvent('eod-report', 'ok', 'đã gửi', null, { work: true });
    await flush();
    expect(insert).toHaveBeenCalledTimes(2);
  });

  it('chi tiết được che mật khẩu/token trước khi ghi', async () => {
    recordTaskEvent('fb-autopost', 'error', 'x', { token: 'abc', password: 'p', ok: 1 });
    await flush();
    const row = insert.mock.calls.find(c => c[0].task_id === 'fb-autopost')?.[0] as InsertRow;
    expect(row.detail.token).toBe('[REDACTED]');
    expect(row.detail.password).toBe('[REDACTED]');
    expect(row.detail.ok).toBe(1);
  });

  it('ghi sổ thất bại (DB lỗi hoặc ném lỗi) không ném ra ngoài', async () => {
    const bad = makeDb(async () => { throw new Error('db sập'); });
    initSystemEvents(bad.db, sender);
    expect(() => recordTaskEvent('inventory-summary', 'error', 'x')).not.toThrow();
    const bad2 = makeDb(async () => ({ error: { message: 'từ chối' } }));
    initSystemEvents(bad2.db, sender);
    expect(() => recordTaskEvent('inventory-summary', 'warn', 'y')).not.toThrow();
    await flush();
  });

  it('runTracked: trả kết quả, ghi lỗi rồi ném lại nguyên vẹn, summarize=null thì không ghi', async () => {
    await expect(runTracked('smart-alerts', async () => 42, () => null)).resolves.toBe(42);
    await flush();
    expect(insert).not.toHaveBeenCalled();
    await expect(runTracked('smart-alerts', async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    await flush();
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it('summarize ném lỗi cũng không làm hỏng kết quả việc chính', async () => {
    await expect(runTracked('smart-alerts', async () => 'ok', () => { throw new Error('x'); })).resolves.toBe('ok');
  });
});
