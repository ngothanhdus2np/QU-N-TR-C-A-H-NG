import React, { useMemo, useState, useSyncExternalStore } from 'react';
import type { DiagnosisRange } from '../../types';
import { classifyPeriod, dayPeriod, monthPeriod, weekPeriod, yearPeriod, type Period } from '../../src/lib/periods';
import TimeFilter from '../TimeFilter';
import { C } from './theme';

/**
 * Kỳ xem DÙNG CHUNG cho các trang trong Tổng quan (Kinh doanh, Mua hàng & NCC, Nhân viên, Khách hàng):
 * chọn kỳ ở trang nào thì sang trang khác vẫn giữ kỳ đó (user chốt 19/10/2026). Mặc định = tháng này.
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
export function useSharedPeriod(todayKey: string) {
  const state = useSyncExternalStore(subscribe, getState, getState);
  const period = useMemo(
    () => (state.start && state.end ? classifyPeriod(state.start, state.end, todayKey) : quickPeriods(todayKey).month),
    [state, todayKey]
  );
  const pick = (start: string, end: string) => setState({ start, end });
  return { period, pick };
}

const QUICK_BUTTONS: { key: QuickKey; label: string }[] = [
  { key: 'today', label: 'Hôm nay' },
  { key: 'week', label: 'Tuần này' },
  { key: 'month', label: 'Tháng này' },
  { key: 'year', label: 'Năm nay' },
];

const segBtn =
  'flex h-10 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-0.5 text-[11px] font-semibold tracking-tight transition min-[380px]:text-[12px] min-[400px]:text-[13px] sm:px-4 sm:text-sm sm:tracking-normal';

/** Dải nút Hôm nay / Tuần này / Tháng này / Năm nay / Tùy chỉnh (popup chọn ngày). */
export const PeriodBar: React.FC<{ todayKey: string }> = ({ todayKey }) => {
  const { period, pick } = useSharedPeriod(todayKey);
  const quick = useMemo(() => quickPeriods(todayKey), [todayKey]);
  const [range, setRange] = useState<DiagnosisRange>('custom');
  const quickKey = (Object.keys(quick) as QuickKey[]).find(k => quick[k].start === period.start && quick[k].end === period.end);
  return (
    <div
      role="group"
      aria-label="Chọn kỳ xem"
      className="grid w-full grid-cols-5 gap-0.5 rounded-full bg-white p-1 sm:w-auto sm:gap-1"
      style={{ boxShadow: '0 1px 2px rgba(20,27,52,.05)' }}
    >
      {QUICK_BUTTONS.map(b => {
        const active = quickKey === b.key;
        return (
          <button
            key={b.key}
            type="button"
            aria-pressed={active}
            onClick={() => pick(quick[b.key].start, quick[b.key].end)}
            className={`${segBtn} ${active ? '' : 'hover:bg-slate-100'}`}
            style={active ? { background: C.navy, color: '#FFFFFF' } : { color: C.text2 }}
          >
            <span className="truncate">{b.label}</span>
          </button>
        );
      })}
      <TimeFilter
        variant="range"
        diagnosisRange={range}
        setDiagnosisRange={setRange}
        diagStartDate={period.start}
        setDiagStartDate={v => setState({ start: v, end: getState().end || period.end })}
        diagEndDate={period.end}
        setDiagEndDate={v => setState({ end: v, start: getState().start || period.start })}
        confirmLabel="Xem"
        customTrigger={{
          label: 'Tùy chỉnh',
          active: !quickKey,
          className: `${segBtn} w-full ${quickKey ? 'hover:bg-slate-100' : ''}`,
          style: quickKey ? { color: C.text2 } : { background: C.navy, color: '#FFFFFF' },
        }}
      />
    </div>
  );
};
