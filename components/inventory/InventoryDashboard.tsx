import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Info, Plus } from 'lucide-react';
import type { AppData, POSOrder } from '../../types';
import { addDays, dateKey } from '../../src/lib/overviewMetrics';
import { buildDailyRevenueIndex, latestRevenueDayKey } from '../../src/lib/businessMetrics';
import { addDaysKey } from '../../src/lib/periods';
import {
  INVENTORY_RULES,
  buildInventorySnapshot,
  type ReorderRow,
  type ShelfTile,
} from '../../src/lib/inventoryMetrics';
import { POS_ORDER_BOOTSTRAP_DAYS, apiService, getAuthHeaders } from '../../services/apiService';
import { PURCHASE_PREFILL_KEY, SETTINGS_TAB_REQUEST_KEY, type PurchasePrefillLine } from '../../constants/navigation';
import { C, SCREEN_BG, dmy, m, pct, round1, tr, trUnit } from '../dashboard-ui/theme';
import { AiInsightBox, BigNumber, NotEnough, Panel, Pill, Tile } from '../dashboard-ui/components';
import { CardSkeleton } from '../shared/ui/Skeleton';
import { useToast } from '../ui/Toast';

/**
 * Màn Tồn kho (BUSINESS-SCREEN-01 màn 2) — theo bản xem trước "TonkhoV2" đã duyệt 19/10/2026.
 * Mọi con số tính trong src/lib/inventoryMetrics.ts (có test) — file này chỉ vẽ.
 * Tồn kho hiện tại tính trực tiếp; lịch sử (cùng kỳ, cả năm) đọc từ bảng tổng hợp máy chủ chốt mỗi đêm.
 */

interface Props {
  data: AppData;
  isLoading?: boolean;
  onNavigate: (tabId: string) => void;
}

interface SummaryResponse {
  state?: { lastComputedAt?: string | null; lastSnapshotDay?: string | null; pendingMonths?: string[] };
  monthGroups?: { month: string; cogs: number }[];
  yearAgo?: { day: string; groups: { stock_cost: number }[] };
}

// Ô kệ: nền nhạt + chữ màu (không dùng mảng màu đặc — 32 ô đỏ đặc làm màn rất nặng). `dot` = màu đậm cho chú thích.
const STATUS_COLOR: Record<ShelfTile['status'], { bg: string; fg: string; dot: string }> = {
  full: { bg: C.limeSoft, fg: C.limeText, dot: C.lime },
  partial: { bg: '#E9ECFD', fg: C.periText, dot: '#8E9CF2' },
  broken: { bg: C.redSoft, fg: C.redText, dot: C.red },
};
const DOT = { full: C.lime, partial: '#8E9CF2', broken: C.red, out: '#E4E7EF' } as const;
const daysInMonthOf = (month: string) => {
  const [y, mo] = month.split('-').map(Number);
  return new Date(Date.UTC(y, mo, 0)).getUTCDate();
};

