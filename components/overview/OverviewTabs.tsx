import React, { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { OVERVIEW_TABS } from '../../constants/navigation';
import { C, SCREEN_BG } from '../dashboard-ui/theme';
import { CardSkeleton } from '../shared/ui/Skeleton';
import { OverviewChromeContext, useOverviewChrome } from './overviewChrome';

/**
 * Thanh chọn các trang Tổng quan: Tổng quan · Kinh doanh · Tồn kho · Mua hàng & NCC · Nhân viên · Khách hàng.
 * Kiểu Soft UI (user duyệt 19/10/2026): cả dải nằm trong 1 khung kính mờ, trang đang xem là ô trắng nổi
 * (không dùng khối xanh đen — để nút chọn kỳ và thanh này không tranh nhau).
 * Điện thoại: vuốt ngang, ô đang xem luôn được cuộn vào khung nhìn.
 */
/**
 * Tab đang hiện gần nhất (dùng chung cho mọi thanh tab). Mỗi trang con giữ thanh tab riêng (nằm trong đầu trang) và được dựng sẵn ở nền,
 * nên khi một trang được bật lên, ô trắng phải xuất phát từ ô của tab VỪA RỒI (đo ngay trên thanh này) rồi trượt tới tab mới —
 * không dùng vị trí cũ lưu riêng của từng thanh (sẽ hiện sai chỗ rồi nhảy).
 */
let lastShownTab: string | null = null;

export const OverviewTabBar: React.FC<{ activeId: string; onSelect: (id: string) => void; className?: string }> = ({
  activeId,
  onSelect,
  className = '',
}) => {
  const chrome = useOverviewChrome();
  const isActive = chrome?.active !== false;
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const [glide, setGlide] = useState(false);

  useEffect(() => {
    if (isActive) activeRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activeId, isActive]);

  useLayoutEffect(() => {
    const el = activeRef.current;
    const track = trackRef.current;
    if (!el || !track) return;
    const next = { left: el.offsetLeft, width: el.offsetWidth };
    if (!isActive) {
      // Trang ở nền: chỉ giữ ô ở đúng tab của mình, chưa trượt.
      setGlide(false);
      setPill(next);
      return;
    }
    const prevEl =
      lastShownTab && lastShownTab !== activeId
        ? track.querySelector<HTMLElement>(`[data-tab-id="${lastShownTab}"]`)
        : null;
    lastShownTab = activeId;
    if (!prevEl) {
      setGlide(false);
      setPill(next);
      return;
    }
    // Đặt ô ở tab cũ (không hiệu ứng) rồi khung hình sau mới trượt sang tab mới.
    setGlide(false);
    setPill({ left: prevEl.offsetLeft, width: prevEl.offsetWidth });
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setGlide(true);
        setPill(next);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [activeId, isActive]);

  return (
    <nav aria-label="Các trang Tổng quan" className={`min-w-0 ${className}`}>
      <div
        role="tablist"
        ref={trackRef}
        className="relative flex w-max max-w-full gap-0.5 overflow-x-auto rounded-full p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{
          background: 'rgba(255,255,255,.5)',
          border: '1px solid rgba(255,255,255,.8)',
          backdropFilter: 'blur(12px)',
        }}
      >
        {/* Ô trắng nổi: một phần tử duy nhất trượt giữa các tab */}
        {pill && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-1 top-1 rounded-full"
            style={{
              left: pill.left,
              width: pill.width,
              background: '#FFFFFF',
              boxShadow: '0 1px 2px rgba(20,27,52,.06), 0 4px 12px -6px rgba(20,27,52,.22)',
              transition: glide ? 'left .34s cubic-bezier(.22,.61,.36,1), width .34s cubic-bezier(.22,.61,.36,1)' : 'none',
            }}
          />
        )}
        {OVERVIEW_TABS.map(tab => {
          const active = tab.id === activeId;
          return (
            <button
              key={tab.id}
              data-tab-id={tab.id}
              ref={active ? activeRef : undefined}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => !active && onSelect(tab.id)}
              className={`relative z-10 h-9 shrink-0 whitespace-nowrap rounded-full px-4 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-slate-400 ${
                active ? 'font-semibold' : 'font-medium hover:bg-white/60'
              }`}
              style={{ color: active ? C.navy : C.text2 }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
};

/**
 * Khung các trang Tổng quan. `barInTopNav` (bố cục mới): thanh chọn trang + nút chọn kỳ nằm chung 1 hàng trong
 * PageHeader của từng trang; bố cục cũ: thanh chọn nằm trên trang như trước.
 * Kỳ xem dùng chung nằm ở từng trang (components/dashboard-ui/PeriodBar.tsx) nên đổi trang vẫn giữ kỳ.
 *
 * Giữ sẵn các trang (user chốt 21/10/2026, "mượt ngay từ lần đầu"): trang đang xem hiện ngay; các trang còn lại được dựng
 * sẵn ở nền lúc máy rảnh (từng trang một) (ẩn bằng visibility) — đổi trang chỉ là bật/tắt hiển thị,
 * không tải/dựng lại, không có khung trống. Trang chưa kịp dựng sẵn thì dựng như cũ (có khung chờ).
 */
const idle = (fn: () => void): (() => void) => {
  const w = window as unknown as {
    requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(fn, { timeout: 2500 });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(fn, 400);
  return () => window.clearTimeout(id);
};

const OverviewTabs: React.FC<{
  activeId: string;
  onSelect: (id: string) => void;
  /** Bố cục mới: thanh chọn trang nằm trong đầu mỗi trang (PageHeader), không vẽ thanh riêng ở đây. */
  barInTopNav?: boolean;
  renderTab: (id: string) => React.ReactNode;
}> = ({ activeId, onSelect, barInTopNav = false, renderTab }) => {
  const [warm, setWarm] = useState<string[]>([activeId]);

  // Trang đang xem luôn nằm trong danh sách dựng sẵn.
  useEffect(() => {
    setWarm(w => (w.includes(activeId) ? w : [...w, activeId]));
  }, [activeId]);

  // Dựng sẵn các trang còn lại ở nền, mỗi lần máy rảnh một trang.
  useEffect(() => {
    const next = OVERVIEW_TABS.map(t => t.id).find(id => !warm.includes(id));
    if (!next) return;
    let cancelIdle = () => {};
    const t = window.setTimeout(() => {
      cancelIdle = idle(() => setWarm(w => (w.includes(next) ? w : [...w, next])));
    }, warm.length === 1 ? 900 : 250);
    return () => {
      window.clearTimeout(t);
      cancelIdle();
    };
  }, [warm]);

  // Trang đang xem được dựng ngay trong lượt này (không chờ effect) để không có 1 khung trống.
  const ids = warm.includes(activeId) ? warm : [...warm, activeId];

  return (
    <div className="relative min-h-full" style={{ background: SCREEN_BG }}>
      {!barInTopNav && (
        <div className="px-4 pt-4 md:px-6 lg:px-8">
          <OverviewTabBar activeId={activeId} onSelect={onSelect} className="mx-auto max-w-[1400px]" />
        </div>
      )}
      {ids.map(id => {
        const active = id === activeId;
        return (
          <OverviewChromeContext.Provider key={id} value={{ mode: barInTopNav ? 'toolbar' : 'page', activeId, onSelect, active }}>
            {/* Trang ở nền vẫn dựng sẵn (giữ nguyên trạng thái, không tải lại) nhưng ẩn bằng visibility — KHÔNG dùng display:none
                để các hiệu ứng/ô tải bên trong không chạy lại mỗi lần bật lên. */}
            <div role="tabpanel" data-active={active} aria-hidden={!active} className={active ? 'ov-pane' : 'ov-pane ov-pane-bg'}>
              {/* Suspense riêng: chỉ phần nội dung chờ, thanh chọn không bị nháy mất. */}
              <Suspense
                fallback={
                  <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-4">
                    {barInTopNav && (
                      <div className="md:col-span-2 xl:col-span-4">
                        <OverviewTabBar activeId={activeId} onSelect={onSelect} className="max-w-full" />
                      </div>
                    )}
                    {Array.from({ length: 8 }).map((_, i) => (
                      <CardSkeleton key={i} />
                    ))}
                  </div>
                }
              >
                {renderTab(id)}
              </Suspense>
            </div>
          </OverviewChromeContext.Provider>
        );
      })}
    </div>
  );
};

export default OverviewTabs;
