import React, { useMemo, useState, useSyncExternalStore } from 'react';
import type { DiagnosisRange } from '../../types';
import { classifyPeriod, dayPeriod, monthPeriod, weekPeriod, yearPeriod, type Period } from '../../src/lib/periods';
import TimeFilter from '../TimeFilter';
import { C } from './theme';

/**
 * Kỳ xem DÙNG CHUNG cho các trang trong Tổng quan (Kinh doanh, Mua hàng & NCC, Nhân viên, Khách hàng):
 * chọn kỳ ở trang nào thì sang trang khác vẫn giữ kỳ đó (user chốt 19/10/2026). Mặc định = tháng này (trang Tổng quan chính mặc định = hôm nay).
 * Lưu trong bộ nhớ + sessionStorage (tải lại trang vẫn giữ trong phiên).
 */
type QuickKey = 'today' | 'week' | 'month' | 'year';
interface RangeState {
  start: string;
  end: string;
}

const STORAGE_KEY = 'cfo:overview-period';
const readStored = (): RangeState => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<RangeState>) : null;
    if (parsed?.start && parsed?.end) return { start: String(parsed.start), end: String(parsed.end) };
  } catch {
    /* không có sessionStorage → dùng mặc định */
  }
  return { start: '', end: '' };
};

let current: RangeState | null = null;
const listeners = new Set<() => void>();
const getState = () => (current ??= readStored());
const setState = (patch: Partial<RangeState>) => {
  current = { ...getState(), ...patch };
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    /* bỏ qua */
  }
  listeners.forEach(l => l());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Chỉ dùng trong bài kiểm tra: xóa kỳ đã chọn. */
export const resetSharedPeriod = () => {
  current = { start: '', end: '' };
  listeners.forEach(l => l());
};

const quickPeriods = (todayKey: string): Record<QuickKey, Period> => {
  const y = Number(todayKey.slice(0, 4));
  return {
    today: dayPeriod(todayKey, todayKey),
    week: weekPeriod(todayKey),
    month: monthPeriod(y, Number(todayKey.slice(5, 7))),
    year: yearPeriod(y),
  };
};

/** Kỳ đang xem (dùng chung) + hàm chọn kỳ. */
export function useSharedPeriod(todayKey: string, fallback: 'month' | 'today' = 'month') {
  const state = useSyncExternalStore(subscribe, getState, getState);
  const period = useMemo(
    () => (state.start && state.end ? classifyPeriod(state.start, state.end, todayKey) : quickPeriods(todayKey)[fallback]),
    [state, todayKey, fallback]
  );
  const pick = (start: string, end: string) => setState({ start, end });
  return { period, pick };
}

const QUICK_LABELS: Record<QuickKey, string> = {
  today: 'Hôm nay',
  week: 'Tuần này',
  month: 'Tháng này',
  year: 'Năm nay',
};

/**
 * Nút chọn kỳ gọn (user duyệt 19/10/2026): 1 nút "Tháng này ▾" thay cho dải 5 nút, để không tranh
 * sự chú ý với thanh chọn trang. Bấm mở bảng chọn nhanh (ngày / tuần / tháng / quý / năm, âm lịch)
 * + "Chọn từ ngày – đến ngày" — dùng lại popup của TimeFilter.
 */
export const PeriodBar: React.FC<{ todayKey: string; fallback?: 'month' | 'today' }> = ({ todayKey, fallback = 'month' }) => {
  const { period } = useSharedPeriod(todayKey, fallback);
  const quick = useMemo(() => quickPeriods(todayKey), [todayKey]);
  const [range, setRange] = useState<DiagnosisRange>('custom');
  const quickKey = (Object.keys(quick) as QuickKey[]).find(k => quick[k].start === period.start && quick[k].end === period.end);
  const label = quickKey ? QUICK_LABELS[quickKey] : period.label;
  return (
    <div role="group" aria-label="Chọn kỳ xem" className="flex shrink-0">
      <TimeFilter
        variant="range"
        layout="inline"
        labelOverride={label}
        diagnosisRange={range}
        setDiagnosisRange={setRange}
        diagStartDate={period.start}
        setDiagStartDate={v => setState({ start: v, end: getState().end || period.end })}
        diagEndDate={period.end}
        setDiagEndDate={v => setState({ end: v, start: getState().start || period.start })}
        confirmLabel="Xem"
        startBlank
        customTrigger={{
          label,
          className:
            'flex h-10 min-w-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white pl-4 pr-3 text-sm font-semibold transition hover:bg-slate-50 [&>svg]:!block',
          style: { color: C.navy, boxShadow: '0 1px 2px rgba(20,27,52,.06), 0 4px 12px -6px rgba(20,27,52,.2)' },
        }}
      />
    </div>
  );
};
