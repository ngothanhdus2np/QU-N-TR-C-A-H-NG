import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ExpenseStructure, IncomeStatement, StatementRow } from '../../src/lib/cashFlowMetrics';
import { C, pct, tr } from '../dashboard-ui/theme';
import { NotEnough, Panel } from '../dashboard-ui/components';

/**
 * "Tiền vào, tiền ra" — khung thứ 2 của tab Kinh doanh (sau Kết quả).
 * Chỉ vẽ: mọi con số tính trong src/lib/cashFlowMetrics.ts (có test).
 */

interface Props {
  periodLabel: string;
  structure: ExpenseStructure | null;
  /** null khi chưa có đơn của kỳ (không tính được lãi gộp). */
  statement: IncomeStatement | null;
  expensesApplicable: boolean;
  loading: boolean;
  onOpenExpenses: () => void;
}

const BAR_COLORS = [C.navy, C.peri, C.periLight, C.amber, C.lime, C.pale2026];

const moneyText = (row: StatementRow) => {
  const v = tr(row.value);
  if (row.kind === 'minus' && row.value !== 0) return `− ${v}`;
  return v;
};

const rowStyle = (row: StatementRow): React.CSSProperties => {
  if (row.kind === 'total') return { background: C.periSoft, color: C.navy, fontWeight: 700 };
  if (row.kind === 'subtotal') return { fontWeight: 600, borderTop: `1px solid ${C.line}` };
  if (row.kind === 'sub') return { color: C.muted, paddingLeft: 18, fontSize: 13 };
  if (row.kind === 'minus') return { color: C.text2 };
  return {};
};

const ChangeChip: React.FC<{ value: number | null; goodWhenDown?: boolean; suffix?: string }> = ({
  value,
  goodWhenDown = true,
  suffix,
}) => {
  if (value === null) return <span style={{ color: C.muted }}>chưa có kỳ trước để so</span>;
  const up = value > 0;
  const good = goodWhenDown ? !up : up;
  const flat = Math.abs(value) < 0.05;
  return (
    <span style={{ color: flat ? C.muted : good ? C.limeText : C.redText }}>
      {pct(value, 1, true)}
      {suffix}
    </span>
  );
};

