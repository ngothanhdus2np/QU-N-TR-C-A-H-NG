import React, { useMemo } from 'react';
import { Info } from 'lucide-react';
import type { AppData } from '../../types';
import { dateKey } from '../../src/lib/overviewMetrics';
import { monthPeriod } from '../../src/lib/periods';
import {
  OVERVIEW_RULES,
  buildAttendanceDays,
  buildStaffMonths,
  buildStaffRows,
  defaultStaffMonth,
  monthLabel,
  monthsBetween,
  monthsEndingAt,
  sumOrderStats,
  sumStaffMonths,
  type AttendanceMark,
  type OrderStats,
} from '../../src/lib/overviewScreens';
import { C, SCREEN_BG, dmy, m, pct, round1, tr } from '../dashboard-ui/theme';
import { AiInsightBox, BigNumber, NotEnough, Panel, Tile } from '../dashboard-ui/components';
import { BarColumns, Legend } from '../dashboard-ui/BarColumns';
import { PeriodBar, useSharedPeriod } from '../dashboard-ui/PeriodBar';
import { useAuthedJson, useSalesAnchor } from '../dashboard-ui/hooks';
import { CardSkeleton } from '../shared/ui/Skeleton';

/**
 * Màn Nhân viên (BUSINESS-SCREEN-01 màn 4) — theo bản xem trước "NhanvienV1" đã duyệt 19/10/2026.
 * Công thức: src/lib/overviewScreens.ts (có test), FORMULAS.md mục 17. File này chỉ vẽ.
 * Theo KỲ DÙNG CHUNG của Tổng quan: doanh số, ngày công, tạm ứng, thiếu hụt đúng khoảng ngày;
 * lương tính theo tháng → cộng các tháng mà kỳ chạm tới.
 */

interface Props {
  data: AppData;
  isLoading?: boolean;
  onNavigate: (tabId: string) => void;
}

const MARK_STYLE: Record<AttendanceMark, { bg: string; fg: string; label: string }> = {
  work: { bg: C.limeSoft, fg: C.limeText, label: 'Đi làm' },
  leave: { bg: C.amberSoft, fg: C.amberText, label: 'Nghỉ có phép' },
  absent: { bg: C.redSoft, fg: C.redText, label: 'Nghỉ không phép' },
  none: { bg: C.track, fg: C.muted, label: 'Chưa chấm' },
};
const WEEK_HEAD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const short = (month: string) => `T${Number(month.slice(5, 7))}`;

