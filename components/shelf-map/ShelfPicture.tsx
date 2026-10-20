import React, { useEffect, useMemo, useRef } from 'react';
import type { ShelfDef } from '../../constants/shelfLayout';
import type { ShelfSideInventory } from '../../src/lib/shelfMap';
import { LEVEL_HEX } from './shelfMapColors';

/**
 * Hình minh họa MỘT kệ (không vẽ cả cửa hàng): khung kệ 5 tầng, mỗi tầng tô xanh / vàng / đỏ / xám theo đúng
 * tỷ lệ mã đủ size – còn 3 đôi – lẻ size – hết của mặt đang xem. Vị trí tầng chỉ là minh họa (dữ liệu chưa ghi tầng).
 * Bản 2D (SVG) và bản 3D (three.js, góc nhìn cố định) dùng chung phần tính tỷ lệ này.
 */

export const TIERS = 5;
export const SEG_COLORS = { ok: LEVEL_HEX.ok, warn: LEVEL_HEX.warn, bad: LEVEL_HEX.bad, out: '#a7b0bd', qty: LEVEL_HEX.qty, empty: '#dfe3e8' } as const;

export interface Seg {
  key: keyof typeof SEG_COLORS;
  label: string;
  count: number;
  /** 0–1 */
  share: number;
  color: string;
}

export function segmentsOf(data: ShelfSideInventory | undefined, qtyOnly: boolean): Seg[] {
  const s = data?.summary;
  if (!s || !s.ma) return [{ key: 'empty', label: 'Trống', count: 0, share: 1, color: SEG_COLORS.empty }];
  if (qtyOnly) return [{ key: 'qty', label: 'Chỉ đếm số lượng', count: s.ma, share: 1, color: SEG_COLORS.qty }];
  const raw: [Seg['key'], string, number][] = [
    ['ok', 'Đủ size', s.ok],
    ['warn', 'Còn 3 đôi', s.warn],
    ['bad', 'Lẻ size', s.bad],
    ['out', 'Hết', s.out],
  ];
  return raw.filter(r => r[2] > 0).map(([key, label, count]) => ({ key, label, count, share: count / s.ma, color: SEG_COLORS[key] }));
}

/** Chia chiều rộng theo tỷ lệ, đoạn nhỏ vẫn đủ thấy được (tối thiểu 3%) */
export function widthsOf(segs: Seg[], total: number): number[] {
  const min = 0.03;
  const shares = segs.map(g => Math.max(g.share, min));
  const sum = shares.reduce((a, b) => a + b, 0);
  return shares.map(x => (x / sum) * total);
}

export function ShelfLegend({ segs }: { segs: Seg[] }) {
  return (
    <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[12.5px] text-slate-700">
      {segs.map(g => (
        <span key={g.key} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: g.color }} aria-hidden="true" />
          {g.label} {g.key === 'empty' || g.key === 'qty' ? '' : `${Math.round(g.share * 100)}% (${g.count})`}
        </span>
      ))}
    </div>
  );
}

/* ───────────── 2D ───────────── */

function Picture2D({ segs, title }: { segs: Seg[]; title: string }) {
  const W = 380;
  const postW = 16;
  const innerX = 34;
  const innerW = W - innerX * 2;
  const tierH = 84;
  const gap = 10;
  const top = 58;
  const H = top + TIERS * tierH + (TIERS - 1) * gap + 40;
  const widths = widthsOf(segs, innerW);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label={`Hình minh họa ${title}`} preserveAspectRatio="xMidYMid meet">
      <text x={W / 2} y={34} textAnchor="middle" fontSize={20} fontWeight={600} fill="#1f2937" style={{ fontFamily: 'var(--app-font-sans)' }}>
        {title}
      </text>
      <rect x={12} y={top - 12} width={W - 24} height={TIERS * tierH + (TIERS - 1) * gap + 34} rx={10} fill="#eef0f3" />
      <rect x={innerX - postW + 4} y={top - 6} width={postW} height={TIERS * tierH + (TIERS - 1) * gap + 22} rx={4} fill="#aab2bd" />
      <rect x={W - innerX - 4} y={top - 6} width={postW} height={TIERS * tierH + (TIERS - 1) * gap + 22} rx={4} fill="#aab2bd" />
      {Array.from({ length: TIERS }, (_, i) => {
        const y = top + i * (tierH + gap);
        const bandH = 30;
        let x = innerX;
        return (
          <g key={i}>
            <rect x={innerX} y={y} width={innerW} height={tierH} fill="#f8f9fb" stroke="#e1e5ea" />
            {[0.25, 0.5, 0.75].map(f => (
              <line key={f} x1={innerX + innerW * f} y1={y} x2={innerX + innerW * f} y2={y + tierH} stroke="#e8ebef" />
            ))}
            {segs.map((g, k) => {
              const w = widths[k];
              const rx = x;
              x += w;
              return <rect key={g.key} x={rx} y={y + tierH - bandH} width={w - (k < segs.length - 1 ? 2 : 0)} height={bandH} rx={3} fill={g.color} />;
            })}
            <rect x={innerX - 6} y={y + tierH} width={innerW + 12} height={5} rx={2} fill="#8f98a5" />
          </g>
        );
      })}
      <rect x={20} y={top + TIERS * tierH + (TIERS - 1) * gap + 12} width={W - 40} height={10} rx={3} fill="#8f98a5" />
    </svg>
  );
}

