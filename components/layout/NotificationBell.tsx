import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Bell, CheckCircle2, ChevronDown, PackageX, TrendingDown, X } from 'lucide-react';
import type { AppAlert } from '../../types';
import { ALERT_TARGET_PAGE, ALERT_UNIT, alertSubject, groupAlerts } from './notificationGroups';

const ALERT_ICONS: Record<string, React.ElementType> = {
  low_stock: PackageX,
  overdue_debt: AlertTriangle,
  revenue_drop: TrendingDown,
};

interface NotificationBellProps {
  alerts?: AppAlert[];
  syncErrors?: string[] | null;
  /**
   * 'icon' = nút chuông tròn (thanh trên cùng, cũ).
   * 'row'  = một dòng "Thông báo" ở chân menu trái (bố cục mới, trang không còn thanh trên cùng); `rail` = menu thu gọn chỉ còn biểu tượng.
   */
  variant?: 'icon' | 'row';
  rail?: boolean;
  /** Chỉ hiện biểu tượng (không chữ) trong hàng nút gọn ở chân menu trái khi menu đang mở rộng. */
  compact?: boolean;
  /** Bấm vào một cảnh báo → mở trang liên quan (hàng hóa, nhà cung cấp…). */
  onNavigate?: (pageId: string) => void;
}

