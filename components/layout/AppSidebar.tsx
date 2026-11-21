import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import NotificationBell from './NotificationBell';
import type { AppAlert } from '../../types';
import {
  BarChart2,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Globe,
  HelpCircle,
  LogOut,
  Palette,
  UserCircle,
  Landmark,
  LayoutDashboard,
  Library,
  Megaphone,
  Package,
  PackagePlus,
  ReceiptText,
  RefreshCw,
  Settings,
  ShoppingCart,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

/**
 * Menu dọc bên trái cho "Bố cục mới" (LAYOUT-SIDEBAR-01).
 *
 * Dùng chung SIDEBAR_SECTIONS với TopNav nên không phải khai báo menu 2 lần —
 * thêm trang mới vào constants/navigation.ts là cả hai bố cục cùng có.
 *
 * Màu chỉ dùng các class Tailwind mà hệ theme đã map (slate/indigo/white), nên
 * menu tự đổi theo theme đang chọn (Classic, Phúc Sang Dịu, ...).
 */

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: React.ElementType;
  badge?: string;
}

export interface SidebarNavSection {
  title: string;
  items: SidebarNavItem[];
  groups?: { header: string; itemIds: string[] }[];
}

interface AppSidebarProps {
  sections: SidebarNavSection[];
  activeId: string;
  onSelect: (id: string) => void;
  brandName?: string;
  logoUrl?: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** Điện thoại / máy tính bảng: menu mở dạng ngăn kéo phủ lên nội dung. */
  mobileOpen: boolean;
  onCloseMobile: () => void;
  isCloudConnected: boolean;
  isSyncing: boolean;
  lastSyncTime: string | null;
  onRefresh: () => void;
  onSwitchToClassic: () => void;
  /** Khung người dùng ở đáy menu (máy tính): tên, chức vụ, đăng xuất, mở bảng phong cách. */
  userName?: string;
  userRoleLabel?: string;
  onSignOut?: () => void;
  onOpenStyle?: () => void;
  /** Thông báo hệ thống: chuông nằm ở chân menu (máy tính) khi trang không còn thanh trên cùng. */
  alerts?: AppAlert[];
  syncErrors?: string[] | null;
}

const SECTION_ICONS: Record<string, React.ElementType> = {
  'Tổng quan': LayoutDashboard,
  'Hàng hóa': Package,
  'Mua hàng': PackagePlus,
  'Đơn hàng': ReceiptText,
  'Khách hàng': Users,
  'Nhân sự': UserPlus,
  'Sổ quỹ': Landmark,
  'Bán online': Globe,
  'Phân tích': BarChart2,
  Marketing: Megaphone,
  'Hệ thống': Library,
};

const sectionIcon = (section: SidebarNavSection) =>
  SECTION_ICONS[section.title] ?? section.items[0]?.icon ?? LayoutDashboard;

/** Chia item của một mục thành các nhóm có tiêu đề (nếu mục khai báo `groups`). */
export const groupSectionItems = (section: SidebarNavSection) => {
  if (!section.groups || section.groups.length === 0) {
    return [{ header: '', items: section.items }];
  }
  const byId = new Map(section.items.map(item => [item.id, item]));
  const used = new Set<string>();
  const groups = section.groups.map(group => ({
    header: group.header,
    items: group.itemIds
      .map(id => {
        used.add(id);
        return byId.get(id);
      })
      .filter((item): item is SidebarNavItem => Boolean(item)),
  }));
  // Item có trong `items` nhưng quên khai báo trong `groups` vẫn phải hiện, không được mất trang.
  const leftovers = section.items.filter(item => !used.has(item.id));
  if (leftovers.length) groups.push({ header: '', items: leftovers });
  return groups.filter(group => group.items.length > 0);
};

