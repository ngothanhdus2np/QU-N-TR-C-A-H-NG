/**
 * Sơ đồ "làn bơi" (SYSTEM-MAP giai đoạn 1): mỗi cột là nơi việc diễn ra, đọc từ trên xuống;
 * bên phải là mô tả, đèn, dữ liệu ghi vào đâu, và chuyện gì xảy ra khi lỗi.
 * Dữ liệu các trang nằm ở systemMapLaneData.ts (tự sinh từ bản thiết kế đã duyệt).
 * Bố cục theo % chiều ngang nên co giãn theo khung, tối đa 960px.
 */
import React, { useId } from 'react';

export interface LaneRow {
  l: number;
  k: 'dev' | 'imac' | 'warn' | 'bad' | 'ok';
  t: string;
  d: string;
  lamp: 'none' | 'new' | 'ok' | 'bad';
  w: string;
  e: string;
  shape?: 'pill' | 'dia';
  side?: [number, 'dev' | 'imac' | 'warn' | 'bad' | 'ok', string, string];
  risk?: boolean;
  rh?: number;
  yes?: string;
  nolink?: boolean;
  lt?: string;
  /** Mã đèn thật trong sổ đăng ký tác vụ → hiện trạng thái sống */
  lampId?: string;
}
export interface LaneSection { title: string; rows: LaneRow[] }
export interface LampView { text: string; color: string }

const LANES = ['Nhân viên', 'Máy bán hàng', 'iMac', 'Kho sổ sách'];
const COL: Record<LaneRow['k'], { bg: string; bd: string; fg: string }> = {
  dev: { bg: '#E1F5EE', bd: '#5DCAA5', fg: '#085041' },
  imac: { bg: '#FAECE7', bd: '#F0997B', fg: '#712B13' },
  warn: { bg: '#FAEEDA', bd: '#EF9F27', fg: '#633806' },
  bad: { bg: '#FEE2E2', bd: '#EF4444', fg: '#7F1D1D' },
  ok: { bg: '#FAECE7', bd: '#F0997B', fg: '#712B13' },
};
const LW = 110, NW = 88, NH = 56, RH = 98, HDR = 44, SEC = 30;
const CW = [210, 110, 200];
const RX = LW * 4;
const CX = [RX, RX + CW[0], RX + CW[0] + CW[1]];
const TW = RX + CW[0] + CW[1] + CW[2];
const pc = (x: number) => `${(x / TW) * 100}%`;

const STATIC_LAMP: Record<LaneRow['lamp'], LampView | null> = {
  none: null,
  new: { text: '○ Chưa có đèn riêng', color: '#475569' },
  ok: { text: '● Bình thường', color: '#166534' },
  bad: { text: '✕ Lỗi tiềm ẩn, chưa có đèn', color: '#991B1B' },
};

type Pt = [number, number];

