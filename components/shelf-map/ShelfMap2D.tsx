import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  STORE_DECOR,
  STORE_FLOOR,
  STORE_WALLS,
  STORE_YARD,
  ShelfDef,
  shelfFaces,
} from '../../constants/shelfLayout';
import type { SideKey, SideLevel, StoreShelfInventory } from '../../src/lib/shelfMap';
import { LEVEL_HEX, capLevels } from './shelfMapColors';

/**
 * Sơ đồ kệ 2D nhìn từ trên xuống, vẽ bằng SVG theo đúng toạ độ bản vẽ (constants/shelfLayout.ts).
 * Không cần three.js. Chạm vào kệ → phóng to tới kệ; kéo để di chuyển; chụm / lăn chuột để phóng to.
 */

type Rect = [number, number, number, number];
interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ShelfMap2DProps {
  inventory: StoreShelfInventory;
  shelves: ShelfDef[];
  selected: { id: string; side: SideKey } | null;
  /** Tăng lên mỗi khi người dùng bấm "Toàn cảnh" */
  overviewKey: number;
  onPick: (shelfId: string, face?: SideKey) => void;
  onHover: (text: string | null, clientX: number, clientY: number) => void;
  /** true = sơ đồ đứng yên: không kéo, không phóng to / thu nhỏ, chỉ bấm chọn kệ */
  fixed?: boolean;
}

const OVERVIEW: ViewBox = { x: 18, y: 122, w: 1590, h: 1398 };
const MIN_W = 160;
const MAX_W = 2600;
const FONT = '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif';
const RED = '#E63329';

/** Nửa khu thuộc một mặt (A nằm phía `normal`) */
function halfRect(r: Rect, normal: [number, number], face: SideKey): Rect {
  const [x1, y1, x2, y2] = r;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const aFirst = normal[0] < 0 || normal[1] < 0; // A ở bên trái / phía trên
  const first = (face === 'A') === aFirst;
  if (normal[0] !== 0) return first ? [x1, y1, mx, y2] : [mx, y1, x2, y2];
  return first ? [x1, y1, x2, my] : [x1, my, x2, y2];
}

/** Các ô cần viền đỏ khi chọn một kệ / một mặt */
function selectionRects(def: ShelfDef, side: SideKey): Rect[] {
  const faces = shelfFaces(def);
  if (def.kind === 'bin' && faces.length && side !== 'X') {
    return [halfRect(def.rect, def.normal, side), ...(def.extraParts || []).filter(p => p.face === side).map(p => p.rect)];
  }
  return [def.rect];
}

function boundsOf(rects: Rect[]): Rect {
  return [
    Math.min(...rects.map(r => r[0])),
    Math.min(...rects.map(r => r[1])),
    Math.max(...rects.map(r => r[2])),
    Math.max(...rects.map(r => r[3])),
  ];
}

const textOn = (level: SideLevel) => (level === 'empty' ? '#4b5563' : '#ffffff');

/** Nhãn tự co cỡ chữ và tự xoay dọc khi ô hẹp mà cao */
function Label({ rect, text, maxSize, color, weight = 800 }: { rect: Rect; text: string; maxSize?: number; color: string; weight?: number }) {
  const [x1, y1, x2, y2] = rect;
  const w = x2 - x1;
  const h = y2 - y1;
  const vertical = h > w * 1.6 && w < 90;
  const along = vertical ? h : w;
  const across = vertical ? w : h;
  const byLength = (along * 0.82) / Math.max(1, text.length * 0.62);
  const size = Math.max(9, Math.min(maxSize ?? 999, across * 0.62, byLength));
  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2;
  return (
    <text
      x={cx}
      y={cy}
      fontSize={size}
      fontWeight={weight}
      fill={color}
      textAnchor="middle"
      dominantBaseline="central"
      transform={vertical ? `rotate(-90 ${cx} ${cy})` : undefined}
      style={{ fontFamily: FONT, pointerEvents: 'none', userSelect: 'none' }}
      stroke={color === '#ffffff' ? 'rgba(20,22,26,.28)' : 'none'}
      strokeWidth={color === '#ffffff' ? size * 0.06 : 0}
      paintOrder="stroke"
    >
      {text}
    </text>
  );
}

