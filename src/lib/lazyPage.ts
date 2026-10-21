import React from 'react';

/**
 * Trang tải theo kiểu "tải khi bấm vào" (React.lazy) nhưng nhớ lại cách tải để có thể tải sẵn ở nền.
 * Sau khi app mở xong, `preloadAllPages()` tải dần từng trang lúc máy rảnh → bấm sang trang là hiện ngay,
 * không bị chớp khung chờ. Trang nặng (vd bản đồ kệ 3D) đánh dấu `heavy` để không tải sẵn.
 */
type Loader = () => Promise<unknown>;

const preloadQueue: Loader[] = [];
let started = false;

export function lazyPage<T extends React.ComponentType<any>>(
  loader: () => Promise<{ default: T }>,
  options: { heavy?: boolean } = {}
): React.LazyExoticComponent<T> {
  if (!options.heavy) preloadQueue.push(loader);
  return React.lazy(loader);
}

const whenIdle = (fn: () => void) => {
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (ric) ric(fn, { timeout: 2000 });
  else window.setTimeout(fn, 300);
};

/** Chỉ chạy một lần; bỏ qua khi người dùng bật "tiết kiệm dữ liệu". */
export function preloadAllPages(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return;
  let i = 0;
  const next = () => {
    const loader = preloadQueue[i++];
    if (!loader) return;
    loader()
      .catch(() => undefined)
      .finally(() => whenIdle(next));
  };
  window.setTimeout(() => whenIdle(next), 1500);
}
