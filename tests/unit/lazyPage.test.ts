import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('lazyPage / preloadAllPages', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    // Môi trường test là node: giả lập `window` tối thiểu (không có requestIdleCallback → dùng setTimeout).
    vi.stubGlobal('window', { setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms) });
  });

  it('tải sẵn trang thường, bỏ qua trang heavy, chỉ chạy một lần', async () => {
    const { lazyPage, preloadAllPages } = await import('../../src/lib/lazyPage');
    const normal = vi.fn(() => Promise.resolve({ default: () => null }));
    const heavy = vi.fn(() => Promise.resolve({ default: () => null }));
    lazyPage(normal);
    lazyPage(heavy, { heavy: true });

    preloadAllPages();
    preloadAllPages();
    await vi.runAllTimersAsync();

    expect(normal).toHaveBeenCalledTimes(1);
    expect(heavy).not.toHaveBeenCalled();
  });

  it('một trang tải lỗi không chặn các trang sau', async () => {
    const { lazyPage, preloadAllPages } = await import('../../src/lib/lazyPage');
    const bad = vi.fn(() => Promise.reject(new Error('mạng lỗi')));
    const good = vi.fn(() => Promise.resolve({ default: () => null }));
    lazyPage(bad as never);
    lazyPage(good);

    preloadAllPages();
    await vi.runAllTimersAsync();

    expect(good).toHaveBeenCalledTimes(1);
  });
});
