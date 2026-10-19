import React, { Suspense, useEffect, useRef } from 'react';
import { OVERVIEW_TABS } from '../../constants/navigation';
import { C, SCREEN_BG } from '../dashboard-ui/theme';
import { CardSkeleton } from '../shared/ui/Skeleton';

/**
 * Thanh chọn trên cùng trang Tổng quan: Tổng quan · Kinh doanh · Tồn kho · Mua hàng & NCC · Nhân viên · Khách hàng.
 * Điện thoại: vuốt ngang, ô đang xem luôn được cuộn vào khung nhìn. Kỳ xem dùng chung nằm ở từng trang
 * (components/dashboard-ui/PeriodBar.tsx) nên đổi trang vẫn giữ kỳ.
 */
const OverviewTabs: React.FC<{ activeId: string; onSelect: (id: string) => void; children: React.ReactNode }> = ({
  activeId,
  onSelect,
  children,
}) => {
  const activeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activeId]);

  return (
    <div className="min-h-full" style={{ background: SCREEN_BG }}>
      <div className="px-4 pt-4 md:px-6 lg:px-8">
        <nav aria-label="Các trang Tổng quan" className="mx-auto max-w-[1400px]">
          <div
            role="tablist"
            className="-mx-1 flex gap-1 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
                  className={`h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition ${
                    active ? '' : 'bg-white/70 hover:bg-white'
                  }`}
                  style={active ? { background: C.navy, color: '#FFFFFF' } : { color: C.text2 }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>
      </div>
      {/* Suspense riêng: đổi trang con chỉ chờ phần nội dung, thanh chọn không bị nháy mất. */}
      <div role="tabpanel">
        <Suspense
          fallback={
            <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-4">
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
  );
};

export default OverviewTabs;
