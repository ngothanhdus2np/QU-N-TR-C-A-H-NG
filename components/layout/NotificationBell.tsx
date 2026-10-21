import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Bell, CheckCircle2, PackageX, TrendingDown } from 'lucide-react';
import type { AppAlert } from '../../types';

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
}

/** Chuông thông báo hệ thống: cảnh báo AI (hết hàng, nợ quá hạn, doanh thu giảm) + lỗi đồng bộ. Dùng chung cho thanh trên và menu trái. */
const NotificationBell: React.FC<NotificationBellProps> = ({ alerts = [], syncErrors, variant = 'icon', rail = false }) => {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ left: number; bottom: number } | null>(null);

  const errorCount = syncErrors?.length ?? 0;
  const totalBadge = errorCount + alerts.length;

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

  // Dạng dòng ở menu trái: bảng mở ra bên phải menu, đáy bảng ngang đáy nút.
  const toggle = () => {
    if (!open && variant === 'row' && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setPos({ left: rect.right + 12, bottom: Math.max(12, window.innerHeight - rect.bottom - 8) });
    }
    setOpen(v => !v);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const panel = (
    <div className="max-h-[70vh] w-96 max-w-[calc(100vw-2rem)] overflow-hidden rounded-[2rem] border border-slate-100 bg-white shadow-[0_20px_50px_rgba(0,0,0,0.12)]">
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 p-5">
        <h3 className="text-2xs font-semibold uppercase tracking-widest text-slate-800">Thông báo hệ thống</h3>
        {totalBadge > 0 && (
          <span className="rounded-full bg-rose-100 px-3 py-1 text-[9px] font-normal uppercase text-rose-600">{totalBadge} cảnh báo</span>
        )}
      </div>
      <div className="max-h-96 space-y-3 overflow-y-auto p-4">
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
            {alerts.length > 0 && (
              <div className="space-y-2">
                <h4 className="px-2 text-[9px] font-semibold uppercase tracking-widest text-slate-400">Cảnh báo AI</h4>
                {alerts.map(alert => {
                  const Icon = ALERT_ICONS[alert.type] ?? AlertTriangle;
                  const isCritical = alert.severity === 'critical';
                  return (
                    <div
                      key={alert.id}
                      className={`flex items-start gap-3 rounded-2xl border p-4 ${isCritical ? 'border-rose-100 bg-rose-50' : 'border-amber-100 bg-amber-50'}`}
                    >
                      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${isCritical ? 'text-rose-500' : 'text-amber-500'}`} />
                      <div>
                        <p className="text-xs font-normal text-slate-800">{alert.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{alert.message}</p>
                      </div>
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
        {open && pos &&
          createPortal(
            <>
              <div className="fixed inset-0 z-modal" onClick={() => setOpen(false)} />
              <div className="fixed z-modal" style={{ left: pos.left, bottom: pos.bottom }} role="dialog" aria-label="Thông báo hệ thống">
                {panel}
              </div>
            </>,
            document.body
          )}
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
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-2">{panel}</div>
        </>
      )}
    </div>
  );
};

export default NotificationBell;
