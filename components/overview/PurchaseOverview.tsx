import React, { useMemo, useState } from 'react';
import { Info, Plus, Wallet } from 'lucide-react';
import type { AppData } from '../../types';
import { dateKey } from '../../src/lib/overviewMetrics';
import { dayOf } from '../../src/lib/inventoryMetrics';
import {
  OVERVIEW_RULES,
  aggregateSuppliers,
  buildPurchaseMonths,
  buildSupplierDebts,
  monthsBetween,
  monthsEndingAt,
  rankSuppliers,
  sumPurchasesInRange,
  type SupplierMonthInput,
} from '../../src/lib/overviewScreens';
import { C, SCREEN_BG, dmy, m, pct, round1, tr, trUnit } from '../dashboard-ui/theme';
import { AiInsightBox, BigNumber, NotEnough, Panel, Pill, Tile } from '../dashboard-ui/components';
import { BarColumns, Legend } from '../dashboard-ui/BarColumns';
import { useAuthedJson, useSalesAnchor } from '../dashboard-ui/hooks';
import { PeriodBar, useSharedPeriod } from '../dashboard-ui/PeriodBar';
import { CardSkeleton } from '../shared/ui/Skeleton';

/**
 * Màn Mua hàng & Nhà cung cấp (BUSINESS-SCREEN-01 màn 3) — theo bản xem trước "MuahangV1" đã duyệt 19/10/2026.
 * Công thức: src/lib/overviewScreens.ts (có test), FORMULAS.md mục 16. File này chỉ vẽ.
 * Nợ là số HIỆN TẠI (không theo kỳ); tiền nhập, nhập so với bán ra, lô bán hết theo NCC theo KỲ DÙNG CHUNG của Tổng quan
 * (đọc bảng máy chủ tính sẵn supplier_month theo tháng).
 */

interface Props {
  data: AppData;
  isLoading?: boolean;
  onNavigate: (tabId: string) => void;
}

