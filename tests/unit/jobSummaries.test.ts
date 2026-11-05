import { describe, it, expect } from 'vitest';
import {
  botServiceStatus,
  summarizeAdsSpend,
  summarizeFbAutopost,
  summarizeInventorySummary,
  summarizeOutSync,
  summarizeSalesDay,
} from '../../services/jobSummaries';

describe('summarizeFbAutopost — đăng bài thất bại KHÔNG được xanh giả', () => {
  it('không có bài nào tới giờ → ok, không ghi "việc thật"', () => {
    expect(summarizeFbAutopost({ posted: 0, failed: 0, errors: [] })).toMatchObject({ status: 'ok', work: false });
  });
  it('đăng được → ok và ghi việc thật', () => {
    expect(summarizeFbAutopost({ posted: 2, failed: 0, errors: [] })).toMatchObject({ status: 'ok', work: true, message: 'Đã đăng 2 bài' });
  });
  it('có bài đăng lỗi → error kèm nội dung lỗi', () => {
    const s = summarizeFbAutopost({ posted: 0, failed: 1, errors: ['token hết hạn'] });
    expect(s.status).toBe('error');
    expect(s.message).toContain('token hết hạn');
  });
  it('lỗi hệ thống → error', () => {
    expect(summarizeFbAutopost({ posted: 0, failed: 0, errors: [], systemError: 'db' }).status).toBe('error');
  });
});

describe('bot Shopee', () => {
  it('không bot nào lỗi → ok; một bot → warn; tất cả → error', () => {
    expect(botServiceStatus([], 2).status).toBe('ok');
    expect(botServiceStatus(['Bot 1'], 2).status).toBe('warn');
    expect(botServiceStatus(['Bot 1', 'Bot 2'], 2).status).toBe('error');
  });
  it('kéo đơn: tất cả bot im → error; một bot im → vẫn ok', () => {
    expect(summarizeOutSync({ inserted: 0, updated: 0, botErrors: ['a', 'b'] }, 2).status).toBe('error');
    expect(summarizeOutSync({ inserted: 3, updated: 0, botErrors: ['a'] }, 2)).toMatchObject({ status: 'ok', work: true });
  });
});

describe('chốt tồn kho / doanh thu ngày / tiền quảng cáo', () => {
  it('nhịp bị bỏ qua (null) → không ghi', () => {
    expect(summarizeInventorySummary(null, [])).toBeNull();
    expect(summarizeSalesDay(null)).toBeNull();
  });
  it('tồn kho có cảnh báo nuốt lỗi → warn (không xanh giả)', () => {
    const s = summarizeInventorySummary({ recomputed: '2026-10' }, ['Tháng 2026-10: không cập nhật được']);
    expect(s?.status).toBe('warn');
  });
  it('tồn kho không cảnh báo → ok', () => {
    expect(summarizeInventorySummary({ snapshot: { day: 'x' } }, [])).toMatchObject({ status: 'ok', work: true });
  });
  it('doanh thu ngày: ok, work khi có tính lại', () => {
    expect(summarizeSalesDay({ rebuilt: true })).toMatchObject({ status: 'ok', work: true });
    expect(summarizeSalesDay({})).toMatchObject({ status: 'ok', work: false });
  });
  it('tiền quảng cáo: lỗi mọi bot và không cập nhật được ngày nào → error; lỗi lẻ → warn; sạch → ok', () => {
    expect(summarizeAdsSpend({ updatedDays: 0, updatedOrders: 0, transactionsSaved: 0, errors: ['a', 'b'] }, 2).status).toBe('error');
    expect(summarizeAdsSpend({ updatedDays: 1, updatedOrders: 3, transactionsSaved: 0, errors: ['a'] }, 2).status).toBe('warn');
    expect(summarizeAdsSpend({ updatedDays: 1, updatedOrders: 3, transactionsSaved: 0, errors: [] }, 2)).toMatchObject({ status: 'ok', work: true });
  });
});