/* ───────────── 3D ───────────── */

function Picture3D({ segs, onUnsupported }: { segs: Seg[]; onUnsupported: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cb = useRef(onUnsupported);
  cb.current = onUnsupported;
  const key = useMemo(() => segs.map(g => `${g.key}:${g.share.toFixed(3)}`).join('|'), [segs]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let cleanup = () => {};
    import('three').then(THREE => {
      if (disposed) return;
      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true });
      } catch {
        cb.current();
        return;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      host.appendChild(renderer.domElement);
      renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#e6eaee');
      scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa1ab, 2.0));
      const sun = new THREE.DirectionalLight(0xffffff, 1.6);
      sun.position.set(4, 9, 8);
      scene.add(sun);

      const W = 4.2, D = 2.1, tierH = 1.05, gap = 0.16;
      const total = TIERS * tierH + (TIERS - 1) * gap;
      const mat = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
      const add = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
        m.position.set(x, y, z);
        scene.add(m);
      };
      // Chân + nóc + đáy
      add(0.18, total + 0.5, D, -W / 2 - 0.09, total / 2, 0, '#aab2bd');
      add(0.18, total + 0.5, D, W / 2 + 0.09, total / 2, 0, '#aab2bd');
      add(W + 0.36, 0.14, D, 0, total + 0.3, 0, '#98a1ad');
      add(W + 0.36, 0.14, D, 0, -0.14, 0, '#98a1ad');
      add(W, total + 0.3, 0.06, 0, total / 2 + 0.05, -D / 2 + 0.03, '#eceff3'); // lưng kệ (lưới)
      const widths = widthsOf(segs, W);
      const bandH = 0.34;
      for (let i = 0; i < TIERS; i++) {
        const base = i * (tierH + gap);
        add(W, 0.1, D, 0, base - 0.05, 0, '#d3d8df'); // ván tầng (nhìn từ trên xuống thấy mặt ván)
        let x = -W / 2;
        segs.forEach((g, k) => {
          const w = widths[k];
          add(w - (k < segs.length - 1 ? 0.04 : 0), bandH, 0.08, x + w / 2, base + 0.02 + bandH / 2, D / 2 - 0.01, g.color); // dải màu ở mép trước ván
          x += w;
        });
      }

      const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
      const look = new THREE.Vector3(0, total / 2 - 0.2, 0);
      const draw = () => {
        const w = host.clientWidth || 1;
        const h = host.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        // Lùi camera cho vừa cả chiều cao lẫn chiều rộng khung, nhìn hơi chéo từ phía trước-trên
        const vf = (camera.fov * Math.PI) / 180;
        const hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
        const dist = Math.max((total + 2.6) / 2 / Math.tan(vf / 2), (W + 1.6) / 2 / Math.tan(hf / 2)) + 1.6;
        camera.position.set(dist * 0.12, total / 2 + dist * 0.5, dist * 0.8);
        camera.lookAt(look);
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      };
      const ro = new ResizeObserver(draw);
      ro.observe(host);
      draw();
      cleanup = () => {
        ro.disconnect();
        renderer.dispose();
        scene.traverse(o => {
          const m = o as InstanceType<typeof THREE.Mesh>;
          if (m.geometry) m.geometry.dispose();
          const mt = m.material as InstanceType<typeof THREE.Material> | undefined;
          if (mt) mt.dispose();
        });
        renderer.domElement.remove();
      };
    });
    return () => {
      disposed = true;
      cleanup();
    };
  }, [key]);

  return <div ref={hostRef} className="absolute inset-0" />;
}

/* ───────────── Khung ───────────── */

interface Props {
  shelf: ShelfDef;
  data: ShelfSideInventory | undefined;
  title: string;
  mode: '2d' | '3d';
  onUnsupported: () => void;
}

export default function ShelfPicture({ shelf, data, title, mode, onUnsupported }: Props) {
  const segs = useMemo(() => segmentsOf(data, !!shelf.qtyOnly), [data, shelf.qtyOnly]);
  return (
    <div className="absolute inset-0 flex flex-col">
      <div className="relative min-h-0 flex-1">
        {mode === '2d' ? (
          <div className="absolute inset-0 p-3 pt-12">
            <Picture2D segs={segs} title={title} />
          </div>
        ) : (
          <>
            <Picture3D segs={segs} onUnsupported={onUnsupported} />
            <p className="pointer-events-none absolute inset-x-0 top-3.5 m-0 text-center text-[17px] font-semibold text-slate-800">{title}</p>
          </>
        )}
      </div>
      <div className="px-3 pb-3 pt-1">
        <ShelfLegend segs={segs} />
        <p className="m-0 mt-1 text-center text-[11px] text-slate-500">Hình minh họa tỷ lệ theo mặt kệ đang xem — vị trí tầng chỉ mang tính minh họa.</p>
      </div>
    </div>
  );
}
