import React, { Suspense, useCallback, useMemo, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { STORE_SHELVES } from '../../constants/shelfLayout';
import type { ShelfTile } from '../../src/lib/inventoryMetrics';
import { buildInventoryFromTiles } from '../../src/lib/shelfMapFromTiles';
import { LEVEL_HEX } from './shelfMapColors';
import ShelfMap2D from './ShelfMap2D';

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
  tiles: ShelfTile[];
  /** 'shelf' = đã gán nhóm vào kệ; 'group' = chưa gán */
  mode: 'shelf' | 'group';
  onOpen: () => void;
}

/** Sơ đồ cửa hàng 2D/3D gọn cho khung "Sơ đồ kệ" ở Tổng quan, tô màu theo cách gán nhóm hàng vào kệ. */
export default function ShelfMapOverviewCard({ tiles, mode: dataMode, onOpen }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<MapMode>(readMode);
  const [no3d, setNo3d] = useState(false);
  const [overviewKey, setOverviewKey] = useState(0);
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const inventory = useMemo(() => buildInventoryFromTiles(dataMode === 'shelf' ? tiles : [], STORE_SHELVES), [tiles, dataMode]);

  const onHover = useCallback((text: string | null, cx: number, cy: number) => {
    const el = stageRef.current;
    if (!text || !el) return setTip(null);
    const r = el.getBoundingClientRect();
    setTip({ text, x: cx - r.left, y: cy - r.top });
  }, []);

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

  const viewProps = { inventory, shelves: STORE_SHELVES, selected: null, overviewKey, onPick: () => onOpen(), onHover };

  return (
    <div>
      <div ref={stageRef} className="relative h-[340px] overflow-hidden rounded-[14px] sm:h-[440px]" style={{ background: mode === '3d' ? '#e6eaee' : '#eef0f3' }}>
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
        <div className="absolute right-2.5 top-2.5 flex items-center gap-2">
          <div className="flex rounded-full bg-white p-0.5 shadow-sm" role="group" aria-label="Chọn kiểu sơ đồ">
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
          <button
            type="button"
            onClick={() => setOverviewKey(k => k + 1)}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm"
          >
            <Maximize2 size={13} /> Toàn cảnh
          </button>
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
        {([['ok', 'Đủ size'], ['warn', 'Thiếu vài size'], ['bad', 'Gãy size'], ['empty', dataMode === 'shelf' ? 'Chưa gán / trống' : 'Chưa gán nhóm']] as const).map(([k, l]) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: LEVEL_HEX[k] }} aria-hidden="true" />
            {l}
          </span>
        ))}
      </div>
    </div>
  );
}
