import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { POSProduct } from '../../types';
import { STORE_SHELVES, shelfIdOfNumber } from '../../constants/shelfLayout';
import { leafOfPath, type ShelfAssignments } from '../../src/lib/inventoryMetrics';
import { buildShelfInventoryByAssignments, type SideKey, type SideLevel } from '../../src/lib/shelfMap';
import { LEVEL_HEX } from './shelfMapColors';
import ShelfMap2D from './ShelfMap2D';
import ShelfMapPanel from './ShelfMapPanel';

const ShelfMap3DView = React.lazy(() => import('./ShelfMap3DView'));

type MapMode = '2d' | '3d';
const MODE_KEY = 'cfo_shelf_map_mode';
const readMode = (): MapMode => {
  try {
    return localStorage.getItem(MODE_KEY) === '3d' ? '3d' : '2d';
  } catch {
    return '2d';
  }
};

interface Props {
  products: POSProduct[];
  assignments: ShelfAssignments | null | undefined;
  onOpenStock: () => void;
}

const noHover = () => {};

const LEGEND: [SideLevel, string][] = [
  ['ok', 'Phần lớn mã đủ size'],
  ['warn', 'Nhiều mã thiếu size'],
  ['bad', 'Phần lớn gãy size'],
  ['empty', 'Chưa gán / trống'],
];

/**
 * Khung "Sơ đồ kệ" ở Tổng quan: sơ đồ cửa hàng 2D/3D đứng yên bên trái, ghi chú nhóm hàng từng kệ bên phải.
 * Màu = tỷ lệ mã đủ size của kệ (Cài đặt › Kệ hàng quyết định nhóm nào nằm ở kệ nào). Bấm kệ → popup danh sách hàng.
 */