const SwimlaneDiagram: React.FC<{ sections: LaneSection[]; resolveLamp: (id: string) => LampView }> = ({ sections, resolveLamp }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const els: React.ReactNode[] = [];
  let key = 0;
  let markerN = 0;

  const text = (x: number, y: number, w: number, children: React.ReactNode, color = '#475569', size = 11, bold = false, center = false) => {
    els.push(
      <div key={key++} style={{ position: 'absolute', left: pc(x), top: y, width: pc(w), fontSize: size, lineHeight: '14px', color, fontWeight: bold ? 700 : 400, textAlign: center ? 'center' : 'left' }}>
        {children}
      </div>
    );
  };
  const arrow = (pts: Pt[], color = '#64748b') => {
    const id = `${uid}m${markerN++}`;
    const pad = 6;
    const xs = pts.map(p => p[0]); const ys = pts.map(p => p[1]);
    const x0 = Math.min(...xs) - pad; const y0 = Math.min(...ys) - pad;
    const w = Math.max(...xs) - Math.min(...xs) + 2 * pad; const h = Math.max(...ys) - Math.min(...ys) + 2 * pad;
    const d = 'M ' + pts.map(p => `${p[0] - x0} ${p[1] - y0}`).join(' L ');
    els.push(
      <svg key={key++} width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true"
        style={{ position: 'absolute', left: pc(x0), top: y0, width: pc(w), height: h, overflow: 'visible', fill: 'none', stroke: color, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }}>
        <defs>
          <marker id={id} orient="auto" markerWidth="5" markerHeight="5" refX="2" refY="2" overflow="visible">
            <path d="M0 0 L4 2 L0 4 Z" fill={color} stroke="none" />
          </marker>
        </defs>
        <path d={d} markerEnd={`url(#${id})`} vectorEffect="non-scaling-stroke" />
      </svg>
    );
  };

  // Bố cục dọc
  type Item = { kind: 'sec'; title: string; y: number } | { kind: 'row'; row: LaneRow; y: number; rh: number };
  const items: Item[] = [];
  let y = HDR;
  for (const s of sections) {
    items.push({ kind: 'sec', title: s.title, y });
    y += SEC;
    for (const r of s.rows) {
      const rh = r.rh ?? RH;
      items.push({ kind: 'row', row: r, y, rh });
      y += rh;
    }
  }
  const TH = y;

  // Nền: tiêu đề, vạch làn
  els.push(<div key={key++} style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: HDR, boxSizing: 'border-box', background: '#FEF9E7', borderTop: '2px solid #D4A017', borderBottom: '2px solid #D4A017' }} />);
  LANES.forEach((n, i) => text(i * LW, 13, LW, n, '#0f172a', 13, true, true));
  ['Mô tả bước và đèn', 'Ghi vào đâu', 'Khi lỗi thì sao'].forEach((n, i) => text(CX[i] + 8, 13, CW[i] - 12, n, '#0f172a', 13, true));
  LANES.forEach((_, i) => els.push(
    <div key={key++} style={{ position: 'absolute', left: pc(i * LW), top: HDR, width: pc(LW), height: TH - HDR, boxSizing: 'border-box', borderLeft: '1px solid #E8D48A', background: i % 2 ? '#fcfcfd' : undefined }} />
  ));
  els.push(<div key={key++} style={{ position: 'absolute', left: 'calc(100% - 1px)', top: HDR, width: 1, height: TH - HDR, background: '#E8D48A' }} />);

  let prev: { nx: number; ny: number } | null = null;
  for (const it of items) {
    if (it.kind === 'sec') {
      els.push(
        <div key={key++} style={{ position: 'absolute', left: 0, top: it.y, width: '100%', height: SEC, boxSizing: 'border-box', background: '#f1f5f9', borderTop: '1px solid #cbd5e1', borderBottom: '1px solid #cbd5e1', padding: '6px 12px', fontSize: 12, fontWeight: 700, color: '#334155' }}>
          {it.title}
        </div>
      );
      prev = null;
      continue;
    }
    const { row: r, y: ry, rh } = it;
    const c = COL[r.k];
    const nx = r.l * LW + (LW - NW) / 2;
    const ny = ry + 14;
    if (r.nolink) prev = null;

    els.push(<div key={key++} style={{ position: 'absolute', left: pc(RX), top: ry + rh - 1, width: pc(TW - RX), height: 1, background: '#e2e8f0' }} />);
    text(CX[0] + 8, ry + 10, CW[0] - 14, r.d, '#334155', 12);
    const lamp: LampView | null = r.lampId ? resolveLamp(r.lampId) : STATIC_LAMP[r.lamp];
    if (lamp) text(CX[0] + 8, ry + rh - 36, CW[0] - 14, <b>{lamp.text}{r.lt && !r.lampId ? ` · "${r.lt}"` : ''}</b>, lamp.color, 11);
    text(CX[1] + 8, ry + 10, CW[1] - 12, r.w, '#334155', 12);
    text(CX[2] + 8, ry + 10, CW[2] - 12, r.e, r.risk || /Lỗi|Không/.test(r.e) ? '#991B1B' : '#334155', 12);

    if (r.shape === 'dia') {
      els.push(
        <div key={key++} style={{ position: 'absolute', left: pc(nx), top: ny, width: pc(NW), height: NH }}>
          <svg width="100%" height={NH} viewBox={`0 0 ${NW} ${NH}`} preserveAspectRatio="none" aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0 }}>
            <polygon vectorEffect="non-scaling-stroke" points={`${NW / 2},1 ${NW - 1},${NH / 2} ${NW / 2},${NH - 1} 1,${NH / 2}`} fill={c.bg} stroke={c.bd} strokeWidth={1.5} />
          </svg>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', fontSize: 11, fontWeight: 700, lineHeight: 1.15, padding: '0 14px', color: c.fg }}>{r.t}</div>
        </div>
      );
    } else {
      els.push(
        <div key={key++} style={{ position: 'absolute', left: pc(nx), top: ny, width: pc(NW), height: NH, boxSizing: 'border-box', padding: '4px 6px', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', borderRadius: r.shape === 'pill' ? NH / 2 : 8, background: c.bg, border: `${r.risk ? 2 : 1}px solid ${c.bd}`, color: c.fg, fontSize: 12, fontWeight: 700, lineHeight: 1.25 }}>
          {r.t}
        </div>
      );
    }

    if (r.side) {
      const [sl, sk, st, sw] = r.side;
      const sc = COL[sk];
      const sx = sl * LW + (LW - NW) / 2;
      els.push(
        <div key={key++} style={{ position: 'absolute', left: pc(sx), top: ny, width: pc(NW), height: NH, boxSizing: 'border-box', padding: '4px 6px', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', borderRadius: 8, background: sc.bg, border: `2px solid ${sc.bd}`, color: sc.fg, fontSize: 12, fontWeight: 700, lineHeight: 1.25 }}>
          {st}
        </div>
      );
      const col = sk === 'bad' ? '#EF4444' : '#EF9F27';
      const my = ny + NH / 2;
      if (sl < r.l) { arrow([[nx - 3, my], [sx + NW + 4, my]], col); text(sx + NW + 2, my - 17, 40, sw, '#991B1B', 10); }
      else { arrow([[nx + NW + 3, my], [sx - 4, my]], col); text(nx + NW + 2, my - 17, 40, sw, '#991B1B', 10); }
    }

    if (prev) {
      const cx1 = prev.nx + NW / 2; const cx2 = nx + NW / 2;
      const b = prev.ny + NH + 3; const t = ny - 4; const m = (b + t) / 2;
      arrow(cx1 === cx2 ? [[cx1, b], [cx2, t]] : [[cx1, b], [cx1, m], [cx2, m], [cx2, t]]);
      if (r.yes) text(cx1 + 6, b + 2, 30, r.yes, '#166534', 10);
    }
    prev = { nx, ny };
  }

  return (
    <div style={{ overflowX: 'auto' }}>
      <div style={{ position: 'relative', width: '100%', maxWidth: TW, minWidth: 600, height: TH, borderBottom: '2px solid #D4A017' }}>
        {els}
      </div>
    </div>
  );
};

export default SwimlaneDiagram;