/** Chuông thông báo hệ thống: cảnh báo AI (hết hàng, nợ quá hạn, doanh thu giảm) + lỗi đồng bộ. Dùng chung cho thanh trên và menu trái. */
const NotificationBell: React.FC<NotificationBellProps> = ({ alerts = [], syncErrors, variant = 'icon', rail = false, compact = false, onNavigate }) => {
  const iconOnly = rail || compact;
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Bảng trượt từ mép phải: `open` là ý định mở/đóng, `mounted` giữ bảng trên màn hình đến khi trượt ra xong.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const t = window.setTimeout(() => setMounted(false), 200);
    return () => window.clearTimeout(t);
  }, [open]);

  const errorCount = syncErrors?.length ?? 0;

  const alertGroups = useMemo(() => groupAlerts(alerts), [alerts]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleGroup = (key: string) =>
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const categorizedErrors = useMemo(() => {
    if (!syncErrors) return {};
    const cats: Record<string, string[]> = { 'Cơ sở dữ liệu': [], 'Dữ liệu Shopee': [], 'Hệ thống': [] };
    syncErrors.forEach(err => {
      if (err.toLowerCase().includes('shopee')) cats['Dữ liệu Shopee'].push(err);
      else if (err.toLowerCase().includes('table') || err.toLowerCase().includes('supabase')) cats['Cơ sở dữ liệu'].push(err);
      else cats['Hệ thống'].push(err);
    });
    return Object.fromEntries(Object.entries(cats).filter(([, v]) => v.length > 0));
  }, [syncErrors]);

  // "Đã đọc": nhớ số mục của từng nhóm lúc đã đọc (lưu trên máy này). Nhóm mới hoặc nhóm có thêm mục thì tính là chưa đọc.
  const READ_KEY = 'cfo-notif-read';
  const [readCounts, setReadCounts] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(READ_KEY);
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });
  const saveRead = (next: Record<string, number>) => {
    setReadCounts(next);
    try {
      localStorage.setItem(READ_KEY, JSON.stringify(next));
    } catch {
      /* bỏ qua: chỉ mất việc nhớ trạng thái đã đọc */
    }
  };
  const markRead = (key: string, count: number) => {
    if ((readCounts[key] ?? 0) >= count) return;
    saveRead({ ...readCounts, [key]: count });
  };
  const goTo = (pageId: string) => {
    if (!onNavigate) return;
    setOpen(false);
    onNavigate(pageId);
  };

  const toggle = () => setOpen(v => !v);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  // Kiểu Trung tâm thông báo của macOS: các thẻ kính mờ nổi riêng; cùng loại thì xếp chồng, bấm để bung ra.
  type NotifItem = { id: string; title: string; body: string; onClick?: () => void };
  type NotifGroup = { key: string; Icon: React.ElementType; tone: string; title: string; summary: string; items: NotifItem[] };

  const notifGroups: NotifGroup[] = [
    ...alertGroups.map<NotifGroup>(group => {
      const target = ALERT_TARGET_PAGE[group.type];
      const names = group.alerts.map(alertSubject);
      const shown = names.slice(0, 2).join(', ');
      const rest = names.length - 2;
      return {
        key: group.key,
        Icon: ALERT_ICONS[group.type] ?? AlertTriangle,
        tone: group.severity === 'critical' ? 'bg-rose-500' : group.type === 'overdue_debt' ? 'bg-orange-500' : group.type === 'revenue_drop' ? 'bg-indigo-500' : 'bg-amber-500',
        title: group.alerts.length === 1 ? group.alerts[0].title : group.label,
        summary:
          group.alerts.length === 1
            ? group.alerts[0].message
            : `${group.alerts.length} ${ALERT_UNIT[group.type]}: ${shown}${rest > 0 ? ` và ${rest} ${ALERT_UNIT[group.type]} khác` : ''}`,
        items: group.alerts.map(alert => ({
          id: alert.id,
          title: group.alerts.length === 1 ? alert.title : alertSubject(alert),
          body: alert.message,
          onClick: () => {
            markRead(group.key, group.alerts.length);
            goTo(target);
          },
        })),
      };
    }),
    ...Object.entries(categorizedErrors).map<NotifGroup>(([cat, errs]) => ({
      key: `err|${cat}`,
      Icon: AlertTriangle,
      tone: 'bg-slate-600',
      title: errs.length === 1 ? cat : `Lỗi đồng bộ · ${cat}`,
      summary: errs.length === 1 ? (errs as string[])[0] : `${errs.length} lỗi: ${(errs as string[])[0]}`,
      items: (errs as string[]).map((err, k) => ({ id: `${cat}-${k}`, title: cat, body: err })),
    })),
  ];

  const isUnread = (group: NotifGroup) => (readCounts[group.key] ?? 0) < group.items.length;
  // Số trên chuông = số nhóm CHƯA ĐỌC (không đếm từng sản phẩm lẻ).
  const totalBadge = notifGroups.filter(isUnread).length;
  const markAllRead = () => {
    const next = { ...readCounts };
    notifGroups.forEach(group => {
      next[group.key] = group.items.length;
    });
    saveRead(next);
  };

  const cardBase = 'rounded-2xl border border-white/70 bg-white/80 shadow-[0_8px_24px_rgba(15,23,42,0.14)] backdrop-blur-xl';
  const iconTile = (Icon: React.ElementType, tone: string, small = false) => (
    <span className={`flex shrink-0 items-center justify-center text-white ${tone} ${small ? 'h-8 w-8 rounded-lg' : 'h-10 w-10 rounded-xl'}`}>
      <Icon className={small ? 'h-4 w-4' : 'h-5 w-5'} aria-hidden="true" />
    </span>
  );

  const panel = (
    <div className="flex h-full w-full flex-col">
      <div className="flex shrink-0 items-center justify-between px-1 pb-3 pt-1">
        <h3 className="rounded-full bg-slate-900/40 px-3 py-1 text-sm font-semibold text-white backdrop-blur-md">Trung tâm thông báo</h3>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={markAllRead}
            disabled={totalBadge === 0}
            className="rounded-full bg-white/70 px-3 py-1 text-xs font-medium text-slate-700 shadow backdrop-blur-md hover:bg-white disabled:cursor-default disabled:opacity-50 disabled:hover:bg-white/70"
          >
            Đọc tất cả
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Đóng thông báo"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-white/70 text-slate-600 shadow backdrop-blur-md hover:bg-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-1 pb-4 no-scrollbar">
        {notifGroups.length === 0 ? (
          <div className={`flex items-center gap-3 p-3 ${cardBase}`}>
            {iconTile(CheckCircle2, 'bg-emerald-500')}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">Tất cả đều ổn!</p>
              <p className="text-xs text-slate-600">Không có sự cố nào.</p>
            </div>
          </div>
        ) : (
          notifGroups.map(group => {
            const multi = group.items.length > 1;
            const isOpen = expanded.has(group.key);
            if (multi && isOpen) {
              return (
                <div key={group.key} className={`space-y-2 transition-opacity ${isUnread(group) ? '' : 'opacity-60'}`}>
                  <div className={`flex items-center gap-3 p-3 ${cardBase}`}>
                    {iconTile(group.Icon, group.tone)}
                    <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">{group.title} · {group.items.length}</p>
                    <button type="button" onClick={() => toggleGroup(group.key)} className="shrink-0 rounded-full bg-slate-900/10 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-900/20">
                      Thu gọn
                    </button>
                  </div>
                  {group.items.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      disabled={!item.onClick}
                      className={`notif-card-in flex w-full items-start gap-3 p-3 text-left ${cardBase}`}
                    >
                      {iconTile(group.Icon, group.tone, true)}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-slate-900">{item.title}</span>
                          <span className="shrink-0 text-[11px] text-slate-500">Vừa xong</span>
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-slate-700">{item.body}</span>
                      </span>
                    </button>
                  ))}
                </div>
              );
            }
            const Wrapper: React.ElementType = 'button';
            return (
              <div key={group.key} className={`relative transition-opacity ${multi ? 'mb-5' : ''} ${isUnread(group) ? '' : 'opacity-60'}`}>
                {multi && (
                  <>
                    <span aria-hidden="true" className="absolute inset-x-3 -bottom-2 h-8 rounded-2xl border border-white/70 bg-white/70 shadow-[0_6px_16px_rgba(15,23,42,0.12)] backdrop-blur-xl" />
                    <span aria-hidden="true" className="absolute inset-x-6 -bottom-3.5 h-8 rounded-2xl border border-white/60 bg-white/50 shadow-[0_6px_16px_rgba(15,23,42,0.10)] backdrop-blur-xl" />
                  </>
                )}
                <Wrapper
                  type="button"
                  onClick={() => {
                    markRead(group.key, group.items.length);
                    if (multi) toggleGroup(group.key);
                    else group.items[0].onClick?.();
                  }}
                  aria-expanded={multi ? false : undefined}
                  className={`notif-card-in relative flex w-full items-start gap-3 p-3 text-left ${cardBase}`}
                >
                  {iconTile(group.Icon, group.tone)}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">{group.title}</span>
                      <span className="shrink-0 text-[11px] text-slate-500">Vừa xong</span>
                    </span>
                    <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-slate-700">{group.summary}</span>
                  </span>
                </Wrapper>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  const drawer = mounted
    ? createPortal(
        <>
          <div
            className="fixed inset-0 z-modal"
            onClick={() => setOpen(false)}
          />
          <div
            className={`fixed bottom-3 right-3 top-3 z-modal w-[380px] max-w-[calc(100vw-1.5rem)] ${open ? 'notif-drawer-in' : 'notif-drawer-out'}`}
            role="dialog"
            aria-label="Thông báo hệ thống"
          >
            {panel}
          </div>
        </>,
        document.body
      )
    : null;

  if (variant === 'row') {
    return (
      <>
        <button
          ref={buttonRef}
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-label="Thông báo"
          title={iconOnly ? 'Thông báo' : undefined}
          className={`relative flex w-full items-center gap-3 rounded-xl text-left text-sm text-slate-600 transition-colors hover:bg-white/70 hover:text-slate-900 ${
            compact ? 'h-10 justify-center px-0' : rail ? 'justify-center px-0 py-2.5' : 'px-3 py-2.5'
          } ${open ? 'bg-white font-semibold text-slate-900 shadow-sm' : ''}`}
        >
          <Bell className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          {!iconOnly && 'Thông báo'}
          {totalBadge > 0 && (
            <span
              className={`flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-medium text-white ${
                compact ? 'absolute right-1 top-0.5 h-4 min-w-4' : rail ? 'absolute right-2 top-1' : 'ml-auto'
              }`}
            >
              {totalBadge > 9 ? '9+' : totalBadge}
            </span>
          )}
        </button>
        {drawer}
      </>
    );
  }

  return (
    <div className="relative">
      <button
        onClick={toggle}
        aria-label="Thông báo"
        className={`relative rounded-xl p-2.5 transition-all ${open ? 'bg-indigo-50 text-indigo-600' : 'text-slate-400 hover:bg-slate-50 hover:text-slate-700'}`}
      >
        <Bell className="h-4 w-4" />
        {totalBadge > 0 && (
          <span className="absolute right-2 top-2 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white bg-rose-500 text-[8px] font-normal text-white">
            {totalBadge > 9 ? '9+' : totalBadge}
          </span>
        )}
      </button>
      {drawer}
    </div>
  );
};

export default NotificationBell;