export default function ShelfMapOverviewCard({ products, assignments, onOpenStock }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<MapMode>(readMode);
  const [no3d, setNo3d] = useState(false);
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const [selected, setSelected] = useState<{ id: string; side: SideKey } | null>(null);

  const inventory = useMemo(() => buildShelfInventoryByAssignments(products, STORE_SHELVES, assignments), [products, assignments]);

  // Ghi chú: mỗi kệ đã gán nhóm → tên các nhóm + tình trạng
  const notes = useMemo(() => {
    const groupsByShelf = new Map<number, string[]>();
    for (const [path, a] of Object.entries(assignments?.groups || {})) {
      if (!a || !Number.isFinite(a.shelf) || a.shelf <= 0) continue;
      const list = groupsByShelf.get(a.shelf) ?? [];
      list.push(leafOfPath(path));
      groupsByShelf.set(a.shelf, list);
    }
    return Array.from(groupsByShelf.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([n, groups]) => {
        const id = shelfIdOfNumber(n);
        const inv = inventory.shelves[id];
        const sides = Object.values(inv?.sides || {});
        const ma = sides.reduce((a, s) => a + (s?.summary.ma || 0), 0);
        const ok = sides.reduce((a, s) => a + (s?.summary.ok || 0), 0);
        const level: SideLevel = !ma ? 'empty' : ok / ma >= 0.6 ? 'ok' : ok / ma >= 0.35 ? 'warn' : 'bad';
        return { n, id, title: inv ? inv.shelf.name : `Kệ ${n}`, exists: !!inv, groups, ma, pct: ma ? Math.round((ok / ma) * 100) : 0, level };
      });
  }, [assignments, inventory]);

  const onHover = useCallback((text: string | null, cx: number, cy: number) => {
    const el = stageRef.current;
    if (!text || !el) return setTip(null);
    const r = el.getBoundingClientRect();
    setTip({ text, x: cx - r.left, y: cy - r.top });
  }, []);

  const pick = useCallback(
    (id: string, side?: SideKey) => {
      const inv = inventory.shelves[id];
      if (!inv) return;
      const sides = Object.keys(inv.sides) as SideKey[];
      const first = sides.find(k => inv.sides[k]?.models.length);
      setTip(null);
      // Bấm trúng mặt trống (hàng gán cho cả kệ nằm ở "cả kệ") → mở mặt đang có hàng
      const wanted = side && inv.sides[side]?.models.length ? side : undefined;
      setSelected({ id, side: wanted || first || sides[0] || 'X' });
    },
    [inventory]
  );

  const change = (m: MapMode) => {
    if (m === mode) return;
    setTip(null);
    setMode(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* bỏ qua */
    }
  };

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSelected(null);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selected]);

  const viewProps = { inventory, shelves: STORE_SHELVES, selected: null, overviewKey: 0, onPick: pick, onHover, fixed: true };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <div ref={stageRef} className="relative h-[360px] overflow-hidden rounded-[14px] sm:h-[500px]" style={{ background: mode === '3d' ? '#e6eaee' : '#eef0f3' }}>
          {mode === '2d' ? (
            <div className="absolute inset-0">
              <ShelfMap2D {...viewProps} />
            </div>
          ) : (
            <Suspense fallback={<div className="absolute inset-0 grid place-items-center text-sm text-slate-500">Đang tải sơ đồ 3D…</div>}>
              <ShelfMap3DView
                {...viewProps}
                onUnsupported={() => {
                  setNo3d(true);
                  setMode('2d');
                }}
              />
            </Suspense>
          )}
          <div className="absolute right-2.5 top-2.5 flex rounded-full bg-white p-0.5 shadow-sm" role="group" aria-label="Chọn kiểu sơ đồ">
            {(['2d', '3d'] as const).map(m => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                disabled={m === '3d' && no3d}
                onClick={() => change(m)}
                className={`rounded-full px-3 py-1 text-xs font-bold disabled:opacity-40 ${mode === m ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
              >
                {m.toUpperCase()}
              </button>
            ))}
          </div>
          {tip && (
            <div
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-[140%] whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-xs font-semibold text-white"
              style={{ left: tip.x, top: tip.y }}
            >
              {tip.text}
            </div>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-slate-600">
          {LEGEND.map(([k, l]) => (
            <span key={k} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: LEVEL_HEX[k] }} aria-hidden="true" />
              {l}
            </span>
          ))}
        </div>
      </div>

      <div className="flex min-h-0 min-w-0 flex-col">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h3 className="m-0 text-[14px] font-semibold">Nhóm hàng từng kệ</h3>
          <button type="button" onClick={onOpenStock} className="text-[12.5px] font-semibold underline underline-offset-2">
            Mở Tồn kho
          </button>
        </div>
        {notes.length === 0 ? (
          <p className="m-0 rounded-[12px] bg-slate-50 p-3 text-[13px] text-slate-600">
            Chưa gán nhóm hàng nào vào kệ. Vào Cài đặt › Kệ hàng để gán — sơ đồ sẽ tự tô màu.
          </p>
        ) : (
          <ul className="m-0 max-h-[360px] list-none space-y-1.5 overflow-y-auto p-0 pr-1 sm:max-h-[470px]">
            {notes.map(r => (
              <li key={r.n}>
                <button
                  type="button"
                  disabled={!r.exists}
                  onClick={() => pick(r.id)}
                  className="flex w-full items-start gap-2.5 rounded-[12px] bg-slate-50 px-3 py-2 text-left hover:bg-slate-100 disabled:cursor-default disabled:hover:bg-slate-50"
                >
                  <span className="mt-1 h-3 w-3 shrink-0 rounded-[4px]" style={{ background: LEVEL_HEX[r.level] }} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-[13.5px] font-semibold">{r.title}</span>
                      <span className="shrink-0 text-[12px] text-slate-500">{r.ma ? `${r.pct}% đủ size · ${r.ma} mã` : r.exists ? 'trống' : 'chưa có trên sơ đồ'}</span>
                    </span>
                    <span className="mt-0.5 block text-[12.5px] leading-snug text-slate-600">{r.groups.join(' · ')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {selected &&
        createPortal(
          <div
            className="app-root fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-6"
            style={{ fontFamily: 'var(--app-font-sans)' }}
            onMouseDown={e => e.target === e.currentTarget && setSelected(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Thông tin kệ"
              className="relative flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-[22px] bg-white shadow-2xl sm:h-[84vh] sm:rounded-[22px] md:flex-row"
            >
              <button type="button" onClick={() => setSelected(null)} aria-label="Đóng" className="absolute right-3 top-3 z-20 rounded-full bg-white/90 p-1.5 text-slate-600 shadow hover:bg-white">
                <X size={16} />
              </button>
              <div className="relative h-[34%] shrink-0 md:h-auto md:flex-1" style={{ background: mode === '3d' ? '#e6eaee' : '#eef0f3' }}>
                {mode === '2d' ? (
                  <div className="absolute inset-0">
                    <ShelfMap2D inventory={inventory} shelves={STORE_SHELVES} selected={selected} overviewKey={0} onPick={pick} onHover={noHover} fixed />
                  </div>
                ) : (
                  <Suspense fallback={<div className="absolute inset-0 grid place-items-center text-sm text-slate-500">Đang tải sơ đồ 3D…</div>}>
                    <ShelfMap3DView
                      inventory={inventory}
                      shelves={STORE_SHELVES}
                      selected={selected}
                      overviewKey={0}
                      onPick={pick}
                      onHover={noHover}
                      fixed
                      onUnsupported={() => {
                        setNo3d(true);
                        setMode('2d');
                      }}
                    />
                  </Suspense>
                )}
                <div className="absolute left-3 top-3 flex rounded-full bg-white p-0.5 shadow-sm" role="group" aria-label="Chọn kiểu hình">
                  {(['2d', '3d'] as const).map(m => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={mode === m}
                      disabled={m === '3d' && no3d}
                      onClick={() => change(m)}
                      className={`rounded-full px-3 py-1 text-xs font-bold disabled:opacity-40 ${mode === m ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
                    >
                      {m.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-5 md:w-[420px] md:flex-none md:border-l md:border-slate-100">
                <ShelfMapPanel
                  inventory={inventory}
                  shelves={STORE_SHELVES}
                  selected={selected}
                  onSelect={(id, side) => setSelected({ id, side })}
                  onBack={() => setSelected(null)}
                  isDataReady
                  byGroup
                />
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
