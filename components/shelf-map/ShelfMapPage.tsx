import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import type { POSProduct } from '../../types';
import { STORE_SHELVES } from '../../constants/shelfLayout';
import { SideKey, buildShelfInventory, parseShelfLocation } from '../../src/lib/shelfMap';
import ShelfMapPanel from './ShelfMapPanel';
import ShelfMap2D from './ShelfMap2D';

// Bản 3D (three.js ~540KB) chỉ tải khi người dùng bấm sang 3D
const ShelfMap3DView = React.lazy(() => import('./ShelfMap3DView'));

type MapMode = '2d' | '3d';
const MODE_KEY = 'cfo_shelf_map_mode';

function readMode(): MapMode {
  try {
    return localStorage.getItem(MODE_KEY) === '3d' ? '3d' : '2d';
  } catch {
    return '2d';
  }
}

function saveMode(mode: MapMode) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Trình duyệt chặn lưu trữ — không sao, lần sau mở lại mặc định 2D
  }
}

interface ShelfMapPageProps {
  products: POSProduct[];
  isDataReady?: boolean;
  /** Vị trí cần chọn sẵn khi mở trang, ví dụ "K5-A" (từ link /shelf-map?shelf=K5-A) */
  focusLocation?: string;
}

/**
 * Trang "Sơ đồ kệ": sơ đồ cửa hàng 2D hoặc 3D, tô màu theo tình trạng đủ size của từng mặt kệ.
 * Dữ liệu: pos_products (tồn kho + cột Vị trí). Bố trí kệ: constants/shelfLayout.ts.
 */
export default function ShelfMapPage({ products, isDataReady = true, focusLocation }: ShelfMapPageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const panelScrollRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<MapMode>(readMode);
  const [no3d, setNo3d] = useState(false);
  const [selected, setSelected] = useState<{ id: string; side: SideKey } | null>(null);
  const [overviewKey, setOverviewKey] = useState(0);
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const [sheetBig, setSheetBig] = useState(false);

  const inventory = useMemo(() => buildShelfInventory(products, STORE_SHELVES), [products]);

  const select = useCallback(
    (id: string, side?: SideKey) => {
      const inv = inventory.shelves[id];
      if (!inv) return;
      const sides = Object.keys(inv.sides) as SideKey[];
      const firstWithModels = sides.find(k => inv.sides[k]?.models.length);
      const nextSide = side && inv.sides[side] ? side : firstWithModels || sides[0] || 'X';
      setSelected({ id, side: nextSide });
    },
    [inventory]
  );

  const goOverview = useCallback(() => {
    setSelected(null);
    setOverviewKey(k => k + 1);
  }, []);

  const changeMode = (next: MapMode) => {
    if (next === mode) return;
    setTip(null);
    setMode(next);
    saveMode(next);
  };

  const onHover = useCallback((text: string | null, clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!text || !el) return setTip(null);
    const r = el.getBoundingClientRect();
    setTip({ text, x: clientX - r.left, y: clientY - r.top });
  }, []);

  const onUnsupported = useCallback(() => {
    setNo3d(true);
    setMode('2d');
    saveMode('2d');
  }, []);

  // Mở từ link có ?shelf=… → chọn sẵn kệ đó (một lần cho mỗi giá trị, khi dữ liệu đã có kệ)
  const focusedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!focusLocation || focusedRef.current === focusLocation) return;
    const loc = parseShelfLocation(focusLocation);
    if (!loc || !inventory.shelves[loc.shelfId]) return;
    focusedRef.current = focusLocation;
    select(loc.shelfId, loc.side === 'X' ? undefined : loc.side);
  }, [focusLocation, inventory, select]);

  // Đổi kệ → cuộn bảng thông tin về đầu
  useEffect(() => {
    panelScrollRef.current?.scrollTo({ top: 0 });
  }, [selected?.id]);

  const viewProps = { inventory, shelves: STORE_SHELVES, selected, overviewKey, onPick: select, onHover };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white md:flex-row">
      <div ref={stageRef} className={`relative min-h-0 min-w-0 flex-1 ${mode === '3d' ? 'bg-[#e6eaee]' : 'bg-[#eef0f3]'}`}>
        {mode === '2d' ? (
          <div className="absolute inset-0">
            <ShelfMap2D {...viewProps} />
          </div>
        ) : (
          <Suspense fallback={<div className="absolute inset-0 grid place-items-center text-sm font-medium text-slate-500">Đang tải sơ đồ 3D…</div>}>
            <ShelfMap3DView {...viewProps} onUnsupported={onUnsupported} />
          </Suspense>
        )}

        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
          <span className="rounded px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-white" style={{ background: 'var(--ps-primary, #E63329)' }}>
            Sơ đồ kệ
          </span>
          {!isDataReady && <span className="rounded bg-white/90 px-2 py-1 text-xs text-slate-600">Đang tải dữ liệu…</span>}
        </div>

        <div className="absolute right-3 top-3 flex items-center gap-2">
          <div className="flex rounded-full border border-slate-200 bg-white p-0.5 shadow-sm" role="group" aria-label="Chọn kiểu sơ đồ">
            {(['2d', '3d'] as const).map(m => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                disabled={m === '3d' && no3d}
                onClick={() => changeMode(m)}
                title={m === '3d' && no3d ? 'Máy này không hiển thị được 3D' : undefined}
                className={`rounded-full px-3 py-1 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  mode === m ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.toUpperCase()}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={goOverview}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:border-slate-400"
          >
            <Maximize2 size={13} /> Toàn cảnh
          </button>
        </div>

        {no3d && mode === '2d' && (
          <p className="absolute left-3 top-12 rounded-md bg-amber-50 px-2.5 py-1 text-xs text-amber-800">Máy này không hiển thị được 3D (WebGL bị tắt), đang dùng bản 2D.</p>
        )}
        {!selected && (
          <p className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-white/85 px-2.5 py-1 text-xs text-slate-500">
            {mode === '2d'
              ? 'Chạm vào kệ để xem chi tiết · kéo để di chuyển · chụm hoặc cuộn để phóng to'
              : 'Chạm vào kệ để xem chi tiết · kéo để xoay · chụm hoặc cuộn để phóng to'}
          </p>
        )}
        {tip && (
          <div
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-[140%] whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-xs font-semibold text-white"
            style={{ left: tip.x, top: tip.y }}
          >
            {tip.text}
          </div>
        )}
      </div>
      <aside
        className={`flex min-h-0 flex-col border-t border-slate-200 bg-white transition-[height] duration-200 md:h-auto md:w-96 md:border-l md:border-t-0 ${
          sheetBig ? 'h-[70%]' : 'h-[44%]'
        }`}
      >
        <button type="button" onClick={() => setSheetBig(v => !v)} className="py-2 md:hidden" aria-label={sheetBig ? 'Thu nhỏ bảng thông tin' : 'Mở rộng bảng thông tin'}>
          <span className="mx-auto block h-1 w-10 rounded-full bg-slate-300" />
        </button>
        <div ref={panelScrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 md:pt-5">
          <ShelfMapPanel inventory={inventory} shelves={STORE_SHELVES} selected={selected} onSelect={select} onBack={goOverview} isDataReady={isDataReady} />
        </div>
      </aside>
    </div>
  );
}