export default function ShelfMap2D({ inventory, shelves, selected, overviewKey, onPick, onHover, fixed = false }: ShelfMap2DProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [vb, setVb] = useState<ViewBox>(OVERVIEW);
  const vbRef = useRef(vb);
  vbRef.current = vb;
  const animRef = useRef<number | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    startX: number;
    startY: number;
    startT: number;
    moved: number;
    vb: ViewBox;
    target: { id: string; face?: SideKey } | null;
    pinch?: { dist: number; cx: number; cy: number; vb: ViewBox };
  } | null>(null);
  const reduceMotion = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, []);
  const shelfById = useMemo(() => new Map(shelves.map(s => [s.id, s])), [shelves]);

  /* ───────────── Chuyển khung nhìn ───────────── */

  const animateTo = useCallback(
    (target: ViewBox) => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
      if (reduceMotion) {
        setVb(target);
        return;
      }
      const from = { ...vbRef.current };
      const start = performance.now();
      const dur = 480;
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / dur);
        const k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        setVb({
          x: from.x + (target.x - from.x) * k,
          y: from.y + (target.y - from.y) * k,
          w: from.w + (target.w - from.w) * k,
          h: from.h + (target.h - from.h) * k,
        });
        animRef.current = t < 1 ? requestAnimationFrame(step) : null;
      };
      animRef.current = requestAnimationFrame(step);
    },
    [reduceMotion]
  );

  useEffect(() => () => {
    if (animRef.current) cancelAnimationFrame(animRef.current);
  }, []);

  // Chọn kệ → phóng tới kệ; bỏ chọn / bấm Toàn cảnh → về toàn cảnh
  useEffect(() => {
    if (!selected) {
      animateTo(OVERVIEW);
      return;
    }
    const def = shelfById.get(selected.id);
    if (!def) return;
    const [x1, y1, x2, y2] = boundsOf(selectionRects(def, selected.side));
    const pad = 110;
    const w = Math.max(x2 - x1 + pad * 2, 460);
    const h = Math.max(y2 - y1 + pad * 2, 400);
    animateTo({ x: (x1 + x2) / 2 - w / 2, y: (y1 + y2) / 2 - h / 2, w, h });
  }, [selected, overviewKey, shelfById, animateTo]);

  /* ───────────── Kéo / chụm / lăn chuột ───────────── */

  const toSvg = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  /** Số đơn vị bản vẽ trên 1 pixel màn hình (preserveAspectRatio = meet) */
  const unitsPerPx = (v: ViewBox) => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return 1;
    return Math.max(v.w / r.width, v.h / r.height);
  };

  const zoomAround = (v: ViewBox, factor: number, px: number, py: number): ViewBox => {
    const w = Math.min(MAX_W, Math.max(MIN_W, v.w * factor));
    const f = w / v.w;
    return { x: px - (px - v.x) * f, y: py - (py - v.y) * f, w, h: v.h * f };
  };

  const targetOf = (el: EventTarget | null): { id: string; face?: SideKey } | null => {
    const node = (el as Element | null)?.closest?.('[data-shelf]');
    if (!node) return null;
    const face = node.getAttribute('data-face') as SideKey | null;
    return { id: node.getAttribute('data-shelf') as string, face: face || undefined };
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (animRef.current) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      gesture.current = { startX: e.clientX, startY: e.clientY, startT: performance.now(), moved: 0, vb: { ...vbRef.current }, target: targetOf(e.target) };
    } else if (!fixed && pointers.current.size === 2 && gesture.current) {
      const [a, b] = [...pointers.current.values()];
      const c = toSvg((a.x + b.x) / 2, (a.y + b.y) / 2);
      gesture.current.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), cx: c.x, cy: c.y, vb: { ...vbRef.current } };
      gesture.current.moved = 99;
    }
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    if (!pointers.current.has(e.pointerId) || !g) {
      if (e.pointerType === 'mouse') {
        const t = targetOf(e.target);
        const def = t ? shelfById.get(t.id) : undefined;
        const face = def && t?.face ? shelfFaces(def).find(f => f.key === t.face) : undefined;
        onHover(def ? (face ? `${def.name} · ${face.title}` : def.name) : null, e.clientX, e.clientY);
      }
      return;
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!fixed && g.pinch && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (dist > 0) setVb(zoomAround(g.pinch.vb, g.pinch.dist / dist, g.pinch.cx, g.pinch.cy));
      return;
    }
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    g.moved = Math.max(g.moved, Math.hypot(dx, dy));
    if (fixed || g.moved < 6) return;
    const k = unitsPerPx(g.vb);
    setVb({ ...g.vb, x: g.vb.x - dx * k, y: g.vb.y - dy * k });
    onHover(null, 0, 0);
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size > 0) {
      // Còn 1 ngón sau khi chụm → kéo tiếp từ vị trí hiện tại
      if (g) {
        const [p] = [...pointers.current.values()];
        g.pinch = undefined;
        g.startX = p.x;
        g.startY = p.y;
        g.vb = { ...vbRef.current };
      }
      return;
    }
    gesture.current = null;
    if (g && g.moved < 6 && performance.now() - g.startT < 600 && g.target) onPick(g.target.id, g.target.face);
  };

  // Lăn chuột: gắn thủ công để chặn cuộn trang (passive: false)
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || fixed) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (animRef.current) {
        cancelAnimationFrame(animRef.current);
        animRef.current = null;
      }
      const ctm = svg.getScreenCTM();
      if (!ctm) return;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
      setVb(v => zoomAround(v, Math.exp(e.deltaY * 0.0015), p.x, p.y));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [fixed]);

  /* ───────────── Vẽ ───────────── */

  const isSelected = (id: string) => selected?.id === id;
  const dimOthers = !!selected;

  const shelfShapes = shelves.map(def => {
    const inv = inventory.shelves[def.id];
    const levels = capLevels(inv, def);
    const faces = shelfFaces(def);
    const [x1, y1, x2, y2] = def.rect;
    const opacity = dimOthers && !isSelected(def.id) ? 0.5 : 1;
    const common = {
      role: 'button',
      tabIndex: 0,
      style: { cursor: 'pointer', outline: 'none' } as React.CSSProperties,
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPick(def.id);
        }
      },
    };

    if (def.kind === 'gondola') {
      const a = halfRect(def.rect, def.normal, 'A');
      const b = halfRect(def.rect, def.normal, 'B');
      const big = Math.min(x2 - x1, y2 - y1);
      return (
        <g key={def.id} data-shelf={def.id} aria-label={def.name} opacity={opacity} {...common}>
          <rect x={x1} y={y1} width={x2 - x1} height={y2 - y1} rx={6} fill="#f4f5f6" stroke="#cfd4da" strokeWidth={2} />
          {[a, b].map((r, i) => (
            // Chạm nửa trái/phải → mở đúng Mặt A/Mặt B
            <rect
              key={i}
              data-shelf={def.id}
              data-face={i === 0 ? 'A' : 'B'}
              x={r[0] + 5}
              y={r[1] + 5}
              width={r[2] - r[0] - 10}
              height={r[3] - r[1] - 10}
              rx={5}
              fill={LEVEL_HEX[levels[i]]}
            />
          ))}
          <Label rect={def.rect} text={def.short} maxSize={big * 0.62} color={textOn(levels[0] === 'empty' && levels[1] === 'empty' ? 'empty' : 'ok')} />
          {[a, b].map((r, i) => (
            <text
              key={`t${i}`}
              x={(r[0] + r[2]) / 2}
              y={r[3] - 16}
              fontSize={15}
              fontWeight={800}
              textAnchor="middle"
              fill={textOn(levels[i])}
              style={{ fontFamily: FONT, pointerEvents: 'none' }}
            >
              {i === 0 ? 'A' : 'B'}
            </text>
          ))}
        </g>
      );
    }

    if (def.kind === 'bin' && faces.length) {
      return (
        <g key={def.id} opacity={opacity}>
          {faces.map((f, i) => {
            const r = halfRect(def.rect, def.normal, f.key);
            return (
              <g key={f.key} data-shelf={def.id} data-face={f.key} aria-label={`${def.name} · ${f.title}`} {...common} onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onPick(def.id, f.key);
                }
              }}>
                <rect x={r[0]} y={r[1]} width={r[2] - r[0]} height={r[3] - r[1]} rx={4} fill={LEVEL_HEX[levels[i]]} stroke="#ffffff" strokeWidth={3} />
                <Label rect={r} text={f.label || f.title} maxSize={22} color={textOn(levels[i])} />
              </g>
            );
          })}
          {(def.extraParts || []).map((p, i) => {
            const fi = faces.findIndex(f => f.key === p.face);
            const face = faces[fi];
            return (
              <g key={`x${i}`} data-shelf={def.id} data-face={p.face} aria-label={`${def.name} · ${face?.title}`} {...common} onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onPick(def.id, p.face);
                }
              }}>
                <rect x={p.rect[0]} y={p.rect[1]} width={p.rect[2] - p.rect[0]} height={p.rect[3] - p.rect[1]} rx={4} fill={LEVEL_HEX[levels[fi] || 'empty']} stroke="#ffffff" strokeWidth={3} />
                <Label rect={p.rect} text={face?.label || def.short} maxSize={18} color={textOn(levels[fi] || 'empty')} />
              </g>
            );
          })}
        </g>
      );
    }

    if (def.kind === 'hang') {
      return (
        <g key={def.id} data-shelf={def.id} aria-label={def.name} opacity={opacity} {...common}>
          <rect x={x1} y={y1 - 14} width={x2 - x1} height={y2 - y1 + 18} fill="transparent" />
          <rect x={x1} y={y1} width={x2 - x1} height={y2 - y1} rx={4} fill={LEVEL_HEX[levels[0]]} />
          <text x={(x1 + x2) / 2} y={y1 - 6} fontSize={16} fontWeight={700} textAnchor="middle" fill="#334155" style={{ fontFamily: FONT, pointerEvents: 'none' }}>
            {def.name.toUpperCase()}
          </text>
        </g>
      );
    }

    return (
      <g key={def.id} data-shelf={def.id} aria-label={def.name} opacity={opacity} {...common}>
        <rect x={x1} y={y1} width={x2 - x1} height={y2 - y1} rx={5} fill={LEVEL_HEX[levels[0]]} stroke="#ffffff" strokeWidth={3} />
        <Label rect={def.rect} text={def.short} maxSize={def.kind === 'bin' ? 26 : 34} color={textOn(levels[0])} />
      </g>
    );
  });

  const selectionOutline = (() => {
    if (!selected) return null;
    const def = shelfById.get(selected.id);
    if (!def) return null;
    return selectionRects(def, selected.side).map((r, i) => (
      <rect
        key={i}
        className="shelf2d-sel"
        x={r[0] - 6}
        y={r[1] - 6}
        width={r[2] - r[0] + 12}
        height={r[3] - r[1] + 12}
        rx={8}
        fill="none"
        stroke={RED}
        strokeWidth={7}
        pointerEvents="none"
      />
    ));
  })();

  const decor = STORE_DECOR.map(d => {
    if (d.rect) {
      const [x1, y1, x2, y2] = d.rect;
      const w = x2 - x1;
      const h = y2 - y1;
      if (d.kind === 'counter')
        return (
          <g key={d.id} pointerEvents="none">
            <rect x={x1} y={y1} width={w} height={h} rx={18} fill="#f3eee6" stroke={RED} strokeWidth={3} />
            <text x={x1 + w / 2} textAnchor="middle" fill={RED} fontWeight={800} fontSize={30} style={{ fontFamily: FONT }}>
              {['BÀN', 'TÍNH', 'TIỀN'].map((t, i) => (
                <tspan key={t} x={x1 + w / 2} y={y1 + h / 2 - 34 + i * 36}>
                  {t}
                </tspan>
              ))}
            </text>
          </g>
        );
      if (d.kind === 'cabinet')
        return (
          <g key={d.id} pointerEvents="none">
            <rect x={x1} y={y1} width={w} height={h} rx={3} fill="#e9ebee" stroke="#b8bec6" strokeWidth={2} />
            <Label rect={d.rect} text={d.label || ''} maxSize={18} color="#334155" weight={700} />
          </g>
        );
      if (d.kind === 'altar')
        return (
          <g key={d.id} pointerEvents="none">
            <rect x={x1} y={y1} width={w} height={h} rx={22} fill="#fde8e6" stroke={RED} strokeWidth={2} />
            <Label rect={d.rect} text={d.label || ''} maxSize={18} color={RED} weight={700} />
          </g>
        );
      if (d.kind === 'bikebar') return <rect key={d.id} x={x1} y={y1} width={w} height={h} fill="#2b2f36" pointerEvents="none" />;
      return null;
    }
    if (!d.point) return null;
    const [x, y] = d.point;
    if (d.kind === 'stool') return <circle key={d.id} cx={x} cy={y} r={14} fill={RED} pointerEvents="none" />;
    if (d.kind === 'mirror') return <rect key={d.id} x={x - 42} y={y - 4} width={84} height={8} rx={2} fill={RED} pointerEvents="none" />;
    if (d.kind === 'speaker')
      return (
        <polygon
          key={d.id}
          points={[0, 1, 2, 3, 4].map(i => `${x + 22 * Math.sin((i * 2 * Math.PI) / 5)},${y - 22 * Math.cos((i * 2 * Math.PI) / 5)}`).join(' ')}
          fill="#fff"
          stroke={RED}
          strokeWidth={2}
          pointerEvents="none"
        />
      );
    return null;
  });

  const [fx1, fy1, fx2, fy2] = STORE_FLOOR.rect;
  const [yx1, yy1, yx2, yy2] = STORE_YARD.rect;

  return (
    <svg
      ref={svgRef}
      className="block h-full w-full select-none"
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ touchAction: fixed ? 'manipulation' : 'none' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={e => e.pointerType === 'mouse' && onHover(null, 0, 0)}
      role="img"
      aria-label="Sơ đồ 2D các kệ trong cửa hàng"
    >
      <style>{`
        .shelf2d-sel { animation: shelf2dPulse 1.1s ease-in-out infinite; }
        @keyframes shelf2dPulse { 0%,100% { stroke-opacity: 1 } 50% { stroke-opacity: .35 } }
        @media (prefers-reduced-motion: reduce) { .shelf2d-sel { animation: none } }
        [data-shelf]:focus-visible rect { stroke: ${RED}; stroke-width: 5px; }
      `}</style>
      <rect x={yx1} y={yy1} width={yx2 - yx1} height={yy2 - yy1} fill="#e2e5e9" />
      <text x={(yx1 + yx2) / 2} y={(yy1 + yy2) / 2} fontSize={64} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill={RED} opacity={0.75} style={{ fontFamily: FONT, pointerEvents: 'none' }}>
        {STORE_YARD.label}
      </text>
      <rect x={fx1} y={fy1} width={fx2 - fx1} height={fy2 - fy1} fill="#f7f8f9" />
      {STORE_WALLS.map(([x1, y1, x2, y2, h], i) => (
        <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#9aa3ad" strokeWidth={h > 2 ? 7 : 4} strokeLinecap="square" />
      ))}
      {decor}
      {shelfShapes}
      {selectionOutline}
    </svg>
  );
}