const PurchaseOverview: React.FC<Props> = ({ data, isLoading = false, onNavigate }) => {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const todayKey = useMemo(() => dateKey(new Date()), [data.supplierDebts, data.inventoryTransactions]);
  const { latestDay, stale, anchorDay } = useSalesAnchor(data.revenue, data.posOrders, todayKey);
  const anchorMonth = anchorDay.slice(0, 7);
  const suppliers = useMemo(() => data.suppliers || [], [data.suppliers]);

  const debts = useMemo(
    () => buildSupplierDebts(suppliers, data.supplierDebts || [], anchorDay),
    [suppliers, data.supplierDebts, anchorDay]
  );

  /* ---- Kỳ dùng chung: các tháng kỳ chạm tới (bảng tính sẵn theo tháng) ---- */
  const { period } = useSharedPeriod(todayKey);
  const fromKey = period.start;
  const toKey = period.end < todayKey ? period.end : todayKey;
  const months = useMemo(() => monthsBetween(fromKey, toKey < fromKey ? fromKey : toKey), [fromKey, toKey]);
  const firstMonth = months[0];
  const lastMonth = months[months.length - 1];

  const supplierRes = useAuthedJson<{ rows: SupplierMonthInput[] }>('/api/overview/suppliers?months=36');
  const invRes = useAuthedJson<{ monthGroups?: { month: string; cogs: number; source?: string }[] }>('/api/inventory/summary?months=36');
  const rows = useMemo(() => supplierRes.data?.rows ?? [], [supplierRes.data]);
  const hasRows = rows.length > 0;

  const stats = useMemo(
    () => aggregateSuppliers(rows, suppliers, { fromMonth: firstMonth, toMonth: lastMonth, lotFromMonth: firstMonth }),
    [rows, suppliers, firstMonth, lastMonth]
  );
  const statByKey = useMemo(() => new Map(stats.map(s => [s.key, s])), [stats]);
  const ranking = useMemo(() => rankSuppliers(stats), [stats]);

  // Biểu đồ: các tháng của kỳ (≥ 3 tháng, tối đa 12), không thì 7 tháng tới tháng cuối của kỳ.
  const chartMonths = useMemo(
    () => buildPurchaseMonths(rows, invRes.data?.monthGroups ?? [], months.length >= 3 ? months.slice(-12) : monthsEndingAt(lastMonth, 7)),
    [rows, invRes.data, months, lastMonth]
  );
  // Tiền nhập trong kỳ: tính thẳng từ phiếu nếu app đã tải đủ phiếu của kỳ; không thì cộng bảng tháng (tháng trọn).
  const purchase = useMemo(() => {
    const direct = sumPurchasesInRange(data.inventoryTransactions || [], fromKey, toKey);
    if (direct.covered) return { total: direct.total, wholeMonths: false, ok: true };
    const total = buildPurchaseMonths(rows, [], months).reduce((s, x) => s + x.purchase, 0);
    return { total, wholeMonths: true, ok: hasRows };
  }, [data.inventoryTransactions, fromKey, toKey, rows, months, hasRows]);
  // Nhập so với bán ra: theo tháng trọn của kỳ (giá vốn bán ra chỉ có theo tháng).
  const compare = useMemo(() => {
    const list = buildPurchaseMonths(rows, invRes.data?.monthGroups ?? [], months);
    if (!hasRows || list.some(x => x.cogs === null)) return null;
    const total = list.reduce((s, x) => s + x.purchase, 0);
    const cogs = list.reduce((s, x) => s + (x.cogs ?? 0), 0);
    return { purchase: total, cogs, diff: total - cogs, from: list[0].month, to: list[list.length - 1].month };
  }, [rows, invRes.data, months, hasRows]);
  const lot = useMemo(() => {
    let qty = 0;
    let sold = 0;
    let receipts = 0;
    for (const r of rows) {
      const month = String(r.month || '');
      if (month < firstMonth || month > lastMonth || r.lot_complete !== true) continue;
      qty += Number(r.lot_qty) || 0;
      sold += Number(r.lot_sold_30d) || 0;
      receipts += Number(r.receipts) || 0;
    }
    return receipts >= 5 && qty > 0 ? { pct: (sold / qty) * 100, receipts } : null;
  }, [rows, firstMonth, lastMonth]);

  const recent = useMemo(
    () =>
      (data.inventoryTransactions || [])
        .filter(t => t.type === 'Import' && t.date && t.status !== 'cancelled' && t.status !== 'draft')
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 6),
    [data.inventoryTransactions]
  );

  const [showAllDebts, setShowAllDebts] = useState(false);

  if (isLoading) {
    return (
      <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    );
  }

  const activeSuppliers = suppliers.filter(s => s.status !== 'inactive').length;
  const maxDebt = Math.max(1, ...debts.lines.map(l => l.debt));
  const debtLines = showAllDebts ? debts.lines : debts.lines.slice(0, 12);
  const summaryLoading = supplierRes.loading;
  const notComputed = 'Máy chủ đang tính số nhập hàng theo nhà cung cấp (vài giờ sau lần cập nhật đầu tiên). Quay lại sau nhé.';
  const statOf = (key: string, supplierId: string | null) => (supplierId ? statByKey.get(supplierId) : undefined) ?? statByKey.get(key);
  const monthShort = (month: string) => `T${Number(month.slice(5, 7))}`;

  const aiContext = {
    mocTinh: anchorDay,
    noNCC: {
      tongTrieu: m(debts.total),
      soNha: debts.count,
      lauChuaTraTrieu: m(debts.overdueTotal),
      soNhaLauChuaTra: debts.overdueCount,
      nguongNgay: OVERVIEW_RULES.overdueDays,
      chiTiet: debts.lines.slice(0, 12).map(l => ({
        ncc: l.name,
        conNoTrieu: m(l.debt),
        traLanCuoi: l.lastPayment,
        soNgayChuaTra: l.daysSince,
        banHet30NgayPct: round1(statOf(l.key, l.supplierId)?.sellThroughPct ?? null),
      })),
    },
    ky: period.label,
    tienNhapTrongKyTrieu: purchase.ok ? m(purchase.total) : null,
    nhapSoVoiBanRaTrongKy: compare
      ? { tienNhapTrieu: m(compare.purchase), giaVonBanRaTrieu: m(compare.cogs), chenhLechTrieu: m(compare.diff) }
      : null,
    theoThang: chartMonths.map(x => ({ thang: x.month, nhapTrieu: m(x.purchase), giaVonBanRaTrieu: x.cogs === null ? null : m(x.cogs) })),
    banChay: ranking.fast.map(s => ({ ncc: s.name, pct: round1(s.sellThroughPct) })),
    biE: ranking.slow.map(s => ({ ncc: s.name, pct: round1(s.sellThroughPct) })),
    canhBao: [
      stale ? `Số liệu bán hàng chỉ đến ${latestDay}` : null,
      !hasRows ? 'Máy chủ chưa tính xong số nhập theo nhà cung cấp' : null,
    ].filter(Boolean),
  };

  return (
    <div className="min-h-full px-4 py-5 md:px-6 lg:px-8" style={{ background: SCREEN_BG, color: C.navy }}>
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
        {/* ---------- Tiêu đề ---------- */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="m-0 text-[30px] font-light leading-tight tracking-tight md:text-[38px]">Mua hàng &amp; Nhà cung cấp</h1>
            <p className="m-0 mt-1 text-sm" style={{ color: C.muted }}>
              <strong className="font-semibold" style={{ color: C.navy }}>
                {period.label}
              </strong>
              {` · ${activeSuppliers} nhà cung cấp · ${debts.count} nhà đang còn nợ`}
            </p>
          </div>
          <PeriodBar todayKey={todayKey} />
        </div>

        {stale && (
          <div
            className="flex flex-wrap items-center gap-3 rounded-[20px] px-4 py-3 text-sm"
            style={{ background: C.amberSoft, color: C.amberText }}
            role="status"
          >
            <Info className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            <span className="min-w-[200px] flex-1">
              Số liệu bán hàng mới nhất đến ngày <strong>{dmy(latestDay)}</strong> — "lâu chưa trả" tính tới ngày này.
            </span>
          </div>
        )}

        {/* ---------- 5 ô số liệu ---------- */}
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
          <Tile twoLineTitleOnMobile title="Còn nợ nhà cung cấp">
            <BigNumber value={tr(debts.total)} unit="triệu" />
            <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
              {debts.count} nhà cung cấp
            </div>
          </Tile>
          <Tile twoLineTitleOnMobile title="Nợ lâu chưa trả">
            <BigNumber value={tr(debts.overdueTotal)} unit="triệu" color={debts.overdueCount > 0 ? C.redText : undefined} />
            <div className="mt-auto text-[12.5px] font-medium" style={{ color: debts.overdueCount > 0 ? C.redText : C.muted }}>
              {debts.overdueCount > 0
                ? `${debts.overdueCount} nhà quá ${OVERVIEW_RULES.overdueDays} ngày chưa trả · lâu nhất từ ${dmy(debts.oldestSince || '')}`
                : `Không có nhà nào quá ${OVERVIEW_RULES.overdueDays} ngày`}
            </div>
          </Tile>
          <Tile twoLineTitleOnMobile title="Tiền nhập trong kỳ">
            {purchase.ok ? (
              <>
                <BigNumber
                  value={purchase.total >= 1e9 ? (purchase.total / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) : tr(purchase.total)}
                  unit={purchase.total >= 1e9 ? 'tỷ' : 'triệu'}
                />
                <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
                  Đã trừ trả hàng NCC
                  {purchase.wholeMonths && months.length > 1 ? ` · trung bình ${trUnit(purchase.total / months.length)}/tháng` : ''}
                  {purchase.wholeMonths && period.kind === 'custom' ? ' · tính theo tháng trọn' : ''}
                </div>
              </>
            ) : (
              <NotEnough loading={summaryLoading} text={notComputed} />
            )}
          </Tile>
          <Tile twoLineTitleOnMobile title="Nhập so với bán ra">
            {compare ? (
              <>
                <BigNumber
                  value={`${compare.diff > 0 ? '+' : ''}${tr(compare.diff, 0)}`}
                  unit="triệu"
                  color={compare.diff > 0 ? C.redText : C.limeText}
                />
                <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
                  {compare.from === compare.to ? monthShort(compare.from) : `${monthShort(compare.from)}–${monthShort(compare.to)}`}: nhập {trUnit(compare.purchase)} · bán ra theo giá vốn {trUnit(compare.cogs)}
                  {compare.diff > 0 ? ' → tiền dồn thêm vào hàng' : ' → đang bớt hàng tồn'}
                </div>
              </>
            ) : (
              <NotEnough
                loading={summaryLoading || invRes.loading}
                text={hasRows ? 'Chưa có số bán ra của các tháng trong kỳ.' : notComputed}
              />
            )}
          </Tile>
          <Tile twoLineTitleOnMobile title="Lô nhập bán hết" className="col-span-2 xl:col-span-1">
            {lot ? (
              <>
                <BigNumber value={pct(lot.pct, 0)} unit="số đôi" />
                <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
                  Bán được trong 30 ngày đầu · lô nhập trong kỳ · {lot.receipts} phiếu
                </div>
              </>
            ) : (
              <NotEnough loading={summaryLoading} text={hasRows ? 'Kỳ này chưa có đủ phiếu nhập đã qua 30 ngày.' : notComputed} />
            )}
          </Tile>
        </div>

        {/* ---------- Nợ theo nhà cung cấp ---------- */}
        <Panel as="section" labelledBy="mh-no" className="min-w-0 px-2.5 pb-2.5 pt-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-3 pb-2">
            <h2 id="mh-no" className="m-0 text-base font-semibold">
              Nợ theo nhà cung cấp
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[12.5px]" style={{ color: C.muted }}>
                Nợ hiện tại · đỏ = hơn {OVERVIEW_RULES.overdueDays} ngày chưa trả đồng nào
              </span>
              <button
                type="button"
                onClick={() => onNavigate('suppliers')}
                className="flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold"
                style={{ background: C.track }}
              >
                <Wallet className="h-4 w-4" aria-hidden="true" />
                Ghi trả nợ
              </button>
            </div>
          </div>
          {debts.lines.length === 0 ? (
            <p className="m-0 px-3 pb-3 text-sm" style={{ color: C.muted }}>
              Không còn nợ nhà cung cấp nào.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-[13.5px]">
                <thead>
                  <tr className="text-left text-[12.5px]" style={{ color: C.muted }}>
                    <th scope="col" className="whitespace-nowrap border-b px-3 py-2.5 font-semibold" style={{ borderColor: '#E3E6EE' }}>Nhà cung cấp</th>
                    <th scope="col" className="whitespace-nowrap border-b px-3 py-2.5 font-semibold" style={{ borderColor: '#E3E6EE' }}>Còn nợ</th>
                    <th scope="col" className="whitespace-nowrap border-b px-3 py-2.5 font-semibold" style={{ borderColor: '#E3E6EE' }}>Trả lần cuối</th>
                    <th scope="col" className="whitespace-nowrap border-b px-3 py-2.5 text-right font-semibold" style={{ borderColor: '#E3E6EE' }}>Nhập trong kỳ</th>
                    <th scope="col" className="whitespace-nowrap border-b px-3 py-2.5 font-semibold" style={{ borderColor: '#E3E6EE' }}>Hàng bán hết 30 ngày</th>
                    <th scope="col" className="border-b px-3 py-2.5" style={{ borderColor: '#E3E6EE' }}>
                      <span className="sr-only">Trạng thái</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {debtLines.map(line => {
                    const stat = statOf(line.key, line.supplierId);
                    const st = stat?.sellThroughPct ?? null;
                    return (
                      <tr key={line.key} className="border-b" style={{ borderColor: C.line }}>
                        <td className="px-3 py-2.5 font-semibold">{line.name}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-2 w-[120px] overflow-hidden rounded" style={{ background: C.track }}>
                              <div
                                className="h-full"
                                style={{ width: `${Math.max(2, (line.debt / maxDebt) * 100)}%`, background: line.overdue ? C.red : C.peri }}
                              />
                            </div>
                            <span className="whitespace-nowrap font-semibold tabular-nums">{tr(line.debt)} tr</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5" style={{ color: line.overdue ? C.redText : C.text2 }}>
                          {line.lastPayment ? dmy(line.lastPayment) : 'Chưa trả lần nào'}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{stat && hasRows ? `${tr(stat.purchase)} tr` : '—'}</td>
                        <td className="px-3 py-2.5">
                          {st !== null ? (
                            <div className="flex items-center gap-2">
                              <div className="h-2 w-[90px] overflow-hidden rounded" style={{ background: C.track }}>
                                <div className="h-full" style={{ width: `${Math.min(100, st)}%`, background: st < 35 ? C.red : C.lime }} />
                              </div>
                              <span className="tabular-nums">{pct(st, 0)}</span>
                            </div>
                          ) : (
                            <span className="text-[12.5px]" style={{ color: C.muted }}>
                              {hasRows ? 'chưa đủ phiếu' : '—'}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <Pill tone={line.overdue ? 'bad' : 'good'}>{line.overdue ? 'Lâu chưa trả' : 'Bình thường'}</Pill>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {debts.lines.length > 12 && (
            <button
              type="button"
              onClick={() => setShowAllDebts(v => !v)}
              className="mx-3 my-2 text-[13px] font-semibold underline"
            >
              {showAllDebts ? 'Thu gọn' : `Xem cả ${debts.lines.length} nhà`}
            </button>
          )}
        </Panel>

        {/* ---------- Tiền nhập vs bán ra + bán chạy / ế ---------- */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Panel as="section" labelledBy="mh-thang" className="flex min-w-0 flex-col gap-3 px-5 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="mh-thang" className="m-0 text-base font-semibold">
                Tiền nhập và bán ra theo tháng ·{' '}
                {(() => {
                  const y1 = chartMonths[0]?.month.slice(0, 4) ?? '';
                  const y2 = chartMonths[chartMonths.length - 1]?.month.slice(0, 4) ?? '';
                  return y1 === y2 ? y2 : `${y1}–${y2}`;
                })()}
              </h2>
              <Legend
                items={[
                  { name: 'Tiền nhập', color: C.navy },
                  { name: 'Bán ra theo giá vốn', color: C.periLight },
                ]}
              />
            </div>
            {hasRows ? (
              <>
                <BarColumns
                  labels={chartMonths.map(x => monthShort(x.month))}
                  ariaLabels={chartMonths.map(
                    x => `${monthShort(x.month)}: nhập ${tr(x.purchase)} triệu, bán ra theo giá vốn ${x.cogs === null ? 'chưa tính' : `${tr(x.cogs)} triệu`}`
                  )}
                  series={[
                    { name: 'Tiền nhập', color: C.navy, values: chartMonths.map(x => x.purchase) },
                    { name: 'Bán ra', color: C.periLight, values: chartMonths.map(x => x.cogs) },
                  ]}
                  barWidthPct={38}
                />
                <p className="m-0 text-[13px]" style={{ color: C.muted }}>
                  Cột đen cao hơn cột tím = tháng đó nhập nhiều hơn bán ra, tiền dồn vào hàng.
                  {chartMonths.some(x => x.month >= anchorMonth) && latestDay
                    ? ` Số liệu bán hàng mới có đến ${dmy(latestDay)}.`
                    : ''}
                </p>
              </>
            ) : (
              <NotEnough loading={summaryLoading} text={notComputed} />
            )}
          </Panel>

          <Panel as="section" labelledBy="mh-ncc" className="flex min-w-0 flex-col gap-2.5 px-5 py-5">
            <div>
              <h2 id="mh-ncc" className="m-0 text-base font-semibold">
                Hàng của ai bán chạy, của ai bị ế
              </h2>
              <p className="m-0 mt-0.5 text-[13px]" style={{ color: C.muted }}>
                Lô nhập trong kỳ bán được bao nhiêu % trong 30 ngày đầu · cần ít nhất{' '}
                {OVERVIEW_RULES.supplierMinReceipts} phiếu
              </p>
            </div>
            {ranking.ranked < 2 ? (
              <NotEnough loading={summaryLoading} text={hasRows ? 'Chưa đủ nhà cung cấp có đủ phiếu nhập để so sánh.' : notComputed} />
            ) : (
              <>
                <div className="mt-1 text-[12.5px] font-semibold" style={{ color: C.limeText }}>
                  Bán chạy — nên nhập tiếp
                </div>
                {ranking.fast.map(s => (
                  <div key={s.key} className="flex justify-between gap-3 border-t py-1.5" style={{ borderColor: C.line }}>
                    <span className="min-w-0 truncate font-semibold">{s.name}</span>
                    <span className="font-semibold tabular-nums" style={{ color: C.limeText }}>
                      {pct(s.sellThroughPct, 0)}
                    </span>
                  </div>
                ))}
                {ranking.slow.length > 0 && (
                  <>
                    <div className="mt-2 text-[12.5px] font-semibold" style={{ color: C.redText }}>
                      Bị ế — cân nhắc trả hàng / giảm nhập
                    </div>
                    {ranking.slow.map(s => (
                      <div key={s.key} className="flex justify-between gap-3 border-t py-1.5" style={{ borderColor: C.line }}>
                        <span className="min-w-0 truncate font-semibold">{s.name}</span>
                        <span className="font-semibold tabular-nums" style={{ color: C.redText }}>
                          {pct(s.sellThroughPct, 0)}
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </>
            )}
          </Panel>
        </div>

        {/* ---------- Phiếu nhập gần đây ---------- */}
        <Panel as="section" labelledBy="mh-pn" className="min-w-0 px-2.5 pb-2.5 pt-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-3 pb-2">
            <h2 id="mh-pn" className="m-0 text-base font-semibold">
              Phiếu nhập gần đây
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => onNavigate('goods-purchase')} className="text-[13px] font-semibold underline">
                Xem tất cả phiếu nhập
              </button>
              <button
                type="button"
                onClick={() => onNavigate('goods-purchase')}
                className="flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold text-white"
                style={{ background: C.navy }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tạo phiếu nhập
              </button>
            </div>
          </div>
          {recent.length === 0 ? (
            <p className="m-0 px-3 pb-3 text-sm" style={{ color: C.muted }}>
              Chưa có phiếu nhập.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-[13.5px]">
                <thead>
                  <tr className="text-left text-[12.5px]" style={{ color: C.muted }}>
                    <th scope="col" className="border-b px-3 py-2.5 font-semibold" style={{ borderColor: '#E3E6EE' }}>Ngày</th>
                    <th scope="col" className="border-b px-3 py-2.5 font-semibold" style={{ borderColor: '#E3E6EE' }}>Nhà cung cấp</th>
                    <th scope="col" className="border-b px-3 py-2.5 text-right font-semibold" style={{ borderColor: '#E3E6EE' }}>Số đôi</th>
                    <th scope="col" className="border-b px-3 py-2.5 text-right font-semibold" style={{ borderColor: '#E3E6EE' }}>Tiền hàng</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map(t => {
                    const qty = (t.items || []).reduce((s, i) => s + (Number(i.quantity) || 0), 0);
                    const value =
                      Number(t.totalAmount) ||
                      (t.items || []).reduce((s, i) => s + (Number(i.quantity) || 0) * (Number(i.price) || 0) - (Number(i.discount) || 0), 0);
                    return (
                      <tr key={t.id} className="border-b" style={{ borderColor: C.line }}>
                        <td className="px-3 py-2.5">{dmy(dayOf(t.date))}</td>
                        <td className="px-3 py-2.5 font-semibold">{t.supplierName || '—'}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{qty.toLocaleString('vi-VN')}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{trUnit(value)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <AiInsightBox
          endpoint="/api/ai/purchase-insight"
          cachePrefix="purchase-insight"
          headingId="mh-ai"
          title="CFO Brain phân tích mua hàng"
          description="Nên ưu tiên trả nợ ai, nên nhập tiếp ở đâu, có đang nhập nhiều hơn bán không."
          buttonLabel="Nhờ AI phân tích mua hàng"
          disabled={debts.count === 0 && !hasRows}
          contextData={aiContext}
        />
      </div>
    </div>
  );
};

export default PurchaseOverview;