const CashFlowSection: React.FC<Props> = ({ periodLabel, structure, statement, expensesApplicable, loading, onOpenExpenses }) => {
  const [open, setOpen] = useState(false);

  return (
    <Panel as="section" labelledBy="kd-tvtr" className="flex min-w-0 flex-col gap-4 px-5 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="kd-tvtr" className="m-0 text-base font-semibold">
          Tiền vào, tiền ra · {periodLabel}
        </h2>
        <span className="text-[12.5px]" style={{ color: C.muted }}>
          Đơn vị: triệu đồng
        </span>
      </div>

      {!expensesApplicable ? (
        <NotEnough text="Chi phí ghi theo tháng — chọn tháng, quý hoặc năm để xem tiền ra." />
      ) : !structure || structure.count === 0 ? (
        <NotEnough
          loading={loading}
          text="Chưa ghi chi phí kỳ này nên chưa có cơ cấu tiền ra."
          action={{ label: 'Ghi chi phí', onClick: onOpenExpenses }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          {/* ---- Cơ cấu chi phí ---- */}
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex h-3 w-full overflow-hidden rounded-full" style={{ background: C.track }} aria-hidden="true">
              {structure.lines.slice(0, 6).map((line, i) => (
                <div
                  key={line.category}
                  style={{ width: `${line.sharePct}%`, background: BAR_COLORS[i % BAR_COLORS.length] }}
                  title={`${line.category}: ${pct(line.sharePct, 0)}`}
                />
              ))}
            </div>
            <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
              {structure.lines.slice(0, 6).map((line, i) => (
                <li key={line.category} className="flex items-baseline justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: BAR_COLORS[i % BAR_COLORS.length] }} />
                    <span className="truncate">{line.category}</span>
                    <span className="shrink-0 text-[12.5px]" style={{ color: C.muted }}>
                      {pct(line.sharePct, 0)}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                    {line.changePct !== null && (
                      <span className="text-[12px]">
                        <ChangeChip value={line.changePct} />
                      </span>
                    )}
                    <strong className="font-semibold">{tr(line.amount)}</strong>
                  </span>
                </li>
              ))}
              {structure.lines.length > 6 && (
                <li className="flex items-baseline justify-between gap-3" style={{ color: C.muted }}>
                  <span>Còn {structure.lines.length - 6} khoản nhỏ khác</span>
                  <span className="tabular-nums">
                    {tr(structure.lines.slice(6).reduce((s, l) => s + l.amount, 0))}
                  </span>
                </li>
              )}
            </ul>
          </div>

          {/* ---- 3 con số ---- */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
            <Mini
              title="Tổng chi phí"
              value={`${tr(structure.total)} tr`}
              foot={
                <>
                  <ChangeChip value={structure.prev?.totalChangePct ?? null} suffix={structure.prev ? ` so với ${structure.prev.label}` : ''} />
                </>
              }
            />
            <Mini
              title="Chi phí trung bình 1 ngày"
              value={structure.perDay !== null ? `${tr(structure.perDay)} tr` : '—'}
              foot={<ChangeChip value={structure.prev?.perDayChangePct ?? null} />}
            />
            <Mini
              title="Chi phí / doanh thu"
              value={structure.ratioPct !== null ? pct(structure.ratioPct, 1) : '—'}
              foot={
                structure.prev?.ratioDeltaPts != null ? (
                  <span style={{ color: Math.abs(structure.prev.ratioDeltaPts) < 0.05 ? C.muted : structure.prev.ratioDeltaPts < 0 ? C.limeText : C.redText }}>
                    {structure.prev.ratioDeltaPts > 0 ? '+' : ''}
                    {structure.prev.ratioDeltaPts.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} điểm % so với {structure.prev.label}
                  </span>
                ) : (
                  <span style={{ color: C.muted }}>chưa có kỳ trước để so</span>
                )
              }
            />
          </div>
        </div>
      )}

      {/* ---- Bảng kết quả kinh doanh (mặc định gập) ---- */}
      <div className="rounded-2xl" style={{ background: '#F7F8FB' }}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="kd-tvtr-bang"
          onClick={() => setOpen(v => !v)}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl px-4 text-left text-sm font-semibold"
          style={{ color: C.navy }}
        >
          Xem kết quả kinh doanh chi tiết (10 dòng)
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {open && (
          <div id="kd-tvtr-bang" className="px-4 pb-4">
            {statement ? (
              <dl className="m-0 flex flex-col text-sm">
                {statement.rows.map(row => (
                  <div
                    key={row.id}
                    className="flex items-baseline justify-between gap-3 rounded-lg px-2 py-2"
                    style={rowStyle(row)}
                  >
                    <dt className="min-w-0">
                      {row.label}
                      {row.note && (
                        <span className="ml-2 text-[12px] font-normal" style={{ color: C.muted }}>
                          {row.note}
                        </span>
                      )}
                    </dt>
                    <dd
                      className="m-0 shrink-0 tabular-nums"
                      style={row.value < 0 && row.kind !== 'minus' ? { color: C.redText } : undefined}
                    >
                      {moneyText(row)}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <NotEnough
                loading={loading}
                text={expensesApplicable ? 'Chưa có đơn bán của kỳ này để lập bảng.' : 'Chi phí ghi theo tháng — chọn tháng, quý hoặc năm để lập bảng.'}
              />
            )}
          </div>
        )}
      </div>
    </Panel>
  );
};

const Mini: React.FC<{ title: string; value: string; foot: React.ReactNode }> = ({ title, value, foot }) => (
  <div className="flex min-w-0 flex-col gap-1 rounded-2xl px-4 py-3" style={{ background: '#F7F8FB' }}>
    <div className="text-[13px]" style={{ color: C.muted }}>
      {title}
    </div>
    <div className="text-[22px] font-light tracking-tight tabular-nums">{value}</div>
    <div className="text-[12.5px]">{foot}</div>
  </div>
);

export default CashFlowSection;
