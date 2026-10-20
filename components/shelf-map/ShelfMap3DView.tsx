import React, { useEffect, useRef } from 'react';
import { ShelfDef, shelfFaces } from '../../constants/shelfLayout';
import type { SideKey, StoreShelfInventory } from '../../src/lib/shelfMap';
import { ShelfMapScene } from './ShelfMapScene';

/**
 * Bản 3D của sơ đồ kệ (bọc ShelfMapScene). File này được tải lười (React.lazy) từ ShelfMapPage,
 * nên three.js chỉ tải khi người dùng bấm sang 3D.
 */
interface ShelfMap3DViewProps {
  inventory: StoreShelfInventory;
  shelves: ShelfDef[];
  selected: { id: string; side: SideKey } | null;
  overviewKey: number;
  onPick: (shelfId: string, face?: SideKey) => void;
  onHover: (text: string | null, clientX: number, clientY: number) => void;
  /** Gọi khi máy không chạy được WebGL */
  onUnsupported: () => void;
  /** true = không xoay / phóng to / kéo */
  fixed?: boolean;
}

export default function ShelfMap3DView({ inventory, shelves, selected, overviewKey, onPick, onHover, onUnsupported, fixed = false }: ShelfMap3DViewProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ShelfMapScene | null>(null);
  const cb = useRef({ onPick, onHover, onUnsupported });
  cb.current = { onPick, onHover, onUnsupported };
  const shelfById = useRef(new Map(shelves.map(s => [s.id, s])));
  shelfById.current = new Map(shelves.map(s => [s.id, s]));
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let scene: ShelfMapScene;
    try {
      scene = new ShelfMapScene(el, {
        onPick: (id, face) => cb.current.onPick(id, face),
        onHover: (id, x, y, face) => {
          if (!id) return cb.current.onHover(null, 0, 0);
          const def = shelfById.current.get(id);
          const faceTitle = def && face ? shelfFaces(def).find(f => f.key === face)?.title : undefined;
          cb.current.onHover(faceTitle ? `${def?.name} · ${faceTitle}` : def?.name || id, x, y);
        },
      });
    } catch (err) {
      console.error('[ShelfMap] Không khởi tạo được WebGL', err);
      cb.current.onUnsupported();
      return;
    }
    if (fixed) scene.lockControls();
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Vẽ lại kệ khi tồn kho đổi (đợi font để chữ trên nắp kệ đúng font)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    let cancelled = false;
    const draw = () => {
      if (cancelled) return;
      scene.setInventory(inventory, shelves);
      const sel = selectedRef.current;
      const def = sel && shelfById.current.get(sel.id);
      if (sel && def) scene.focusShelf(sel.id, sel.side, def);
    };
    if (document.fonts?.ready) document.fonts.ready.then(draw, draw);
    else draw();
    return () => {
      cancelled = true;
    };
  }, [inventory, shelves]);

  // Chọn kệ / về toàn cảnh
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (!selected) {
      scene.showOverview();
      return;
    }
    const def = shelfById.current.get(selected.id);
    if (def) scene.focusShelf(selected.id, selected.side, def);
  }, [selected, overviewKey]);

  return <div ref={stageRef} className="absolute inset-0" />;
}