const InventoryDashboard: React.FC<Props> = ({ data, isLoading = false, onNavigate }) => {
  const { showToast } = useToast();
  const products = useMemo(() => data.posProducts || [], [data.posProducts]);
  const loadedOrders = useMemo(() => data.posOrders || [], [data.posOrders]);
  const revenueRecords = useMemo(() => data.revenue || [], [data.revenue]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => new Date(), [loadedOrders, products]);
  const todayKey = dateKey(now);

  /* ---- Ngày mốc: số liệu bán cũ hơn 2 ngày → tính lùi từ ngày cuối có số liệu ---- */
  const latestDay = useMemo(
    () => latestRevenueDayKey(buildDailyRevenueIndex(revenueRecords), loadedOrders),
    [revenueRecords, loadedOrders]
  );
  const stale = Boolean(latestDay && latestDay < addDaysKey(todayKey, -2));
  const anchorDay = stale ? latestDay : todayKey;

  /* ---- Đơn của cửa sổ tính (120 ngày trước mốc): có sẵn hoặc tải riêng ---- */
  const ordersFrom = addDaysKey(anchorDay, -(INVENTORY_RULES.sellThroughDays + INVENTORY_RULES.sellThroughLookbackDays - 1));
  const bootstrapStart = dateKey(addDays(now, -(POS_ORDER_BOOTSTRAP_DAYS - 1)));
  const covered = ordersFrom >= bootstrapStart;
  const fetchKey = `${ordersFrom}_${anchorDay}`;
  const [fetched, setFetched] = useState<{ key: string; orders: POSOrder[]; status: 'loading' | 'done' | 'error' } | null>(null);
  useEffect(() => {
    if (covered) return undefined;
    let alive = true;
    setFetched({ key: fetchKey, orders: [], status: 'loading' });
    apiService
      .fetchPosOrdersByDateRange(ordersFrom, anchorDay)
      .then(({ data: rows, error }) => alive && setFetched({ key: fetchKey, orders: error ? [] : rows, status: error ? 'error' : 'done' }))
      .catch(() => alive && setFetched({ key: fetchKey, orders: [], status: 'error' }));
    return () => {
      alive = false;
    };
  }, [covered, fetchKey, ordersFrom, anchorDay]);
  const orders = useMemo(
    () => (covered ? loadedOrders : fetched?.key === fetchKey ? fetched.orders : []),
    [covered, loadedOrders, fetched, fetchKey]
  );
  const ordersLoading = !covered && (fetched?.key !== fetchKey || fetched.status === 'loading');

  /* ---- Số đã tính sẵn ở máy chủ (lịch sử) ---- */
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch('/api/inventory/summary?months=13', { headers: await getAuthHeaders() });
        if (res.ok && alive) setSummary((await res.json()) as SummaryResponse);
      } catch {
        /* chưa có bảng tổng hợp → các ô lịch sử hiện "chưa đủ dữ liệu" */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const snap = useMemo(
    () =>
      buildInventorySnapshot({
        products,
        orders,
        inventoryTransactions: data.inventoryTransactions,
        assignments: data.shelfAssignments,
        anchorDay,
      }),
    [products, orders, data.inventoryTransactions, data.shelfAssignments, anchorDay]
  );

  /* ---- Cùng kỳ năm trước của "Bán hết trong" (cần số chốt 1 năm trước) ---- */
  const lastYear = useMemo(() => {
    const groups = summary?.yearAgo?.groups ?? [];
    if (!summary?.yearAgo || groups.length === 0) return null;
    const stock = groups.reduce((s, g) => s + (Number(g.stock_cost) || 0), 0);
    const month = summary.yearAgo.day.slice(0, 7);
    const cogs = (summary.monthGroups ?? []).filter(r => r.month === month).reduce((s, r) => s + (Number(r.cogs) || 0), 0);
    if (!(cogs > 0)) return null;
    return { days: stock / (cogs / daysInMonthOf(month)), year: Number(month.slice(0, 4)) };
  }, [summary]);

  /* ---- Chọn kệ & chọn mã cần nhập ---- */
  const [shelfKey, setShelfKey] = useState<string | null>(null);
  const selectedShelf =
    snap.shelves.find(s => s.key === shelfKey) ??
    [...snap.shelves].filter(s => s.shelf !== 0 || snap.shelfMode === 'group').sort((a, b) => b.broken - a.broken)[0] ??
    snap.shelves[0];
  const [showAllModels, setShowAllModels] = useState(false);
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());
  const chosen = snap.reorder.filter(r => !unchecked.has(r.key));
  const chosenPairs = chosen.reduce((s, r) => s + r.suggest, 0);
  const chosenCost = chosen.reduce((s, r) => s + r.suggest * r.unitCost, 0);
  const [showAllGroups, setShowAllGroups] = useState(false);

  const createPurchase = (rows: ReorderRow[]) => {
    if (rows.length === 0) return;
    const lines: PurchasePrefillLine[] = rows.map(r => ({ productId: r.key, quantity: r.suggest }));
    try {
      sessionStorage.setItem(PURCHASE_PREFILL_KEY, JSON.stringify(lines));
    } catch {
      showToast('Trình duyệt chặn lưu tạm — mở trang Nhập hàng để nhập tay', 'error');
    }
    onNavigate('goods-purchase');
  };
  const openShelfSettings = () => {
    try {
      sessionStorage.setItem(SETTINGS_TAB_REQUEST_KEY, 'shelves');
    } catch {
      /* mở Cài đặt ở mục mặc định */
    }
    onNavigate('settings');
  };
  const recompute = async () => {
    const months = [addDaysKey(todayKey, -365).slice(0, 7), todayKey.slice(0, 7)];
    try {
      const res = await fetch('/api/inventory/recompute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({ from: months[0], to: months[1] }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      showToast(res.ok ? 'Đã xếp lịch tính lại 13 tháng — máy chủ tính dần trong vài giờ' : json.error || 'Không tính lại được', res.ok ? 'success' : 'error');
    } catch {
      showToast('Không kết nối được máy chủ', 'error');
    }
  };

  if (isLoading) {
    return (
      <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    );
  }

  // Kệ: hiện đủ số kệ của cửa hàng (kệ chưa có nhóm nào = ô "trống"), ô "Chưa gán" ở cuối.
  const mapTiles: ShelfTile[] =
    snap.shelfMode === 'group'
      ? snap.shelves.slice(0, 32)
      : (() => {
          const byShelf = new Map(snap.shelves.map(s => [s.shelf, s]));
          const maxShelf = Math.max(snap.shelfCount, ...snap.shelves.map(s => s.shelf));
          const tiles: ShelfTile[] = [];
          for (let n = 1; n <= maxShelf; n++) {
            tiles.push(
              byShelf.get(n) ?? {
                key: `shelf:${n}`, shelf: n, label: `Kệ ${n < 10 ? `0${n}` : n}`, short: n < 10 ? `0${n}` : String(n),
                displayed: 0, full: 0, partial: 0, broken: 0, status: 'full', mainGroup: '', sold14: 0, models: [],
              }
            );
          }
          const unassigned = byShelf.get(0);
          if (unassigned) tiles.push(unassigned);
          return tiles;
        })();
  const groupsShown = showAllGroups ? snap.groups : snap.groups.slice(0, 8);
  const maxGroupStock = Math.max(1, ...snap.groups.map(g => g.stockCost));
  const modelsShown = selectedShelf ? (showAllModels ? selectedShelf.models : selectedShelf.models.slice(0, 10)) : [];
  const lot = snap.sellThrough;

  return (
    <div className="min-h-full px-4 py-5 md:px-6 lg:px-8" style={{ background: SCREEN_BG, color: C.navy }}>
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
        {/* ---------- Tiêu đề ---------- */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="m-0 text-[30px] font-light leading-tight tracking-tight md:text-[38px]">Tồn kho</h1>
            <p className="m-0 mt-1 text-sm" style={{ color: C.muted }}>
              <strong className="font-semibold" style={{ color: C.navy }}>
                {snap.displayedModels.toLocaleString('vi-VN')} mã đang bày
                {snap.shelfMode === 'shelf' && snap.shelfCount > 0 ? ` trên ${snap.shelfCount} kệ` : ''}
              </strong>{' '}
              · tồn kho hiện tại (không theo kỳ đang chọn) · bán hàng tính đến {dmy(anchorDay)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => createPurchase(chosen)}
            disabled={chosen.length === 0}
            className="flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold text-white disabled:opacity-40"
            style={{ background: C.navy }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tạo phiếu nhập · {chosen.length} mã đề xuất
          </button>
        </div>

        {stale && (
          <div
            className="flex flex-wrap items-center gap-3 rounded-[20px] px-4 py-3 text-sm"
            style={{ background: C.amberSoft, color: C.amberText }}
            role="status"
          >
            <Info className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            <span className="min-w-[200px] flex-1">
              Số liệu bán hàng mới nhất đến ngày <strong>{dmy(latestDay)}</strong> — "bán 14 / 30 ngày" và "hàng chậm" đang tính lùi từ
              ngày này.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('store-revenue')}
              className="rounded-full bg-white px-3.5 py-1.5 text-sm font-semibold"
              style={{ color: C.amberText }}
            >
              Mở Doanh thu cửa hàng
            </button>
          </div>
        )}

        {/* ---------- 5 ô số liệu ---------- */}
        {/* Điện thoại: 2 cột (ô "Size trên kệ" rộng hết hàng, xuống cuối); máy tính: 5 ô một hàng. */}
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
          <Tile twoLineTitleOnMobile title="Tiền nằm trong hàng">
            <BigNumber value={tr(snap.stockCost)} unit="triệu" />
            <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
              Theo giá vốn · theo giá bán ≈ {trUnit(snap.stockSale)}
            </div>
            {snap.missingCostModels > 0 && (
              <div className="text-[12.5px]" style={{ color: C.amberText }}>
                {snap.missingCostModels} mã chưa có giá vốn
              </div>
            )}
          </Tile>
          <Tile twoLineTitleOnMobile title="Bán hết trong">
            {snap.daysToSell !== null ? (
              <>
                <BigNumber value={`~${Math.round(snap.daysToSell)}`} unit="ngày" />
                <div className="mt-auto text-[12.5px]" style={{ color: lastYear ? (snap.daysToSell <= lastYear.days ? C.limeText : C.redText) : C.muted }}>
                  {lastYear
                    ? `Cùng kỳ ${lastYear.year}: ~${Math.round(lastYear.days)} ngày · ${snap.daysToSell <= lastYear.days ? 'nhanh hơn' : 'chậm hơn'}`
                    : 'Cùng kỳ năm trước: chưa đủ dữ liệu'}
                </div>
              </>
            ) : (
              <NotEnough loading={ordersLoading} text="Chưa có số bán 30 ngày để tính." />
            )}
          </Tile>
          <Tile twoLineTitleOnMobile title={`Lô nhập bán hết ${INVENTORY_RULES.sellThroughDays} ngày`}>
            {lot ? (
              <>
                <BigNumber value={pct(lot.pct, 0)} unit="số đôi" />
                <div className="mt-auto text-[12.5px]" style={{ color: C.muted }}>
                  Nhập {INVENTORY_RULES.lotSize} đôi → 30 ngày bán ~
                  {((lot.pct / 100) * INVENTORY_RULES.lotSize).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} đôi · từ {lot.receipts} phiếu
                  nhập
                </div>
              </>
            ) : (
              <NotEnough
                loading={ordersLoading}
                text={`Chưa đủ phiếu nhập (cần ít nhất ${INVENTORY_RULES.sellThroughMinReceipts} phiếu đã đủ 30 ngày). Nhập file "Chi tiết nhập hàng" từ KiotViet để có số.`}
              />
            )}
          </Tile>
          <Tile twoLineTitleOnMobile title="Size trên kệ" className="order-last col-span-2 xl:order-none xl:col-span-1">
            <BigNumber value={pct(snap.size.fullPct, 0)} unit="đủ size" />
            <div className="mt-auto pt-1">
              <div className="flex h-2 gap-0.5 overflow-hidden rounded">
                <div style={{ flex: snap.size.full || 0.0001, background: C.lime }} />
                <div style={{ flex: snap.size.partial || 0.0001, background: '#8E9CF2' }} />
                <div style={{ flex: snap.size.broken || 0.0001, background: C.red }} />
              </div>
              <div className="mt-1.5 text-xs" style={{ color: C.muted }}>
                {snap.size.full.toLocaleString('vi-VN')} đủ · {snap.size.partial.toLocaleString('vi-VN')} thiếu vài size ·{' '}
                {snap.size.broken.toLocaleString('vi-VN')} gãy
              </div>
            </div>
          </Tile>
          <Tile twoLineTitleOnMobile title={`Hàng chậm ${INVENTORY_RULES.slowDays} ngày`}>
            <BigNumber value={snap.slow.count.toLocaleString('vi-VN')} unit="mã" />
            <div className="mt-auto text-[12.5px] font-medium" style={{ color: snap.slow.count > 0 ? C.redText : C.muted }}>
              Giữ {trUnit(snap.slow.capital)} tiền vốn{snap.slow.sharePct !== null ? ` · ${pct(snap.slow.sharePct, 0)} tiền tồn` : ''}
            </div>
          </Tile>
        </div>

        {/* ---------- Sơ đồ kệ + chi tiết kệ ---------- */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Panel as="section" labelledBy="tk-ke" className="flex min-w-0 flex-col gap-3.5 px-5 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 id="tk-ke" className="m-0 text-base font-semibold">
                  Sơ đồ kệ
                </h2>
                <p className="m-0 mt-0.5 text-[12.5px]" style={{ color: C.muted }}>
                  {snap.shelfMode === 'shelf' ? 'Theo cách gán nhóm hàng vào kệ trong Cài đặt' : 'Chưa gán kệ — tạm chia theo nhóm hàng'}
                </p>
              </div>
              <div className="flex flex-wrap gap-3 text-[12.5px]" style={{ color: C.text2 }}>
                {(
                  [
                    ['full', 'Đủ size'],
                    ['partial', 'Thiếu vài size'],
                    ['broken', 'Gãy size nhiều'],
                  ] as const
                ).map(([k, label]) => (
                  <span key={k} className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: STATUS_COLOR[k].dot }} />
                    {label}
                  </span>
                ))}
              </div>
            </div>
            {snap.shelves.length === 0 ? (
              <NotEnough text="Chưa có hàng nào đang bày." />
            ) : (
              <div
                className="grid gap-2"
                style={{ gridTemplateColumns: `repeat(${snap.shelfMode === 'shelf' ? 8 : 4}, minmax(0, 1fr))` }}
              >
                {mapTiles.map(s => {
                  const unassigned = snap.shelfMode === 'shelf' && s.shelf === 0;
                  const empty = s.displayed === 0;
                  const color = empty ? { bg: '#F3F5F9', fg: '#8A8FA3' } : unassigned ? { bg: '#EEF0F5', fg: C.text2 } : STATUS_COLOR[s.status];
                  const active = selectedShelf?.key === s.key;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      disabled={empty}
                      onClick={() => {
                        setShelfKey(s.key);
                        setShowAllModels(false);
                      }}
                      aria-pressed={active}
                      aria-label={`${s.label}: ${s.broken} trên ${s.displayed} mã gãy size`}
                      className="flex min-h-[58px] flex-col items-center justify-center gap-0.5 rounded-[10px] px-1 text-center"
                      style={{
                        background: color.bg,
                        color: color.fg,
                        border: active ? `3px solid ${C.navy}` : unassigned ? '3px dashed #B9BFCF' : '3px solid transparent',
                      }}
                    >
                      <span
                        className={`font-semibold tabular-nums ${snap.shelfMode === 'shelf' && !unassigned ? 'text-[15px]' : 'line-clamp-2 text-[11.5px] leading-tight'}`}
                      >
                        {snap.shelfMode === 'shelf' ? (unassigned ? 'Chưa gán' : s.short) : s.label}
                      </span>
                      <span className="text-[11px] opacity-90">{empty ? 'trống' : `${s.broken}/${s.displayed}`}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {(snap.shelfMode === 'group' || snap.unassignedGroups.length > 0) && (
              <div className="mt-auto flex flex-wrap items-center gap-2.5 rounded-2xl px-3 py-2.5 text-[13px]" style={{ background: '#F3F5F9', color: C.text2 }}>
                <span className="min-w-[200px] flex-1">
                  {snap.shelfMode === 'group' ? (
                    <>
                      <strong style={{ color: C.navy }}>Chưa gán nhóm hàng nào vào kệ.</strong> Gán trong Cài đặt › Kệ hàng để sơ đồ đúng kệ
                      thật{snap.shelves.length > 32 ? ` (đang hiện 32/${snap.shelves.length} nhóm lớn nhất)` : ''}.
                    </>
                  ) : (
                    <>
                      <strong style={{ color: C.navy }}>{snap.unassignedGroups.length} nhóm hàng chưa gán kệ</strong> (
                      {snap.unassignedGroups.slice(0, 3).join(', ')}
                      {snap.unassignedGroups.length > 3 ? '…' : ''}) — đang gom vào ô "Chưa gán".
                    </>
                  )}
                </span>
                <button type="button" onClick={openShelfSettings} className="min-h-[40px] font-semibold underline underline-offset-2" style={{ color: C.navy }}>
                  Gán vào kệ
                </button>
              </div>
            )}
            <p className="m-0 text-[12.5px]" style={{ color: C.muted }}>
              Số nhỏ = mã gãy size / tổng mã. Bấm một ô để xem từng mã bên cạnh.
            </p>
          </Panel>

          <Panel as="section" labelledBy="tk-chitiet" className="flex min-w-0 flex-col gap-3 px-5 py-5">
            {selectedShelf ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 id="tk-chitiet" className="m-0 text-base font-semibold">
                      {selectedShelf.label}
                      {snap.shelfMode === 'shelf' && selectedShelf.mainGroup ? ` · ${selectedShelf.mainGroup}` : ''}
                    </h2>
                    <p className="m-0 mt-0.5 text-[13px]" style={{ color: C.muted }}>
                      {selectedShelf.displayed} mã · {selectedShelf.broken} gãy size · bán {selectedShelf.sold14} đôi/14 ngày
                    </p>
                  </div>
                  <Pill tone={selectedShelf.status === 'broken' ? 'bad' : selectedShelf.status === 'partial' ? 'info' : 'good'}>
                    {selectedShelf.status === 'broken' ? 'Gãy size nhiều' : selectedShelf.status === 'partial' ? 'Thiếu vài size' : 'Đủ size'}
                  </Pill>
                </div>
                <div className="flex justify-between px-0.5 text-xs" style={{ color: C.muted }}>
                  <span>Mã</span>
                  <span>Còn / {INVENTORY_RULES.lotSize} đôi · bán 14 ngày</span>
                </div>
                <div className="flex flex-col">
                  {modelsShown.map(row => (
                    <div key={row.key} className="flex items-center gap-2.5 py-2" style={{ borderTop: `1px solid ${C.line}` }}>
                      <span className="w-[120px] shrink-0 truncate text-[12.5px] font-semibold tabular-nums" title={row.name}>
                        {row.sku}
                      </span>
                      <span className="flex flex-1 gap-1" aria-label={`Còn ${row.stock} trên ${INVENTORY_RULES.lotSize} đôi`}>
                        {Array.from({ length: INVENTORY_RULES.lotSize }, (_, i) => (
                          <span
                            key={i}
                            className="h-3 w-3 rounded-full"
                            style={{ background: i < Math.min(row.stock, INVENTORY_RULES.lotSize) ? DOT[row.status] : DOT.out }}
                          />
                        ))}
                        {row.stock > INVENTORY_RULES.lotSize && (
                          <span className="text-[11px] tabular-nums" style={{ color: C.muted }}>
                            {row.stock}
                          </span>
                        )}
                      </span>
                      <span className="w-[56px] text-right text-[12.5px] tabular-nums" style={{ color: C.text2 }}>
                        {row.sold14} đôi
                      </span>
                    </div>
                  ))}
                </div>
                {selectedShelf.models.length > 10 && (
                  <button
                    type="button"
                    onClick={() => setShowAllModels(v => !v)}
                    className="mt-auto flex min-h-[40px] items-center gap-1 self-start text-[13.5px] font-medium"
                    style={{ color: C.text2 }}
                  >
                    {showAllModels ? 'Thu gọn' : `và ${selectedShelf.models.length - 10} mã khác`}
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </>
            ) : (
              <NotEnough text="Chọn một kệ trên sơ đồ để xem từng mã." />
            )}
          </Panel>
        </div>

        {/* ---------- Cần nhập lại + Hàng chậm ---------- */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Panel as="section" labelledBy="tk-nhap" className="flex min-w-0 flex-col px-2.5 pb-2.5 pt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-3 pb-2">
              <h2 id="tk-nhap" className="m-0 text-base font-semibold">
                Cần nhập lại
              </h2>
              <span className="text-[12.5px]" style={{ color: C.muted }}>
                Mã gãy size và bán ≥ {INVENTORY_RULES.reorderMinSold} đôi trong {INVENTORY_RULES.reorderDays} ngày
              </span>
            </div>
            {snap.reorder.length === 0 ? (
              <div className="px-3 pb-3">
                <NotEnough loading={ordersLoading} text="Không có mã gãy size nào đang bán chạy." />
              </div>
            ) : (
              <div className="max-h-[420px] overflow-auto">
                <table className="w-full min-w-[480px] border-collapse text-left text-[13.5px]">
                  <thead className="sticky top-0 bg-white text-xs" style={{ color: C.muted }}>
                    <tr>
                      <th className="w-8 px-3 py-2">
                        <span className="sr-only">Chọn</span>
                      </th>
                      <th className="px-3 py-2 font-semibold">Mã</th>
                      {snap.shelfMode === 'shelf' && <th className="px-3 py-2 font-semibold">Kệ</th>}
                      <th className="px-3 py-2 text-right font-semibold">Còn</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-semibold">Bán 14 ngày</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-semibold">Hết sau</th>
                      <th className="whitespace-nowrap px-3 py-2 text-right font-semibold">Đề xuất nhập</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snap.reorder.map(r => (
                      <tr key={r.key} style={{ borderTop: `1px solid ${C.line}` }}>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={!unchecked.has(r.key)}
                            onChange={() =>
                              setUnchecked(prev => {
                                const next = new Set(prev);
                                if (next.has(r.key)) next.delete(r.key);
                                else next.add(r.key);
                                return next;
                              })
                            }
                            aria-label={`Chọn ${r.sku}`}
                            className="h-[18px] w-[18px]"
                            style={{ accentColor: C.navy }}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <span className="font-semibold tabular-nums">{r.sku}</span>
                          <div className="max-w-[260px] truncate text-[12.5px]" style={{ color: C.muted }} title={r.name}>
                            {snap.shelfMode === 'group' ? `${r.group} · ` : ''}
                            {r.name}
                          </div>
                        </td>
                        {snap.shelfMode === 'shelf' && <td className="whitespace-nowrap px-3 py-2">{r.shelfLabel}</td>}
                        <td className="px-3 py-2 text-right font-semibold tabular-nums" style={{ color: C.redText }}>
                          {r.left}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.sold14}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">~{r.daysLeft} ngày</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">{r.suggest} đôi</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2.5 px-3 pb-1.5 pt-3">
              <span className="text-[13px]" style={{ color: C.muted }}>
                Đã chọn {chosen.length} mã · {chosenPairs} đôi · ước tính{' '}
                <strong className="font-semibold" style={{ color: C.navy }}>
                  {trUnit(chosenCost)}
                </strong>{' '}
                tiền vốn
              </span>
              <button
                type="button"
                onClick={() => createPurchase(chosen)}
                disabled={chosen.length === 0}
                className="h-11 rounded-full px-5 text-sm font-semibold text-white disabled:opacity-40"
                style={{ background: C.navy }}
              >
                Tạo phiếu nhập (điền sẵn {chosen.length} mã)
              </button>
            </div>
          </Panel>

          <Panel as="section" labelledBy="tk-cham" className="flex min-w-0 flex-col gap-2.5 px-5 py-5">
            <div>
              <h2 id="tk-cham" className="m-0 text-base font-semibold">
                Hàng chậm giữ nhiều vốn nhất
              </h2>
              <p className="m-0 mt-0.5 text-[13px]" style={{ color: C.muted }}>
                Còn hàng, {INVENTORY_RULES.slowDays} ngày chưa bán đôi nào (hàng mới về không tính)
              </p>
            </div>
            {snap.slow.top.length === 0 ? (
              <NotEnough loading={ordersLoading} text="Không có mã nào chậm quá 45 ngày." />
            ) : (
              snap.slow.top.map(s => (
                <div key={s.key} className="flex items-center gap-2.5 py-2" style={{ borderTop: `1px solid ${C.line}` }}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold tabular-nums">{s.sku}</span>
                    <span className="block truncate text-[12.5px]" style={{ color: C.muted }}>
                      {s.group} · {s.stock} đôi · {s.idleDays !== null ? `${s.idleDays} ngày chưa bán` : 'hơn 4 tháng chưa bán'}
                    </span>
                  </span>
                  <span className="text-[13.5px] font-semibold tabular-nums">{trUnit(s.capital)}</span>
                </div>
              ))
            )}
            {snap.slow.top.length > 0 && (
              <div className="mt-auto rounded-2xl px-3 py-3 text-[13px] leading-relaxed" style={{ background: '#F3F5F9', color: C.text2 }}>
                Gợi ý: giảm giá 20–30% hoặc đổi trả nhà cung cấp cho {snap.slow.top.length} mã này để giải phóng khoảng{' '}
                <strong className="font-semibold" style={{ color: C.navy }}>
                  {trUnit(snap.slow.top.reduce((sum, r) => sum + r.capital, 0))}
                </strong>{' '}
                tiền vốn.
              </div>
            )}
          </Panel>
        </div>

        {/* ---------- Hiệu quả theo nhóm hàng ---------- */}
        <Panel as="section" labelledBy="tk-nhom" className="px-2.5 pb-2.5 pt-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-3 pb-2">
            <h2 id="tk-nhom" className="m-0 text-base font-semibold">
              Hiệu quả theo nhóm hàng
            </h2>
            <span className="text-[12.5px]" style={{ color: C.muted }}>
              Nhóm nào đáng nhập thêm, nhóm nào đang giam vốn
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-[13.5px]">
              <thead className="text-xs" style={{ color: C.muted }}>
                <tr>
                  <th className="px-3 py-2 font-semibold">Nhóm hàng</th>
                  <th className="px-3 py-2 text-right font-semibold">Số mã</th>
                  <th className="px-3 py-2 font-semibold">Tiền tồn (giá vốn)</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right font-semibold">Bán 30 ngày</th>
                  <th className="whitespace-nowrap px-3 py-2 font-semibold">Lô nhập bán hết 30 ngày</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right font-semibold">1 đồng vốn sinh lãi / năm</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right font-semibold">Bán hết trong</th>
                </tr>
              </thead>
              <tbody>
                {groupsShown.map(g => (
                  <tr key={g.path} style={{ borderTop: `1px solid ${C.line}` }}>
                    <td className="px-3 py-2.5 font-semibold">{g.name}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{g.models}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-[110px] overflow-hidden rounded" style={{ background: C.track }}>
                          <div className="h-full" style={{ width: `${(g.stockCost / maxGroupStock) * 100}%`, background: C.peri }} />
                        </div>
                        <span className="tabular-nums">{trUnit(g.stockCost)}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{g.sold30.toLocaleString('vi-VN')} đôi</td>
                    <td className="px-3 py-2.5">
                      {g.sellThroughPct !== null ? (
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-[90px] overflow-hidden rounded" style={{ background: C.track }}>
                            <div
                              className="h-full"
                              style={{ width: `${Math.min(100, g.sellThroughPct)}%`, background: g.sellThroughPct < 45 ? C.red : C.lime }}
                            />
                          </div>
                          <span className="tabular-nums">{pct(g.sellThroughPct, 0)}</span>
                        </div>
                      ) : (
                        <span style={{ color: C.muted }}>—</span>
                      )}
                    </td>
                    <td
                      className="px-3 py-2.5 text-right font-semibold tabular-nums"
                      style={{ color: g.gmroi === null ? C.muted : g.gmroi < 1.2 ? C.redText : g.gmroi >= 2.5 ? C.limeText : C.navy }}
                    >
                      {g.gmroi === null ? '—' : `${g.gmroi.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} đ`}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">{g.daysToSell === null ? '—' : `${Math.round(g.daysToSell)} ngày`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2.5 text-xs" style={{ color: C.muted }}>
            <span>"1 đồng vốn sinh lãi/năm" = lãi gộp 30 ngày × 12 ÷ tiền tồn (ước tính theo 30 ngày)</span>
            {snap.groups.length > 8 && (
              <button
                type="button"
                onClick={() => setShowAllGroups(v => !v)}
                className="min-h-[36px] text-[13px] font-semibold underline underline-offset-2"
                style={{ color: C.navy }}
              >
                {showAllGroups ? 'Thu gọn' : `Xem tất cả ${snap.groups.length} nhóm`}
              </button>
            )}
          </div>
        </Panel>

        {/* ---------- AI ---------- */}
        <AiInsightBox
          endpoint="/api/ai/inventory-insight"
          cachePrefix="inventory-insight"
          headingId="tk-ai"
          title="CFO Brain phân tích tồn kho"
          description="AI đọc đúng các con số trên màn này rồi nhận xét nhóm nào nên nhập thêm, nhóm nào đang giam vốn. Mỗi lần bấm gọi AI một lần; kết quả lưu 4 giờ trên máy này."
          buttonLabel="Nhờ AI phân tích tồn kho"
          disabled={snap.displayedModels === 0}
          contextData={{
            banHangTinhDenNgay: anchorDay,
            soLieuBanHangCu: stale,
            soMaDangBay: snap.displayedModels,
            tienTrongHangTrieu: m(snap.stockCost),
            tienTheoGiaBanTrieu: m(snap.stockSale),
            maChuaCoGiaVon: snap.missingCostModels,
            banHetTrongNgay: snap.daysToSell !== null ? Math.round(snap.daysToSell) : null,
            cungKyBanHetTrongNgay: lastYear ? Math.round(lastYear.days) : null,
            loNhapBanHet30NgayPct: lot ? round1(lot.pct) : null,
            soPhieuNhapDaXet: lot?.receipts ?? 0,
            size: { du: snap.size.full, thieuVaiSize: snap.size.partial, gay: snap.size.broken, duSizePct: round1(snap.size.fullPct) },
            hangCham45Ngay: { soMa: snap.slow.count, giuVonTrieu: m(snap.slow.capital), tyLeTienTonPct: round1(snap.slow.sharePct) },
            canNhapLai: snap.reorder.slice(0, 10).map(r => ({ ma: r.sku, nhom: r.group, con: r.left, ban14Ngay: r.sold14, deXuatNhap: r.suggest })),
            nhomHang: snap.groups.slice(0, 12).map(g => ({
              nhom: g.name,
              soMa: g.models,
              tienTonTrieu: m(g.stockCost),
              ban30NgayDoi: g.sold30,
              lai1DongVonNam: g.gmroi !== null ? round1(g.gmroi) : null,
              banHetTrongNgay: g.daysToSell !== null ? Math.round(g.daysToSell) : null,
              loNhapBanHetPct: g.sellThroughPct !== null ? round1(g.sellThroughPct) : null,
            })),
            keGaySizeNhieu: snap.shelves
              .filter(s => s.status === 'broken' && (snap.shelfMode === 'group' || s.shelf > 0))
              .slice(0, 5)
              .map(s => ({ ke: s.label, nhomChinh: s.mainGroup, gay: s.broken, tong: s.displayed })),
            nhomChuaGanKe: snap.unassignedGroups.length,
          }}
        />

        <div className="flex flex-wrap items-center justify-center gap-2 pb-2 text-xs" style={{ color: C.muted }}>
          <span>
            Số liệu lịch sử máy chủ tính lúc{' '}
            {summary?.state?.lastComputedAt ? new Date(summary.state.lastComputedAt).toLocaleString('vi-VN') : '— (chưa chạy)'}
            {summary?.state?.pendingMonths?.length ? ` · còn ${summary.state.pendingMonths.length} tháng đang chờ tính` : ''}
          </span>
          <button type="button" onClick={recompute} className="min-h-[32px] font-semibold underline underline-offset-2" style={{ color: C.navy }}>
            Tính lại 13 tháng
          </button>
        </div>
      </div>
    </div>
  );
};

export default InventoryDashboard;