const formatSyncTime = (iso: string | null) => {
  if (!iso) return 'Chưa đồng bộ';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Chưa đồng bộ';
  return `Lúc ${date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;
};

const AppSidebar: React.FC<AppSidebarProps> = ({
  sections,
  activeId,
  onSelect,
  brandName,
  logoUrl,
  collapsed,
  onToggleCollapsed,
  mobileOpen,
  onCloseMobile,
  isCloudConnected,
  isSyncing,
  lastSyncTime,
  onRefresh,
  onSwitchToClassic,
  userName,
  userRoleLabel,
  onSignOut,
  onOpenStyle,
  alerts,
  syncErrors,
}) => {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userBoxRef = React.useRef<HTMLDivElement>(null);
  // Bấm ra ngoài (hoặc Esc) thì đóng menu người dùng. Không dùng lớp phủ vì khung menu có hiệu ứng kính nên lớp phủ chỉ phủ trong menu.
  useEffect(() => {
    if (!userMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (userBoxRef.current && !userBoxRef.current.contains(e.target as Node)) setUserMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [userMenuOpen]);
  // Menu thu gọn: rê chuột vào biểu tượng → các mục con xổ ngay dưới biểu tượng đó (không có bảng riêng).
  // Trên điện thoại ngăn kéo luôn hiện đầy đủ chữ, kể cả khi trên máy tính đang thu gọn.
  const isRail = collapsed && !mobileOpen;
  // Máy tính, menu mở rộng: 4 nút chân menu (thông báo, trợ giúp, cài đặt, thu gọn) gộp một hàng biểu tượng để danh sách menu có thêm ~150px chiều cao.
  const compactFooter = !mobileOpen && !isRail;
  const footerIconClass = (active: boolean) =>
    `flex h-10 w-full items-center justify-center rounded-xl transition-colors ${
      active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
    }`;
  const [railOpen, setRailOpen] = useState<string | null>(null);
  const railTimer = useRef<number | null>(null);
  const clearRailTimer = () => {
    if (railTimer.current !== null) {
      window.clearTimeout(railTimer.current);
      railTimer.current = null;
    }
  };
  const railEnter = (title: string) => {
    clearRailTimer();
    railTimer.current = window.setTimeout(() => setRailOpen(title), 120);
  };
  const railLeave = () => {
    clearRailTimer();
    railTimer.current = window.setTimeout(() => setRailOpen(null), 160);
  };
  useEffect(() => () => clearRailTimer(), []);
  // Bảng nhỏ ghi tên mục con khi rê chuột vào icon con (vẽ ra ngoài khung menu vì khung có overflow-hidden).
  const [railTip, setRailTip] = useState<{ label: string; top: number; left: number } | null>(null);
  useEffect(() => {
    if (!isRail) setRailTip(null);
  }, [isRail]);

  const activeSectionTitle = useMemo(
    () => sections.find(section => section.items.some(item => item.id === activeId))?.title ?? null,
    [sections, activeId]
  );
  const [openSection, setOpenSection] = useState<string | null>(activeSectionTitle);

  // Đổi trang → mở đúng mục chứa trang đó (ví dụ bấm từ thẻ ở màn Tổng quan).
  useEffect(() => {
    if (activeSectionTitle) setOpenSection(activeSectionTitle);
  }, [activeSectionTitle]);

  // Ngăn kéo trên điện thoại: đóng bằng phím Esc.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  // Ô nổi của mục đang chọn: MỘT phần tử trượt giữa các mục (thay cho nền riêng của từng nút) — user chốt 21/10/2026.
  const navRef = useRef<HTMLElement>(null);
  type Indicator = { top: number; left: number; width: number; height: number; sub: boolean; visible: boolean; glide: boolean };
  const [indicator, setIndicator] = useState<Indicator | null>(null);
  // Cấu trúc menu lúc đo lần trước: đổi nhóm đang mở / thu gọn thì bố cục dịch chuyển → ô mờ đi rồi hiện chỗ mới thay vì trượt qua khoảng trống.
  const lastLayoutKey = useRef<string>('');
  useLayoutEffect(() => {
    const nav = navRef.current;
    const el = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    const layoutKey = `${openSection}|${collapsed}|${mobileOpen}`;
    const layoutChanged = lastLayoutKey.current !== '' && lastLayoutKey.current !== layoutKey;
    lastLayoutKey.current = layoutKey;
    if (!nav || !el) {
      // Mục đang chọn không hiện (nhóm đóng): giữ ô tại chỗ nhưng mờ đi, không biến mất đột ngột.
      setIndicator(prev => (prev && prev.visible ? { ...prev, visible: false, glide: false } : prev));
      return;
    }
    const geo = { top: el.offsetTop, left: el.offsetLeft, width: el.offsetWidth, height: el.offsetHeight, sub: el.dataset.navSub === 'true' };
    let raf = 0;
    let timer = 0;
    const showAtNewSpot = () => {
      setIndicator({ ...geo, visible: false, glide: false });
      raf = requestAnimationFrame(() => setIndicator(cur => (cur ? { ...cur, visible: true, glide: false } : cur)));
    };
    setIndicator(prev => {
      if (prev && prev.visible && !layoutChanged) {
        // Cùng bố cục: trượt từ vị trí cũ sang vị trí mới.
        return { ...geo, visible: true, glide: true };
      }
      if (prev && prev.visible) {
        // Bố cục đổi: mờ đi ở chỗ cũ, rồi hiện dần ở chỗ mới.
        timer = window.setTimeout(showAtNewSpot, 170);
        return { ...prev, visible: false, glide: false };
      }
      // Ô đang ẩn (hoặc lần đầu): đặt ngay chỗ mới rồi hiện dần.
      timer = window.setTimeout(showAtNewSpot, 0);
      return prev;
    });
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [activeId, openSection, railOpen, collapsed, mobileOpen, sections]);

  // Danh sách menu dài hơn khung nhìn thì vệt mờ ở mép trên/dưới báo "còn mục ở đó" (thanh cuộn bị ẩn nên không có dấu hiệu nào khác).
  const [navFade, setNavFade] = useState({ top: false, bottom: false });
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const update = () => {
      const top = nav.scrollTop > 2;
      const bottom = nav.scrollTop + nav.clientHeight < nav.scrollHeight - 2;
      setNavFade(prev => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
    };
    update();
    nav.addEventListener('scroll', update, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(nav);
    const list = nav.querySelector('ul');
    if (list) observer?.observe(list);
    return () => {
      nav.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, [collapsed, mobileOpen, sections, openSection]);

  // Giữ mục cần xem luôn trong khung nhìn: mở một nhóm → đưa tiêu đề nhóm lên sát đầu; thu gọn/mở rộng hoặc đổi trang → đưa mục đang chọn vào tầm nhìn
  // (trước đây vị trí cuộn cũ bị giữ nguyên nên các mục trên cùng biến mất).
  const prevNavState = useRef({ openSection, collapsed, activeId });
  useEffect(() => {
    const nav = navRef.current;
    const prev = prevNavState.current;
    prevNavState.current = { openSection, collapsed, activeId };
    if (!nav) return;
    const pad = 8;
    const smooth = typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scrollToTop = (top: number) => nav.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
    const showActive = () => {
      const el = nav.querySelector<HTMLElement>('[aria-current="page"]');
      if (!el) return false;
      const top = el.offsetTop;
      const bottom = top + el.offsetHeight;
      if (top < nav.scrollTop + pad) scrollToTop(top - pad);
      else if (bottom > nav.scrollTop + nav.clientHeight - pad) scrollToTop(bottom - nav.clientHeight + pad);
      return true;
    };
    if (openSection && prev.openSection !== openSection && !isRail) {
      const header = Array.from(nav.querySelectorAll<HTMLElement>('[data-nav-section]')).find(node => node.dataset.navSection === openSection);
      if (header) {
        const panelBottom = header.offsetTop + header.offsetHeight + (header.nextElementSibling instanceof HTMLElement ? header.nextElementSibling.offsetHeight : 0);
        scrollToTop(Math.min(header.offsetTop - pad, panelBottom - nav.clientHeight + pad));
        return;
      }
    }
    if (prev.collapsed !== collapsed) {
      if (!showActive()) scrollToTop(0);
      return;
    }
    if (prev.activeId !== activeId) showActive();
  }, [openSection, collapsed, activeId, isRail]);

  const select = (id: string) => {
    onSelect(id);
    onCloseMobile();
  };

  // Trên điện thoại ngăn kéo luôn hiện đầy đủ chữ, kể cả khi trên máy tính đang thu gọn.

  const itemClass = (active: boolean, inNav = false) =>
    `${inNav ? 'relative z-10 ' : ''}flex w-full items-center gap-3 rounded-xl text-left text-sm transition-colors ${
      isRail ? 'justify-center px-0 py-2.5' : 'px-3 py-2.5'
    } ${
      active
        ? inNav
          ? 'font-semibold text-slate-900'
          : 'bg-white font-semibold text-slate-900 shadow-sm'
        : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
    }`;

  const renderSection = (section: SidebarNavSection) => {
    const Icon = sectionIcon(section);
    const isSingle = section.items.length === 1;
    const containsActive = section.title === activeSectionTitle;

    if (isSingle) {
      const item = section.items[0];
      return (
        <li key={section.title}>
          <button
            type="button"
            onClick={() => select(item.id)}
            aria-current={activeId === item.id ? 'page' : undefined}
            title={isRail ? item.label : undefined}
            className={itemClass(activeId === item.id, true)}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            {!isRail && <span className="truncate">{section.title}</span>}
          </button>
        </li>
      );
    }

    const isOpen = !isRail && openSection === section.title;
    const panelId = `sidebar-section-${section.title.replace(/\s+/g, '-')}`;

    const railExpanded = isRail && railOpen === section.title;

    return (
      <li
        key={section.title}
        onMouseEnter={isRail ? () => railEnter(section.title) : undefined}
        onMouseLeave={isRail ? railLeave : undefined}
        onFocus={isRail ? () => railEnter(section.title) : undefined}
        onBlur={isRail ? railLeave : undefined}
      >
        <button
          type="button"
          data-nav-section={section.title}
          aria-expanded={isRail ? railExpanded : isOpen}
          aria-controls={isRail ? undefined : panelId}
          onClick={() => {
            if (isRail) {
              // Thu gọn: bấm biểu tượng là mở rộng menu và bung đúng mục đó.
              onToggleCollapsed();
              setOpenSection(section.title);
              return;
            }
            setOpenSection(prev => (prev === section.title ? null : section.title));
          }}
          className={`${itemClass(false, true)} ${containsActive && !isOpen ? 'text-slate-900 font-semibold' : ''}`}
        >
          <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          {!isRail && (
            <>
              <span className="flex-1 truncate">{section.title}</span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </>
          )}
        </button>
        {railExpanded && (
          <div className="sidebar-rail-sub mb-1 mt-0.5 space-y-0.5">
            <p className="cursor-default select-none px-0.5 pb-0.5 text-center text-[11px] font-semibold leading-tight text-slate-900">{section.title}</p>
            {groupSectionItems(section).map((group, index) => (
              <div key={`${section.title}-${group.header || index}`}>
                {group.header && !(index === 0 && group.header === section.title) && (
                  <div aria-hidden="true" className="mx-3 my-1.5 h-px bg-slate-300/70" />
                )}
                {group.items.map(item => {
                  const ItemIcon = item.icon;
                  const showTip = (e: React.SyntheticEvent<HTMLElement>) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setRailTip({ label: item.label, top: rect.top + rect.height / 2, left: rect.right + 8 });
                  };
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={item.label}
                      onMouseEnter={showTip}
                      onFocus={showTip}
                      onMouseLeave={() => setRailTip(null)}
                      onBlur={() => setRailTip(null)}
                      onClick={() => {
                        setRailTip(null);
                        setRailOpen(null);
                        select(item.id);
                      }}
                      className={`relative flex w-full items-center justify-center rounded-lg py-2 transition-colors ${
                        activeId === item.id ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-white/70 hover:text-slate-900'
                      }`}
                    >
                      <ItemIcon className="h-4 w-4" aria-hidden="true" />
                      {item.badge && <span aria-hidden="true" className="absolute right-3 top-1.5 h-1.5 w-1.5 rounded-full bg-indigo-500" />}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
        {isOpen && (
          <div id={panelId} className="mb-1 mt-0.5 space-y-1 pl-9 pr-1">
            {groupSectionItems(section).map((group, index) => (
              <div key={`${section.title}-${group.header || index}`}>
                {group.header && !(index === 0 && group.header === section.title) && (
                  <p className="-ml-8 cursor-default select-none px-2 pb-1 pt-3 text-sm font-semibold text-slate-800">{group.header}</p>
                )}
                <ul className="space-y-0.5">
                  {group.items.map(item => {
                    const active = activeId === item.id;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => select(item.id)}
                          aria-current={active ? 'page' : undefined}
                          data-nav-sub="true"
                          className={`relative z-10 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm transition-colors ${
                            active
                              ? 'font-semibold text-indigo-700'
                              : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                          }`}
                        >
                          <span className="flex-1 truncate">{item.label}</span>
                          {item.badge && (
                            <span className="rounded-md bg-white px-1.5 py-0.5 text-2xs font-medium text-slate-500 border border-slate-200">
                              {item.badge}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </li>
    );
  };

  const panel = (
    <div
      className={`app-sidebar-panel flex h-full flex-col gap-4 overflow-hidden bg-slate-50 py-4 ${
        isRail ? 'w-[76px] px-2' : 'w-64 px-3'
      }`}
    >
      {/* Thương hiệu */}
      <div className={`app-sidebar-brand flex items-center gap-2.5 ${isRail ? 'justify-center' : 'px-1'}`}>
        {logoUrl ? (
          <img
            src={logoUrl}
            alt=""
            className="h-9 w-9 shrink-0 rounded-xl border border-slate-200 bg-white object-contain"
          />
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-xs font-bold text-white">
            CB
          </span>
        )}
        {!isRail && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">{brandName || 'Cửa hàng'}</p>
            <p className="truncate text-xs text-slate-500">CFO Brain 4.0</p>
          </div>
        )}
        {mobileOpen && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Đóng menu"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Nút chính: vào màn bán hàng */}
      <button
        type="button"
        onClick={() => select('pos')}
        title={isRail ? 'Bán hàng' : undefined}
        className={`app-sidebar-sell ps-sell-btn flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 ${
          isRail ? 'px-0' : 'px-4'
        }`}
      >
        <ShoppingCart className="h-[18px] w-[18px]" aria-hidden="true" />
        {!isRail && 'Bán hàng'}
      </button>

      {/* Menu */}
      <nav
        ref={navRef}
        aria-label="Điều hướng chính"
        className="app-sidebar-nav relative isolate -mx-1 min-h-0 flex-1 overflow-y-auto px-1 no-scrollbar"
        style={
          navFade.top || navFade.bottom
            ? (() => {
                const mask = `linear-gradient(to bottom, ${navFade.top ? 'transparent 0, #000 28px' : '#000 0'}, ${navFade.bottom ? '#000 calc(100% - 28px), transparent 100%' : '#000 100%'})`;
                return { WebkitMaskImage: mask, maskImage: mask };
              })()
            : undefined
        }
      >
        {indicator && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute z-0 ${indicator.sub ? 'rounded-lg bg-indigo-50' : 'rounded-xl bg-white shadow-sm'}`}
            style={{
              top: indicator.top,
              left: indicator.left,
              width: indicator.width,
              height: indicator.height,
              opacity: indicator.visible ? 1 : 0,
              transition: indicator.glide
                ? 'top .32s cubic-bezier(.22,.61,.36,1), left .32s cubic-bezier(.22,.61,.36,1), width .32s cubic-bezier(.22,.61,.36,1), height .32s cubic-bezier(.22,.61,.36,1), opacity .2s ease-out'
                : 'opacity .2s ease-out',
            }}
          />
        )}
        <ul className="space-y-0.5">{sections.map(renderSection)}</ul>
      </nav>

      {/* Chân menu */}
      <div className="space-y-1 border-t border-slate-200 pt-3">
        <button
          type="button"
          onClick={onRefresh}
          disabled={isSyncing}
          title="Tải lại dữ liệu và đồng bộ với máy chủ"
          className={`flex w-full items-center gap-3 rounded-xl text-left transition-colors hover:bg-white/70 disabled:cursor-wait ${
            isRail ? 'justify-center py-2.5' : 'px-3 py-2'
          }`}
        >
          <RefreshCw
            className={`h-[18px] w-[18px] shrink-0 ${
              isSyncing ? 'animate-spin text-indigo-600' : isCloudConnected ? 'text-emerald-600' : 'text-rose-600'
            }`}
            aria-hidden="true"
          />
          {!isRail && (
            <span className="min-w-0">
              <span className="block text-sm font-medium text-slate-800">
                {isSyncing ? 'Đang đồng bộ…' : isCloudConnected ? 'Đã đồng bộ' : 'Mất kết nối'}
              </span>
              <span className="block text-xs text-slate-500">{formatSyncTime(lastSyncTime)}</span>
            </span>
          )}
        </button>
        {compactFooter ? (
          <div className="grid grid-cols-4 gap-1">
            <NotificationBell alerts={alerts} syncErrors={syncErrors} variant="row" compact onNavigate={select} />
            <button
              type="button"
              onClick={() => select('help')}
              aria-label="Trợ giúp"
              title="Trợ giúp"
              aria-current={activeId === 'help' ? 'page' : undefined}
              className={footerIconClass(activeId === 'help')}
            >
              <HelpCircle className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => select('settings')}
              aria-label="Cài đặt"
              title="Cài đặt"
              aria-current={activeId === 'settings' ? 'page' : undefined}
              className={footerIconClass(activeId === 'settings')}
            >
              <Settings className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onToggleCollapsed}
              aria-label="Thu gọn menu"
              title="Thu gọn menu"
              className={footerIconClass(false)}
            >
              <ChevronsLeft className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <>
        <NotificationBell alerts={alerts} syncErrors={syncErrors} variant="row" rail={isRail} onNavigate={select} />
        <button
          type="button"
          onClick={() => select('help')}
          title={isRail ? 'Trợ giúp' : undefined}
          className={itemClass(activeId === 'help')}
        >
          <HelpCircle className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          {!isRail && 'Trợ giúp'}
        </button>
        <button
          type="button"
          onClick={() => select('settings')}
          title={isRail ? 'Cài đặt' : undefined}
          className={itemClass(activeId === 'settings')}
        >
          <Settings className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          {!isRail && 'Cài đặt'}
        </button>
        {!mobileOpen && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
            title={collapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
            className={itemClass(false)}
          >
            {collapsed ? (
              <ChevronsRight className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            ) : (
              <ChevronsLeft className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            )}
            {!isRail && 'Thu gọn menu'}
          </button>
        )}
          </>
        )}
        {!mobileOpen && (userName || onSignOut) && (
          <div className="relative" ref={userBoxRef}>
            {userMenuOpen && (
              <>
                <div
                  className={`absolute bottom-full z-50 mb-2 rounded-xl border border-slate-100 bg-white py-1 shadow-lg ${
                    isRail ? 'left-0 w-52' : 'left-0 right-0'
                  }`}
                >
                  {onOpenStyle && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onOpenStyle();
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <Palette className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      Phong cách &amp; bố cục
                    </button>
                  )}
                  {onSignOut && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onSignOut();
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Đăng xuất
                    </button>
                  )}
                </div>
              </>
            )}
            <button
              type="button"
              onClick={() => setUserMenuOpen(v => !v)}
              title={isRail ? userName || 'Tài khoản' : undefined}
              aria-label="Tài khoản"
              aria-expanded={userMenuOpen}
              className={`app-sidebar-user flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-white ${
                isRail ? 'justify-center' : ''
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-slate-100 shadow-sm">
                <UserCircle className="h-full w-full text-slate-300" aria-hidden="true" />
              </span>
              {!isRail && (
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium leading-tight text-slate-800">{userName || 'Người dùng'}</span>
                  {userRoleLabel && (
                    <span className="block truncate text-[10px] font-normal uppercase tracking-widest text-indigo-500">{userRoleLabel}</span>
                  )}
                </span>
              )}
            </button>
          </div>
        )}
        {!isRail && (
          <button
            type="button"
            onClick={onSwitchToClassic}
            className="w-full rounded-lg px-3 py-1.5 text-left text-xs text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline"
          >
            Quay về bố cục cũ
          </button>
        )}
      </div>
    </div>
  );

  const railTipNode =
    isRail && railTip
      ? createPortal(
          <div
            role="tooltip"
            style={{ position: 'fixed', left: railTip.left, top: railTip.top, transform: 'translateY(-50%)' }}
            className="sidebar-rail-tip pointer-events-none z-overlay whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white shadow-lg"
          >
            {railTip.label}
          </div>,
          document.body
        )
      : null;

  return (
    <>
      {railTipNode}
      {/* Máy tính: menu cố định bên trái */}
      <aside className="app-sidebar hidden h-full shrink-0 border-r border-slate-200 lg:flex">{panel}</aside>

      {/* Điện thoại / máy tính bảng: ngăn kéo */}
      {mobileOpen && (
        <div className="fixed inset-0 z-overlay flex lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="h-full shadow-xl">{panel}</div>
          <button
            type="button"
            aria-label="Đóng menu"
            onClick={onCloseMobile}
            className="h-full flex-1 bg-slate-900/40"
          />
        </div>
      )}
    </>
  );
};

export default AppSidebar;
