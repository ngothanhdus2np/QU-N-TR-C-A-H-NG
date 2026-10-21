import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { C } from '../dashboard-ui/theme';
import { PeriodBar } from '../dashboard-ui/PeriodBar';
import { OverviewTabBar } from './OverviewTabs';
import { TOPBAR_TITLE_SLOT_ID, useOverviewChrome } from './overviewChrome';

const TITLE_CLASS = 'm-0 text-[30px] font-light leading-tight tracking-tight md:text-[38px]';

const useIsDesktop = () => {
  const query = '(min-width: 1024px)';
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches === true);
  useLayoutEffect(() => {
    const mql = window.matchMedia?.(query);
    if (!mql) return;
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);
  return matches;
};

/**
 * Đầu trang Tổng quan dùng chung cho cả 6 trang.
 * `actions` thay cho nút chọn kỳ khi trang không theo kỳ (vd Tồn kho: nút Tạo phiếu nhập).
 */
const PageHeader: React.FC<{
  title: React.ReactNode;
  sub?: React.ReactNode;
  todayKey?: string;
  /** Kỳ hiển thị khi người dùng chưa chọn: mặc định tháng này. */
  defaultPeriod?: 'month' | 'today';
  actions?: React.ReactNode;
}> = ({ title, sub, todayKey, defaultPeriod, actions }) => {
  const chrome = useOverviewChrome();
  const desktop = useIsDesktop();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setSlot(document.getElementById(TOPBAR_TITLE_SLOT_ID));
  }, []);

  // Tiêu đề nằm ở thanh trên cùng: đẩy vào đúng mép trái của nội dung trang (ô đầu tiên) ở mọi cỡ màn hình.
  const boxRef = useRef<HTMLDivElement>(null);
  const isActive = chrome?.active !== false;
  const titleInTopBarNow = !!chrome && chrome.mode !== 'page' && desktop && slot !== null && isActive;
  useLayoutEffect(() => {
    if (!titleInTopBarNow || !slot || !boxRef.current) return;
    const box = boxRef.current;
    const align = () => {
      slot.style.paddingLeft = '0px';
      const pad = Math.max(0, box.getBoundingClientRect().left - slot.getBoundingClientRect().left);
      slot.style.paddingLeft = `${Math.round(pad * 10) / 10}px`;
    };
    align();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(align);
    ro?.observe(box);
    if (slot.parentElement) ro?.observe(slot.parentElement);
    window.addEventListener('resize', align);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', align);
      slot.style.paddingLeft = '';
    };
  }, [titleInTopBarNow, slot]);

  const right = actions ?? (todayKey ? <PeriodBar todayKey={todayKey} fallback={defaultPeriod} /> : null);
  const subLine = sub ? (
    <p className="m-0 text-sm" style={{ color: C.muted }}>
      {sub}
    </p>
  ) : null;

  // Bố cục cũ (hoặc không có khung): như trước — tiêu đề + dòng phụ bên trái, kỳ bên phải.
  if (!chrome || chrome.mode === 'page') {
    return (
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className={TITLE_CLASS}>{title}</h1>
          {subLine && <div className="mt-1">{subLine}</div>}
        </div>
        {right}
      </div>
    );
  }

  // Bố cục mới: tiêu đề ở thanh trên cùng (máy tính) hoặc ngay trên hàng tab (màn nhỏ).
  const titleInTopBar = desktop && slot !== null && isActive;
  return (
    <div ref={boxRef} className="flex flex-col gap-2.5">
      {titleInTopBar ? createPortal(<h1 className={TITLE_CLASS}>{title}</h1>, slot) : <h1 className={TITLE_CLASS}>{title}</h1>}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <OverviewTabBar activeId={chrome.activeId} onSelect={chrome.onSelect} className="max-w-full" />
        {right}
      </div>
      {subLine}
    </div>
  );
};

export default PageHeader;
