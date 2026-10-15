import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import type { POSProduct } from '../../types';
import { STORE_SHELVES, shelfFaces } from '../../constants/shelfLayout';
import { SideKey, buildShelfInventory } from '../../src/lib/shelfMap';
import ShelfMapPanel from './ShelfMapPanel';
import { ShelfMapScene } from './ShelfMapScene';

interface ShelfMapPageProps {
  products: POSProduct[];
  isDataReady?: boolean;
}

/**
 * Trang "Sơ đồ kệ": sơ đồ 3D cửa hàng, tô màu theo tình trạng đủ size của từng mặt kệ.
 * Dữ liệu: pos_products (tồn kho + cột Vị trí). Bố trí kệ: constants/shelfLayout.ts.
 */
export default function ShelfMapPage({ products, isDataReady = true }: ShelfMapPageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const panelScrollRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ShelfMapScene | null>(null);
  const [selected, setSelected] = useState<{ id: string; side: SideKey } | null>(null);
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const [sheetBig, setSheetBig] = useState(false);
  const [sceneError, setSceneError] = useState<string | null>(null);

  const inventory = useMemo(() => buildShelfInventory(products, STORE_SHELVES), [products]);
  const shelfById = useMemo(() => new Map(STORE_SHELVES.map(s => [s.id, s])), []);

  const select = useCallback(
    (id: string, side?: SideKey) => {
      const inv = inventory.shelves[id];
      const def = shelfById.get(id);
      if (!inv || !def) return;
      const sides = Object.keys(inv.sides) as SideKey[];
      const firstWithModels = sides.find(k => inv.sides[k]?.models.length);
      const nextSide = side && inv.sides[side] ? side : firstWithModels || sides[0] || 'X';
      setSelected({ id, side: nextSide });
      sceneRef.current?.focusShelf(id, nextSide, def);
    },
    [inventory, shelfById]
  );
  const selectRef = useRef(select);
  selectRef.current = select;

  const goOverview = useCallback(() => {
    setSelected(null);
    sceneRef.current?.showOverview();
  }, []);

  // Đổi kệ → cuộn bảng thông tin về đầu
  useEffect(() => {
    panelScrollRef.current?.scrollTo({ top: 0 });
  }, [selected?.id]);

  // Tạo cảnh 3D một lần
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let scene: ShelfMapScene;
    try {
      scene = new ShelfMapScene(el, {
        onPick: (id, face) => selectRef.current(id, face),
        onHover: (id, x, y, face) => {
          if (!id) return setTip(null);
          const def = shelfById.get(id);
          const faceTitle = def && face ? shelfFaces(def).find(f => f.key === face)?.title : undefined;
          const r = el.getBoundingClientRect();
          setTip({ text: faceTitle ? `${def?.name} · ${faceTitle}` : def?.name || id, x: x - r.left, y: y - r.top });
        },
      });
    } catch (err) {
      console.error('[ShelfMap] Không khởi tạo được WebGL', err);
      setSceneError('Thiết bị này không hiển thị được sơ đồ 3D (WebGL bị tắt). Danh sách kệ bên cạnh vẫn dùng được.');
      return;
    }
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [shelfById]);

  // Vẽ lại kệ khi tồn kho đổi
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    let cancelled = false;
    const draw = () => !cancelled && scene.setInventory(inventory, STORE_SHELVES);
    // Đợi font tải xong để chữ trên nắp kệ đúng font
    if (document.fonts?.ready) document.fonts.ready.then(draw, draw);
    else draw();
    return () => {
      cancelled = true;
    };
  }, [inventory]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white md:flex-row">
      <div className="relative min-h-0 min-w-0 flex-1 bg-[#e6eaee]">
        <div ref={stageRef} className="absolute inset-0" />
        {sceneError && <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-slate-600">{sceneError}</div>}
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
          <span className="rounded px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-white" style={{ background: 'var(--ps-primary, #E63329)' }}>
            Sơ đồ kệ
          </span>
          {!isDataReady && <span className="rounded bg-white/90 px-2 py-1 text-xs text-slate-600">Đang tải dữ liệu…</span>}
        </div>
        <button
          type="button"
          onClick={goOverview}
          className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:border-slate-400"
        >
          <Maximize2 size={13} /> Toàn cảnh
        </button>
        {!selected && !sceneError && (
          <p className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-white/85 px-2.5 py-1 text-xs text-slate-500">
            Chạm vào kệ để xem chi tiết · kéo để xoay · chụm hoặc cuộn để phóng to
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
          <ShelfMapPanel
            inventory={inventory}
            shelves={STORE_SHELVES}
            selected={selected}
            onSelect={select}
            onBack={goOverview}
            isDataReady={isDataReady}
          />
        </div>
      </aside>
    </div>
  );
}
