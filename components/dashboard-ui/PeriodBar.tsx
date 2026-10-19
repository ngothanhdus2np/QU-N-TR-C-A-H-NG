import React, { useMemo, useState } from 'react';
import type { DiagnosisRange } from '../../types';
import { classifyPeriod, dayPeriod, monthPeriod, weekPeriod, yearPeriod, type Period } from '../../src/lib/periods';
import TimeFilter from '../TimeFilter';
import { C } from './theme';

/**
 * Dải chọn kỳ Hôm nay / Tuần này / Tháng này / Năm nay / Tùy chỉnh — cùng hình thức màn Kinh doanh.
 * `usePeriodBar(todayKey, 'year')` trả kỳ đang xem + phần tử dải nút.
 */
type QuickKey = 'today' | 'week' | 'month' | 'year';

const QUICK_BUTTONS: { key: QuickKey; label: string }[] = [
  { key: 'today', label: 'Hôm nay' },
  { key: 'week', label: 'Tuần này' },
  { key: 'month', label: 'Tháng này' },
  { key: 'year', label: 'Năm nay' },
];

const segBtn =
  'flex h-10 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-0.5 text-[11px] font-semibold tracking-tight transition min-[380px]:text-[12px] min-[400px]:text-[13px] sm:px-4 sm:text-sm sm:tracking-normal';

export function usePeriodBar(todayKey: string, initial: QuickKey = 'month') {
  const quick = useMemo(() => {
    const y = Number(todayKey.slice(0, 4));
    return {
      today: dayPeriod(todayKey, todayKey),
      week: weekPeriod(todayKey),
      month: monthPeriod(y, Number(todayKey.slice(5, 7))),
      year: yearPeriod(y),
    } as Record<QuickKey, Period>;
  }, [todayKey]);
  const [range, setRange] = useState<DiagnosisRange>('custom');
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const pick = (start: string, end: string) => {
    setRange('custom');
    setRangeStart(start);
    setRangeEnd(end);
  };
  const period = useMemo(
    () => (rangeStart && rangeEnd ? classifyPeriod(rangeStart, rangeEnd, todayKey) : quick[initial]),
    [rangeStart, rangeEnd, todayKey, quick, initial]
  );
  const quickKey = (Object.keys(quick) as QuickKey[]).find(k => quick[k].start === period.start && quick[k].end === period.end);

  const bar = (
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
        diagStartDate={rangeStart || period.start}
        setDiagStartDate={setRangeStart}
        diagEndDate={rangeEnd || period.end}
        setDiagEndDate={setRangeEnd}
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
  return { period, pick, bar };
}
