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
  /** Bấm vào một cảnh báo → mở trang liên quan (hàng hóa, nhà cung cấp…). */
  onNavigate?: (pageId: string) => void;
}

/** Chuông thông báo hệ thống: cảnh báo AI (hết hàng, nợ quá hạn, doanh thu giảm) + lỗi đồng bộ. Dùng chung cho thanh trên và menu trái. */
const NotificationBell: React.FC<NotificationBellProps> = ({ alerts = [], syncErrors, variant = 'icon', rail = false, onNavigate }) => {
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

  // Số trên chuông = số nhóm cảnh báo + số nhóm lỗi đồng bộ (không đếm từng sản phẩm lẻ).
  const totalBadge = alertGroups.length + Object.keys(categorizedErrors).length;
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

  const panel = (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-[1.75rem] border border-slate-100 bg-white shadow-[0_20px_50px_rgba(0,0,0,0.18)]">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 p-5">
        <h3 className="text-2xs font-semibold uppercase tracking-widest text-slate-800">Thông báo hệ thống</h3>
        <div className="flex items-center gap-2">
          {totalBadge > 0 && (
            <span className="rounded-full bg-rose-100 px-3 py-1 text-[9px] font-normal uppercase text-rose-600">{totalBadge} cảnh báo</span>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Đóng thông báo"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-slate-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {totalBadge === 0 ? (
          <div className="py-10 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50">
              <CheckCircle2 className="h-7 w-7 text-emerald-500" />
            </div>
            <p className="text-sm font-normal text-slate-800">Tất cả đều ổn!</p>
            <p className="mt-1 text-xs text-slate-400">Không có sự cố nào.</p>
          </div>
        ) : (
          <>
            {alertGroups.length > 0 && (
              <div className="space-y-2">
                <h4 className="px-2 text-[9px] font-semibold uppercase tracking-widest text-slate-400">Cảnh báo AI</h4>
                {alertGroups.map(group => {
                  const Icon = ALERT_ICONS[group.type] ?? AlertTriangle;
                  const isCritical = group.severity === 'critical';
                  const tone = isCritical ? 'border-rose-100 bg-rose-50' : 'border-amber-100 bg-amber-50';
                  const iconTone = isCritical ? 'text-rose-500' : 'text-amber-500';
                  const target = ALERT_TARGET_PAGE[group.type];
                  if (group.alerts.length === 1) {
                    const alert = group.alerts[0];
                    return (
                      <button
                        key={group.key}
                        type="button"
                        onClick={() => goTo(target)}
                        className={`flex w-full items-start gap-3 rounded-2xl border p-4 text-left ${tone}`}
                      >
                        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconTone}`} />
                        <div>
                          <p className="text-xs font-normal text-slate-800">{alert.title}</p>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{alert.message}</p>
                        </div>
                      </button>
                    );
                  }
                  const isOpen = expanded.has(group.key);
                  return (
                    <div key={group.key} className={`rounded-2xl border ${tone}`}>
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.key)}
                        aria-expanded={isOpen}
                        className="flex w-full items-center gap-3 p-4 text-left"
                      >
                        <Icon className={`h-4 w-4 shrink-0 ${iconTone}`} />
                        <span className="flex-1 text-xs font-medium text-slate-800">
                          {group.label}: {group.alerts.length} {ALERT_UNIT[group.type]}
                        </span>
                        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                      </button>
                      {isOpen && (
                        <ul className="max-h-60 space-y-0.5 overflow-y-auto border-t border-white/70 px-2 pb-2 pt-1.5">
                          {group.alerts.map(alert => (
                            <li key={alert.id}>
                              <button
                                type="button"
                                onClick={() => goTo(target)}
                                title={alert.message}
                                className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-white/70"
                              >
                                <span className="block truncate text-xs text-slate-800">{alertSubject(alert)}</span>
                                <span className="block truncate text-[11px] text-slate-500">{alert.message}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {errorCount > 0 &&
              Object.entries(categorizedErrors).map(([cat, errs]) => (
                <div key={cat} className="space-y-2">
                  <h4 className="px-2 text-[9px] font-semibold uppercase tracking-widest text-slate-400">{cat}</h4>
                  {(errs as string[]).map((err, i) => (
                    <div key={i} className="flex items-start gap-3 rounded-2xl border border-slate-100 bg-white p-4">
                      <div className="mt-1.5 h-2 w-2 shrink-0 animate-pulse rounded-full bg-rose-500" />
                      <p className="text-xs font-normal leading-relaxed text-slate-600">{err}</p>
                    </div>
                  ))}
                </div>
              ))}
          </>
        )}
      </div>
    </div>
  );

  const drawer = mounted
    ? createPortal(
        <>
          <div
            className={`fixed inset-0 z-modal bg-slate-900/15 ${open ? 'notif-backdrop-in' : 'notif-backdrop-out'}`}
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
          title={rail ? 'Thông báo' : undefined}
          className={`relative flex w-full items-center gap-3 rounded-xl text-left text-sm text-slate-600 transition-colors hover:bg-white/70 hover:text-slate-900 ${
            rail ? 'justify-center px-0 py-2.5' : 'px-3 py-2.5'
          } ${open ? 'bg-white font-semibold text-slate-900 shadow-sm' : ''}`}
        >
          <Bell className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          {!rail && 'Thông báo'}
          {totalBadge > 0 && (
            <span
              className={`flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-medium text-white ${
                rail ? 'absolute right-2 top-1' : 'ml-auto'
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
