import React, { Suspense, useEffect, useRef } from 'react';
import { OVERVIEW_TABS } from '../../constants/navigation';
import { C, SCREEN_BG } from '../dashboard-ui/theme';
import { CardSkeleton } from '../shared/ui/Skeleton';
import { OverviewChromeContext } from './overviewChrome';

/**
 * Thanh chọn các trang Tổng quan: Tổng quan · Kinh doanh · Tồn kho · Mua hàng & NCC · Nhân viên · Khách hàng.
 * Kiểu Soft UI (user duyệt 19/10/2026): cả dải nằm trong 1 khung kính mờ, trang đang xem là ô trắng nổi
 * (không dùng khối xanh đen — để nút chọn kỳ và thanh này không tranh nhau).
 * Điện thoại: vuốt ngang, ô đang xem luôn được cuộn vào khung nhìn.
 */
export const OverviewTabBar: React.FC<{ activeId: string; onSelect: (id: string) => void; className?: string }> = ({
  activeId,
  onSelect,
  className = '',
}) => {
  const activeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activeId]);

  return (
    <nav aria-label="Các trang Tổng quan" className={`min-w-0 ${className}`}>
      <div
        role="tablist"
        className="flex w-max max-w-full gap-0.5 overflow-x-auto rounded-full p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{
          background: 'rgba(255,255,255,.5)',
          border: '1px solid rgba(255,255,255,.8)',
          backdropFilter: 'blur(12px)',
        }}
      >
        {OVERVIEW_TABS.map(tab => {
          const active = tab.id === activeId;
          return (
            <button
              key={tab.id}
              ref={active ? activeRef : undefined}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => !active && onSelect(tab.id)}
              className={`h-9 shrink-0 whitespace-nowrap rounded-full px-4 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-slate-400 ${
                active ? 'font-semibold' : 'font-medium hover:bg-white/60'
              }`}
              style={
                active
                  ? { background: '#FFFFFF', color: C.navy, boxShadow: '0 1px 2px rgba(20,27,52,.06), 0 4px 12px -6px rgba(20,27,52,.22)' }
                  : { color: C.text2 }
              }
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
 */
const OverviewTabs: React.FC<{
  activeId: string;
  onSelect: (id: string) => void;
  /** Bố cục mới: thanh chọn trang nằm trong đầu mỗi trang (PageHeader), không vẽ thanh riêng ở đây. */
  barInTopNav?: boolean;
  children: React.ReactNode;
}> = ({ activeId, onSelect, barInTopNav = false, children }) => (
  <OverviewChromeContext.Provider value={{ mode: barInTopNav ? 'toolbar' : 'page', activeId, onSelect }}>
    <div className="min-h-full" style={{ background: SCREEN_BG }}>
      {!barInTopNav && (
        <div className="px-4 pt-4 md:px-6 lg:px-8">
          <OverviewTabBar activeId={activeId} onSelect={onSelect} className="mx-auto max-w-[1400px]" />
        </div>
      )}
      {/* Suspense riêng: đổi trang con chỉ chờ phần nội dung, thanh chọn không bị nháy mất. */}
      <div role="tabpanel">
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
          {children}
        </Suspense>
      </div>
    </div>
  </OverviewChromeContext.Provider>
);

export default OverviewTabs;