const StaffOverview: React.FC<Props> = ({ data, isLoading = false, onNavigate }) => {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const todayKey = useMemo(() => dateKey(new Date()), [data.payroll, data.attendance]);
  const { dailyRevenue, latestDay, stale } = useSalesAnchor(data.revenue, data.posOrders, todayKey);
  const { period, pick } = useSharedPeriod(todayKey);
  const payroll = useMemo(() => data.payroll || [], [data.payroll]);
  const sales = useMemo(() => data.sales || [], [data.sales]);

  const fromKey = period.start;
  const toKey = period.end < todayKey ? period.end : todayKey;
  const months = useMemo(() => monthsBetween(fromKey, toKey < fromKey ? fromKey : toKey), [fromKey, toKey]);
  const lastMonth = months[months.length - 1];
  const singleMonth = months.length === 1;

  /* ---- Lương: cộng các tháng kỳ chạm tới ---- */
  const payMonths = useMemo(
    () => buildStaffMonths({ months, payroll, sales, dailyRevenue, latestDay }),
    [months, payroll, sales, dailyRevenue, latestDay]
  );
  const pay = useMemo(() => sumStaffMonths(payMonths), [payMonths]);
  const prevPay = useMemo(
    () => (singleMonth ? buildStaffMonths({ months: monthsEndingAt(lastMonth, 2).slice(0, 1), payroll, sales, dailyRevenue, latestDay })[0] : null),
    [singleMonth, lastMonth, payroll, sales, dailyRevenue, latestDay]
  );
  const latestPayMonth = useMemo(() => defaultStaffMonth(payroll, latestDay, ''), [payroll, latestDay]);

  /* ---- Doanh số, ngày công, tạm ứng, thiếu hụt: đúng khoảng ngày ---- */
  const rows = useMemo(
    () =>
      buildStaffRows({
        fromKey,
        toKey,
        payrollMonths: months,
        employees: data.employees || [],
        payroll,
        attendance: data.attendance || [],
        sales,
        advances: data.advances || [],
        shortages: data.shortages || [],
      }),
    [fromKey, toKey, months, data.employees, payroll, data.attendance, sales, data.advances, data.shortages]
  );
  const staffSales = rows.reduce((s, r) => s + r.sales, 0);
  const storeRevenue = useMemo(() => {
    let total = 0;
    dailyRevenue.forEach((v, day) => {
      if (day >= fromKey && day <= toKey) total += v;
    });
    return total;
  }, [dailyRevenue, fromKey, toKey]);
  const revenueCovers = Boolean(latestDay) && latestDay >= toKey;
  const staffSalesPct = revenueCovers && storeRevenue > 0 ? (staffSales / storeRevenue) * 100 : null;

  /* ---- % đơn có ghi người bán (bảng tính sẵn theo tháng) ---- */
  const ordersRes = useAuthedJson<{ rows: (Partial<OrderStats> & { month: string })[] }>('/api/overview/orders?months=36');
  const orderStats = useMemo(() => sumOrderStats((ordersRes.data?.rows ?? []).filter(r => months.includes(r.month))), [ordersRes.data, months]);
  const taggedPct = orderStats.orders > 0 ? (orderStats.with_staff / orderStats.orders) * 100 : null;

  const inRange = (d?: string) => {
    const day = String(d || '').slice(0, 10);
    return day >= fromKey && day <= toKey;
  };
  const advances = useMemo(
    () => (data.advances || []).filter(a => inRange(a.date)).sort((a, b) => b.date.localeCompare(a.date)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.advances, fromKey, toKey]
  );
  const shortages = useMemo(
    () => (data.shortages || []).filter(x => inRange(x.date)).sort((a, b) => b.date.localeCompare(a.date)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.shortages, fromKey, toKey]
  );

  /* ---- Biểu đồ: các tháng của kỳ (≥ 3 tháng), không thì 6 tháng tới tháng cuối của kỳ ---- */
  const chartMonths = useMemo(() => {
    const list = months.length >= 3 ? months.slice(-12) : monthsEndingAt(lastMonth, 6);
    return buildStaffMonths({ months: list, payroll, sales, dailyRevenue, latestDay }).filter(x => x.hasPayroll || x.staffSales > 0);
  }, [months, lastMonth, payroll, sales, dailyRevenue, latestDay]);

  /* ---- Lịch chấm công: tháng cuối của kỳ có chấm công ---- */
  const calendarMonth = useMemo(() => {
    const att = data.attendance || [];
    return [...months].reverse().find(mo => att.some(a => String(a.date || '').startsWith(mo))) ?? lastMonth;
  }, [months, lastMonth, data.attendance]);

  if (isLoading) {
    return (
      <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    );
  }

  const advanceTotal = advances.reduce((s, a) => s + (Number(a.amount) || 0), 0);
  const shortageTotal = shortages.reduce((s, a) => s + (Number(a.amount) || 0), 0);
  const nameOf = (employeeId: string, fallback?: string) =>
    rows.find(r => r.employeeId === employeeId)?.name || (data.employees || []).find(e => e.id === employeeId)?.name || fallback || 'Nhân viên';
  const firstWeekday = (new Date(`${calendarMonth}-01T12:00:00`).getDay() + 6) % 7; // T2 = 0
  const incomplete = chartMonths.filter(x => !x.revenueComplete && x.storeRevenue > 0);
  const payLabel = pay.months.length === 0
    ? ''
    : pay.months.length === 1
      ? monthLabel(pay.months[0])
      : `${short(pay.months[0])}–${short(pay.months[pay.months.length - 1])}/${pay.months[pay.months.length - 1].slice(0, 4)}`;
  const isPartialMonth = singleMonth && (period.kind === 'day' || period.kind === 'week' || period.kind === 'custom');
  const goLatestPay = latestPayMonth
    ? () => {
        const mp = monthPeriod(Number(latestPayMonth.slice(0, 4)), Number(latestPayMonth.slice(5, 7)));
        pick(mp.start, mp.end);
      }
    : undefined;

  const anon = new Map(rows.map((r, i) => [r.employeeId, `Nhân viên ${String.fromCharCode(65 + i)}`]));
  const aiContext = {
    ky: period.label,
    tuNgay: fromKey,
    denNgay: toKey,
    soNhanVien: rows.length,
    cacThangLuong: pay.months,
    luongTrieu: pay.hasPayroll ? m(pay.payroll) : null,
    luongSoVoiDoanhThuPct: round1(pay.payrollPct),
    motDongLuongMangVe: round1(pay.salesPerSalary),
    nhanVienBanDuocTrieu: m(staffSales),
    doanhThuCuaHangTrieu: revenueCovers ? m(storeRevenue) : null,
    nhanVienBanDuocPctDoanhThu: round1(staffSalesPct),
    phanTramDonCoGhiNguoiBan: round1(taggedPct),
    theoThang: chartMonths.map(x => ({
      thang: x.month,
      luongTrieu: m(x.payroll),
      nhanVienBanTrieu: m(x.staffSales),
      doanhThuCuaHangTrieu: x.revenueComplete ? m(x.storeRevenue) : null,
    })),
    tungNguoi: rows.map(r => ({
      ten: anon.get(r.employeeId),
      ngayCong: r.workDays,
      banDuocTrieu: m(r.sales),
      luongTrieu: r.salaryCost === null ? null : m(r.salaryCost),
      tamUngTrieu: m(r.advance),
      soLanTamUng: r.advanceCount,
      thieuHutTrieu: m(r.shortage),
      soLanThieuHut: r.shortageCount,
    })),
    canhBao: [
      !revenueCovers ? `Số bán hàng của cửa hàng chỉ đến ${latestDay}` : null,
      taggedPct !== null && taggedPct < OVERVIEW_RULES.staffTaggedMinPct ? 'Nhiều đơn chưa ghi người bán' : null,
      !pay.hasPayroll ? 'Kỳ này chưa có bảng lương' : null,
      isPartialMonth ? 'Lương là của cả tháng, kỳ đang xem ngắn hơn 1 tháng' : null,
    ].filter(Boolean),
  };

  return (
    <div className="min-h-full px-4 py-5 md:px-6 lg:px-8" style={{ background: SCREEN_BG, color: C.navy }}>
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
        {/* ---------- Tiêu đề + kỳ dùng chung ---------- */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="m-0 text-[30px] font-light leading-tight tracking-tight md:text-[38px]">Nhân viên</h1>
            <p className="m-0 mt-1 text-sm" style={{ color: C.muted }}>
              <strong className="font-semibold" style={{ color: C.navy }}>
                {period.label}
              </strong>
              {` · ${rows.length} người`}
              {payLabel && period.kind !== 'month' ? ` · lương tính theo tháng: ${payLabel}` : ''}
            </p>
          </div>
          <PeriodBar todayKey={todayKey} />
        </div>

        {taggedPct !== null && taggedPct < OVERVIEW_RULES.staffTaggedMinPct && (
          <div
            className="flex flex-wrap items-center gap-3 rounded-[20px] px-4 py-3 text-sm"
            style={{ background: C.amberSoft, color: C.amberText }}
            role="status"
          >
            <Info className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            <span className="min-w-[200px] flex-1">
              <strong>Chỉ {pct(taggedPct, 0)} đơn có ghi tên người bán.</strong> Doanh số theo nhân viên đang thiếu — khi bán, chọn tên
              nhân viên trên màn Bán hàng để số này đúng.
            </span>
          </div>
        )}
        {stale && (!revenueCovers || !pay.hasPayroll) && (
          <div
            className="flex flex-wrap items-center gap-3 rounded-[20px] px-4 py-3 text-sm"
            style={{ background: C.amberSoft, color: C.amberText }}
            role="status"
          >
            <Info className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            <span className="min-w-[200px] flex-1">
              Số liệu bán hàng mới nhất đến ngày <strong>{dmy(latestDay)}</strong>
              {pay.hasPayroll ? ' — chưa so được lương với doanh thu của kỳ này.' : ' — kỳ này chưa có bảng lương.'}
            </span>
            {!pay.hasPayroll && goLatestPay && (
              <button
                type="button"
                onClick={goLatestPay}
                className="rounded-full px-3.5 py-1.5 text-sm font-semibold text-white"
                style={{ background: C.amberText }}
              >
                Xem {monthLabel(latestPayMonth)}
              </button>
            )}
          </div>
        )}

        {/* ---------- 5 ô số liệu ---------- */}
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
          <Tile twoLineTitleOnMobile title="Tổng lương">
            {pay.hasPayroll ? (
              <>
                <BigNumber value={tr(pay.payroll, 2)} unit="triệu" />
                <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
                  {isPartialMonth ? `Lương cả ${payLabel}` : `Thực nhận + tạm ứng · ${payLabel}`}
                  {prevPay && !isPartialMonth ? ` · tháng trước ${prevPay.hasPayroll ? `${tr(prevPay.payroll, 2)} tr` : 'chưa có'}` : ''}
                </div>
              </>
            ) : (
              <NotEnough
                text="Kỳ này chưa có bảng lương."
                action={
                  goLatestPay
                    ? { label: `Xem ${monthLabel(latestPayMonth)}`, onClick: goLatestPay }
                    : { label: 'Mở bảng lương', onClick: () => onNavigate('payroll-summary') }
                }
              />
            )}
          </Tile>
          <Tile twoLineTitleOnMobile title="Lương so với doanh thu">
            {pay.payrollPct !== null ? (
              <>
                <BigNumber value={pct(pay.payrollPct, 1)} unit="" />
                <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
                  Doanh thu cửa hàng {payLabel}
                </div>
              </>
            ) : (
              <NotEnough text={!pay.hasPayroll ? 'Chưa có bảng lương.' : 'Tháng chưa đủ số bán hàng.'} />
            )}
          </Tile>
          <Tile twoLineTitleOnMobile title="Nhân viên bán được">
            <BigNumber value={tr(staffSales)} unit="triệu" />
            <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
              {staffSalesPct !== null ? `≈ ${pct(staffSalesPct, 0)} doanh thu cửa hàng` : 'Theo bảng doanh số nhân viên'}
            </div>
          </Tile>
          <Tile twoLineTitleOnMobile title="1 đồng lương mang về">
            {pay.salesPerSalary !== null ? (
              <>
                <BigNumber value={pay.salesPerSalary.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} unit="đồng bán" />
                <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
                  Doanh số nhân viên ÷ lương · {payLabel}
                </div>
              </>
            ) : (
              <NotEnough text="Chưa có bảng lương." />
            )}
          </Tile>
          <Tile twoLineTitleOnMobile title="Tạm ứng · thiếu hụt" className="col-span-2 xl:col-span-1">
            <BigNumber value={`${advances.length} · ${shortages.length}`} unit="lần" color={shortages.length > 0 ? C.redText : undefined} />
            <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
              Tạm ứng {tr(advanceTotal, 2)} tr · thiếu hụt {tr(shortageTotal, 2)} tr
            </div>
          </Tile>
        </div>

        {/* ---------- Biểu đồ + chấm công ---------- */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Panel as="section" labelledBy="nv-thang" className="flex min-w-0 flex-col gap-3 px-5 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="nv-thang" className="m-0 text-base font-semibold">
                Doanh số nhân viên và lương theo tháng
              </h2>
              <Legend
                items={[
                  { name: 'Doanh thu cửa hàng', color: C.periLight },
                  { name: 'Nhân viên bán', color: C.navy },
                  { name: 'Lương (×10)', color: C.lime },
                ]}
              />
            </div>
            {chartMonths.length === 0 ? (
              <NotEnough text="Chưa có bảng lương hay doanh số nhân viên trong 6 tháng này." />
            ) : (
              <>
                <BarColumns
                  labels={chartMonths.map(x => `T${Number(x.month.slice(5, 7))}`)}
                  ariaLabels={chartMonths.map(
                    x =>
                      `${monthLabel(x.month)}: cửa hàng ${x.revenueComplete ? `${tr(x.storeRevenue)} triệu` : 'chưa đủ số'}, nhân viên bán ${tr(x.staffSales)} triệu, lương ${tr(x.payroll, 2)} triệu`
                  )}
                  series={[
                    { name: 'Doanh thu cửa hàng', color: C.periLight, values: chartMonths.map(x => (x.revenueComplete ? x.storeRevenue : null)) },
                    { name: 'Nhân viên bán', color: C.navy, values: chartMonths.map(x => x.staffSales) },
                    { name: 'Lương ×10', color: C.lime, values: chartMonths.map(x => x.payroll * 10) },
                  ]}
                  barWidthPct={26}
                  gapClass="gap-4"
                />
                <p className="m-0 text-[13px]" style={{ color: C.muted }}>
                  Lương nhân 10 để dễ nhìn cạnh doanh thu.
                  {incomplete.length > 0
                    ? ` ${incomplete.map(x => `Tháng ${Number(x.month.slice(5, 7))}`).join(', ')} chưa vẽ doanh thu cửa hàng vì số bán mới có đến ${dmy(latestDay)}.`
                    : ''}
                </p>
              </>
            )}
          </Panel>

          <Panel as="section" labelledBy="nv-cc" className="flex min-w-0 flex-col gap-3 px-5 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="nv-cc" className="m-0 text-base font-semibold">
                Chấm công {monthLabel(calendarMonth)}
              </h2>
              <button type="button" onClick={() => onNavigate('payroll-attendance')} className="text-[13px] font-semibold underline">
                Mở chấm công
              </button>
            </div>
            {rows.length === 0 ? (
              <NotEnough text="Chưa có nhân viên nào chấm công trong kỳ này." />
            ) : (
              rows.slice(0, 3).map(r => {
                const days = buildAttendanceDays(data.attendance || [], r.employeeId, calendarMonth);
                return (
                <div key={r.employeeId} className="flex flex-col gap-1.5">
                  <div className="text-[13px]" style={{ color: C.muted }}>
                    <strong className="font-semibold" style={{ color: C.navy }}>
                      {r.name}
                    </strong>{' '}
                    · {days.filter(d => d.mark === 'work').length} ngày công
                  </div>
                  <div className="grid grid-cols-7 gap-1 text-center text-[11px]" style={{ color: C.muted }} aria-hidden="true">
                    {WEEK_HEAD.map(d => (
                      <span key={d}>{d}</span>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {Array.from({ length: firstWeekday }).map((_, i) => (
                      <span key={`pad${i}`} />
                    ))}
                    {days.map(d => {
                      const s = MARK_STYLE[d.mark];
                      return (
                        <div
                          key={d.day}
                          className="flex h-8 items-center justify-center rounded-lg text-xs tabular-nums"
                          style={{ background: s.bg, color: s.fg }}
                          title={`${d.day}/${Number(calendarMonth.slice(5, 7))}: ${s.label}`}
                          aria-label={`Ngày ${d.day}: ${s.label}`}
                        >
                          {d.day}
                        </div>
                      );
                    })}
                  </div>
                </div>
                );
              })
            )}
            <Legend
              items={(['work', 'leave', 'absent', 'none'] as AttendanceMark[]).map(k => ({ name: MARK_STYLE[k].label, color: MARK_STYLE[k].bg }))}
            />
          </Panel>
        </div>

        {/* ---------- Từng nhân viên ---------- */}
        <Panel as="section" labelledBy="nv-bang" className="min-w-0 px-2.5 pb-2.5 pt-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-3 pb-2">
            <h2 id="nv-bang" className="m-0 text-base font-semibold">
              Từng nhân viên · {period.label}
            </h2>
            <button type="button" onClick={() => onNavigate('payroll-summary')} className="text-[13px] font-semibold underline">
              Mở bảng lương
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-[13.5px]">
              <thead>
                <tr className="text-[12.5px]" style={{ color: C.muted }}>
                  {['Nhân viên', 'Ngày công', 'Bán được', 'Lương', 'Tạm ứng', 'Thiếu hụt', 'Thực nhận'].map((h, i) => (
                    <th
                      key={h}
                      scope="col"
                      className={`whitespace-nowrap border-b px-3 py-2.5 font-semibold ${i === 0 ? 'text-left' : 'text-right'}`}
                      style={{ borderColor: '#E3E6EE' }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-3" style={{ color: C.muted }}>
                      Chưa có số liệu nhân viên tháng này.
                    </td>
                  </tr>
                ) : (
                  rows.map(r => (
                    <tr key={r.employeeId} className="border-b" style={{ borderColor: C.line }}>
                      <td className="px-3 py-2.5 font-semibold">{r.name}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.workDays}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{tr(r.sales)} tr</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.salaryCost === null ? '—' : `${tr(r.salaryCost, 2)} tr`}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.advance ? `${tr(r.advance, 2)} tr` : '—'}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums" style={{ color: r.shortage ? C.redText : undefined }}>
                        {r.shortage ? `${tr(r.shortage, 2)} tr` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{r.netPay === null ? '—' : `${tr(r.netPay, 2)} tr`}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        {/* ---------- Tạm ứng & thiếu hụt ---------- */}
        <Panel as="section" labelledBy="nv-ut" className="flex min-w-0 flex-col gap-2.5 px-5 py-5">
          <h2 id="nv-ut" className="m-0 text-base font-semibold">
            Tạm ứng và thiếu hụt · {period.label}
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[
              { title: `Tạm ứng (${advances.length} lần)`, list: advances, color: C.text2, valueColor: undefined },
              { title: `Thiếu hụt khi kiểm két (${shortages.length} lần)`, list: shortages, color: C.redText, valueColor: C.redText },
            ].map(block => (
              <div key={block.title}>
                <div className="mb-1 text-[12.5px] font-semibold" style={{ color: block.color }}>
                  {block.title}
                </div>
                {block.list.length === 0 ? (
                  <div className="border-t py-2 text-[13px]" style={{ borderColor: C.line, color: C.muted }}>
                    Không có
                  </div>
                ) : (
                  block.list.slice(0, 6).map(item => (
                    <div key={item.id} className="flex justify-between gap-3 border-t py-1.5 text-[13.5px]" style={{ borderColor: C.line }}>
                      <span className="min-w-0 truncate">
                        {dmy(String(item.date).slice(0, 10))} · {nameOf(item.employeeId, item.employeeName)}
                        {item.reason ? <span style={{ color: C.muted }}> · {item.reason}</span> : null}
                      </span>
                      <span className="shrink-0 tabular-nums" style={{ color: block.valueColor }}>
                        {(Number(item.amount) || 0).toLocaleString('vi-VN')} đ
                      </span>
                    </div>
                  ))
                )}
              </div>
            ))}
          </div>
        </Panel>

        <AiInsightBox
          endpoint="/api/ai/staff-insight"
          cachePrefix="staff-insight"
          headingId="nv-ai"
          title="CFO Brain phân tích nhân sự"
          description="Lương có hợp với doanh thu không, giờ nào cần thêm người, thiếu hụt có lặp lại không."
          buttonLabel="Nhờ AI phân tích nhân sự"
          disabled={rows.length === 0}
          contextData={aiContext}
        />
      </div>
    </div>
  );
};

export default StaffOverview;
