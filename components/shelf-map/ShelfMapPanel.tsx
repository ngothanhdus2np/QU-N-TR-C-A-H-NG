import React, { useMemo, useState } from 'react';
import { ArrowLeft, Image as ImageIcon, Search } from 'lucide-react';
import { shelfFaces, type ShelfDef } from '../../constants/shelfLayout';
import {
  SHELF_STOCK_RULES,
  ShelfInventory,
  ShelfModelEntry,
  ShelfSideInventory,
  SideKey,
  StockStatus,
  StoreShelfInventory,
  normalizeVi,
  storeTotals,
} from '../../src/lib/shelfMap';
import { LEVEL_HEX } from './shelfMapColors';

function kindLabel(shelf: ShelfDef): string {
  switch (shelf.kind) {
    case 'gondola':
      return 'Kệ đôi · 2 mặt';
    case 'wall':
      return shelf.id.startsWith('KT') ? 'Kệ tường · 1 mặt' : 'Kệ 1 mặt';
    case 'hang':
      return 'Kệ treo';
    case 'bin':
      return shelfFaces(shelf).length ? 'Khu đổ đống · 2 nửa' : 'Khu đổ đống';
    default:
      return 'Tủ trưng bày';
  }
}

/** Tên + mô tả của một mặt; X = hàng ghi kệ nhưng chưa ghi mặt */
function faceInfo(shelf: ShelfDef, key: SideKey): { title: string; hint: string } {
  const face = shelfFaces(shelf).find(f => f.key === key);
  if (face) return { title: face.title, hint: face.hint };
  return { title: 'Chưa ghi mặt', hint: `ghi ${shelf.id}-A hoặc ${shelf.id}-B` };
}

/** " · Mặt A" / " · Dép nam" sau tên khu, rỗng với khu một mặt */
function faceSuffix(shelf: ShelfDef, key: SideKey): string {
  return shelfFaces(shelf).length && key !== 'X' ? ` · ${faceInfo(shelf, key).title}` : '';
}

const CHIP_CLASS: Record<StockStatus | 'qty', string> = {
  ok: 'bg-emerald-50 text-emerald-700',
  warn: 'bg-amber-50 text-amber-700',
  bad: 'bg-red-50 text-red-700',
  out: 'bg-slate-100 text-slate-500',
  qty: 'bg-sky-50 text-sky-700',
};

const nf = (n: number) => n.toLocaleString('vi-VN');
const pct = (x: number) => `${Math.round(x * 100)}%`;

interface PanelProps {
  inventory: StoreShelfInventory;
  shelves: ShelfDef[];
  selected: { id: string; side: SideKey } | null;
  onSelect: (id: string, side: SideKey) => void;
  onBack: () => void;
  isDataReady: boolean;
  /** true = hàng xếp theo nhóm gán vào kệ (Cài đặt › Kệ hàng), không phải cột Vị trí; dùng trong popup */
  byGroup?: boolean;
}

export default function ShelfMapPanel(props: PanelProps) {
  if (props.selected) {
    const inv = props.inventory.shelves[props.selected.id];
    if (inv) return <ShelfDetail inv={inv} side={props.selected.side} onSide={s => props.onSelect(inv.shelf.id, s)} onBack={props.onBack} byGroup={props.byGroup} />;
  }
  return <Overview {...props} />;
}

/* ───────────── Tổng quan ───────────── */

function Overview({ inventory, shelves, onSelect, isDataReady }: PanelProps) {
  const [query, setQuery] = useState('');
  const totals = useMemo(() => storeTotals(inventory), [inventory]);

  const worst = useMemo(() => {
    const rows: { shelf: ShelfDef; side: SideKey; data: ShelfSideInventory }[] = [];
    for (const shelf of shelves) {
      if (shelf.qtyOnly) continue;
      const inv = inventory.shelves[shelf.id];
      for (const [key, data] of Object.entries(inv?.sides || {}) as [SideKey, ShelfSideInventory][]) {
        if (data.summary.need > 0) rows.push({ shelf, side: key, data });
      }
    }
    return rows.sort((a, b) => b.data.summary.need - a.data.summary.need || a.data.summary.ratio - b.data.summary.ratio).slice(0, 8);
  }, [inventory, shelves]);

  const matches = useMemo(() => {
    const q = normalizeVi(query);
    if (q.length < 2) return [];
    const out: { shelf: ShelfDef; side: SideKey; model: ShelfModelEntry }[] = [];
    for (const shelf of shelves) {
      const inv = inventory.shelves[shelf.id];
      for (const [key, data] of Object.entries(inv?.sides || {}) as [SideKey, ShelfSideInventory][]) {
        for (const model of data.models) {
          const hay = normalizeVi(`${model.code} ${model.name} ${model.colors.flatMap(c => c.skus).join(' ')}`);
          if (hay.includes(q)) out.push({ shelf, side: key, model });
          if (out.length >= 12) return out;
        }
      }
    }
    return out;
  }, [query, inventory, shelves]);

  const unrecognized = Object.entries(inventory.unrecognized).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-5">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Toàn cửa hàng</p>
        <h2 className="text-xl font-bold text-slate-900">Sơ đồ kệ</h2>
        <p className="text-sm text-slate-500">Chạm vào một kệ để xem từng mẫu và số đôi theo màu.</p>
      </div>

      <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 focus-within:border-slate-400">
        <Search size={16} className="text-slate-400" aria-hidden />
        <input
          id="shelf-map-search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Tìm mã hoặc tên mẫu để biết nằm kệ nào"
          className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
        />
      </label>
      {matches.length > 0 && (
        <div className="space-y-1.5">
          {matches.map(m => (
            <button
              key={`${m.shelf.id}-${m.side}-${m.model.key}`}
              type="button"
              onClick={() => onSelect(m.shelf.id, m.side)}
              className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-slate-50"
            >
              <span className="min-w-0">
                <span className="font-mono text-sm font-semibold">{m.model.code}</span>
                <span className="block truncate text-xs text-slate-500">{m.model.name}</span>
              </span>
              <span className="shrink-0 text-xs font-semibold text-slate-700">
                {m.shelf.name}
                {faceSuffix(m.shelf, m.side)}
              </span>
            </button>
          ))}
        </div>
      )}
      {query.trim().length >= 2 && matches.length === 0 && <p className="text-sm text-slate-500">Không thấy mẫu nào có vị trí khớp "{query}".</p>}

      <div className="grid grid-cols-2 gap-2">
        <Stat value={nf(totals.models)} label="Mẫu đang bày" />
        <Stat value={nf(totals.pairs)} label="Tổng số đôi" />
        <Stat value={pct(totals.ratio)} label={`Mã còn đủ size (${totals.ok}/${totals.ma})`} />
        <Stat value={nf(totals.need)} label="Mã cần nhập (lẻ size + hết)" danger />
      </div>

      {isDataReady && inventory.placed === 0 && (
        <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Chưa có mã hàng nào ghi vị trí kệ, nên sơ đồ đang trống. Ghi cột <b>Vị trí</b> cho hàng hoá theo dạng <b>K5-A</b>, rồi mở lại trang này.
        </div>
      )}

      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Cách đọc màu</h3>
        <ul className="space-y-1.5 text-sm text-slate-700">
          <LegendRow color={LEVEL_HEX.ok} text={`Đủ size: mã còn ${SHELF_STOCK_RULES.fullMin}–5 đôi`} />
          <LegendRow color={LEVEL_HEX.warn} text={`Cảnh báo: còn ${SHELF_STOCK_RULES.warnAt} đôi`} />
          <LegendRow color={LEVEL_HEX.bad} text="Lẻ size: còn 1–2 đôi, cần nhập" />
          <LegendRow color={LEVEL_HEX.qty} text="Chỉ đếm số lượng: vớ, phụ kiện, đổ đống" />
          <LegendRow color={LEVEL_HEX.empty} text="Chưa có hàng ghi vị trí" />
        </ul>
        <p className="mt-2 text-xs text-slate-500">
          Nắp kệ tô theo từng mặt: xanh khi từ {pct(SHELF_STOCK_RULES.sideOkRatio)} số mã trở lên đủ size, vàng khi{' '}
          {pct(SHELF_STOCK_RULES.sideWarnRatio)}–{pct(SHELF_STOCK_RULES.sideOkRatio)}, đỏ khi thấp hơn.
        </p>
      </section>

      {worst.length > 0 && (
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Mặt kệ cần nhập nhiều nhất</h3>
          <div className="space-y-1.5">
            {worst.map(r => (
              <button
                key={`${r.shelf.id}-${r.side}`}
                type="button"
                onClick={() => onSelect(r.shelf.id, r.side)}
                className="grid w-full grid-cols-[10px_1fr_auto] items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-slate-50"
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: LEVEL_HEX[r.data.summary.level] }} />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-800">
                    {r.shelf.name}
                    {faceSuffix(r.shelf, r.side)}
                  </span>
                  <span className="block truncate text-xs text-slate-500">{groupsOf(r.data).join(', ')}</span>
                </span>
                <span className="text-xs font-semibold tabular-nums text-red-600">{r.data.summary.need} mã</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
        <p>
          <b className="text-slate-800">{nf(inventory.placed)}</b> mã đã lên sơ đồ ·{' '}
          <b className="text-slate-800">{nf(inventory.unassigned)}</b> mã đang bán chưa ghi vị trí.
        </p>
        {unrecognized.length > 0 && (
          <div>
            <p className="font-medium text-red-700">Vị trí không khớp kệ nào ({unrecognized.reduce((a, [, n]) => a + n, 0)} mã):</p>
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {unrecognized.slice(0, 10).map(([raw, n]) => (
                <li key={raw} className="rounded bg-white px-2 py-0.5 text-xs text-slate-700 ring-1 ring-slate-200">
                  {raw} <span className="text-slate-400">×{n}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-slate-500">
          Cách ghi vị trí: <b>K5-A</b> / <b>K5-B</b> (kệ đôi số 5, mặt trái/phải), <b>KT5</b> (kệ tường), <b>T1</b> (kệ treo), <b>DD1</b> (đổ đống nam) / <b>DD2</b> (đổ đống nữ), <b>TU3</b> (tủ).
          Ghi trên KiotViet rồi nhập lại file hàng hoá, hoặc sửa trực tiếp ở Hàng hoá. Biến thể trống vị trí sẽ lấy vị trí của hàng cha.
        </p>
      </section>
    </div>
  );
}

/* ───────────── Chi tiết kệ ───────────── */

function ShelfDetail({ inv, side, onSide, onBack, byGroup }: { inv: ShelfInventory; side: SideKey; onSide: (s: SideKey) => void; onBack: () => void; byGroup?: boolean }) {
  const [showSoldOut, setShowSoldOut] = useState(false);
  const shelf = inv.shelf;
  let sideKeys = (Object.keys(inv.sides) as SideKey[]).filter(k => inv.sides[k]);
  if (byGroup && sideKeys.some(k => inv.sides[k]!.models.length)) sideKeys = sideKeys.filter(k => inv.sides[k]!.models.length);
  const info = (k: SideKey) => (byGroup && k === 'X' ? { title: 'Cả kệ', hint: 'nhóm gán cho cả hai mặt' } : faceInfo(shelf, k));
  const activeKey: SideKey = sideKeys.includes(side) ? side : sideKeys[0];
  const data = inv.sides[activeKey];
  const allGroups = Array.from(new Set(Object.values(inv.sides).flatMap(s => (s ? groupsOf(s) : []))));
  const models = (data?.models || []).filter(m => showSoldOut || m.total > 0);
  const hidden = (data?.models.length || 0) - models.length;
  const qtyOnly = !!shelf.qtyOnly;
  const activeFace = shelfFaces(shelf).find(f => f.key === activeKey);
  const legend = activeFace?.legendGroups?.length ? activeFace.legendGroups : shelf.legendGroups;
  const merged = shelf.extraParts?.some(p => p.face === activeKey);

  return (
    <div className="space-y-4">
      {!byGroup && (
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-slate-800">
          <ArrowLeft size={15} /> Toàn cửa hàng
        </button>
      )}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{kindLabel(shelf)}</p>
        <h2 className="text-xl font-bold text-slate-900">{shelf.name}</h2>
        <p className="text-sm text-slate-500">
          {allGroups.length ? allGroups.join(' · ') : legend.length ? `Theo sơ đồ: ${legend.join(' · ')}` : 'Chưa có nhóm hàng'}
        </p>
      </div>
      {shelf.warn && <div className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">{shelf.warn}</div>}

      {sideKeys.length > 1 && (
        <div className="flex gap-1.5" role="tablist">
          {sideKeys.map(k => {
            const s = inv.sides[k]!;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={k === activeKey}
                onClick={() => onSide(k)}
                className={`flex-1 rounded-lg border px-2.5 py-2 text-left ${k === activeKey ? 'border-slate-800 bg-slate-50' : 'border-slate-200 hover:bg-slate-50'}`}
              >
                <span className="block text-[11px] text-slate-500">{info(k).hint}</span>
                <span className="text-sm font-bold text-slate-800">{info(k).title}</span>
                <span className="ml-1 text-xs font-semibold" style={{ color: s.models.length ? LEVEL_HEX[s.summary.level] : '#94a3b8' }}>
                  {s.models.length ? (qtyOnly ? `${nf(s.summary.pairs)} cái` : `${pct(s.summary.ratio)} đủ`) : 'trống'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {merged && activeFace && (
        <p className="rounded-lg bg-sky-50 p-2.5 text-xs text-sky-800">
          Danh sách gộp chung hai chỗ: {activeFace.hint}. Ghi vị trí <b>{shelf.id}-{activeKey}</b> cho hàng ở cả hai chỗ.
        </p>
      )}

      {!data || !data.models.length ? (
        <p className="text-sm text-slate-500">
          {byGroup
            ? 'Kệ này chưa có nhóm hàng nào được gán (Cài đặt › Kệ hàng), hoặc các nhóm đã gán chưa có hàng đang bán.'
            : null}
          {byGroup ? null : <>Chưa có mã nào ghi vị trí {shelfFaces(shelf).length && activeKey !== 'X' ? `${shelf.id}-${activeKey}` : shelf.id}. Khi bạn ghi vị trí cho hàng hoá, mẫu sẽ hiện ở đây.</>}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Stat value={nf(data.summary.models)} label="Mẫu" />
            <Stat value={nf(data.summary.pairs)} label={qtyOnly ? 'Tổng số lượng' : 'Tổng số đôi'} />
          </div>
          {qtyOnly ? (
            <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">Khu này chỉ đếm số lượng, không xét đủ size.</p>
          ) : (
            <StatusBar data={data} />
          )}
          {data.summary.soldOutModels > 0 && (
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input id="shelf-map-soldout" type="checkbox" checked={showSoldOut} onChange={e => setShowSoldOut(e.target.checked)} />
              Hiện cả {data.summary.soldOutModels} mẫu đã hết hẳn
            </label>
          )}
          <div className={byGroup ? 'grid grid-cols-2 gap-3' : 'space-y-2.5'}>
            {models.map(m =>
              byGroup ? <ModelTile key={m.key} model={m} qtyOnly={qtyOnly} /> : <ModelCard key={m.key} model={m} qtyOnly={qtyOnly} />
            )}
            {hidden > 0 && !showSoldOut && <p className="col-span-full text-xs text-slate-400">Đang ẩn {hidden} mẫu đã hết hẳn.</p>}
          </div>
        </>
      )}
    </div>
  );
}

/** Tình trạng chung của cả mã: hết → xám, có màu lẻ size → đỏ, có màu còn ít → vàng, còn lại xanh. */
function modelStatus(model: ShelfModelEntry): StockStatus {
  if (model.total <= 0) return 'out';
  if (model.colors.some(c => c.status === 'bad')) return 'bad';
  if (model.colors.some(c => c.status === 'warn')) return 'warn';
  return 'ok';
}

/** Thẻ vuông có ảnh to — cùng kiểu thẻ ở trang Hàng hóa (lưới). */
function ModelTile({ model, qtyOnly }: { model: ShelfModelEntry; qtyOnly: boolean }) {
  const st = qtyOnly ? 'qty' : modelStatus(model);
  const sizes = model.colors
    .filter(c => c.sizes.length)
    .map(c => `${c.label === '—' ? '' : c.label + ': '}${c.sizes.filter(s => s.qty > 0).map(s => s.label).join(' ') || 'hết'}`)
    .join(' · ');
  return (
    <div className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm transition-all hover:border-slate-200 hover:shadow-md">
      <div className="relative flex aspect-square w-full shrink-0 items-center justify-center overflow-hidden bg-slate-100/60">
        {model.image ? (
          <img src={model.image} alt={model.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
        ) : (
          <ImageIcon className="h-10 w-10 text-slate-300" strokeWidth={1} aria-hidden="true" />
        )}
        <span className={`absolute bottom-2 right-2 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums shadow-sm ring-1 ring-white/70 ${CHIP_CLASS[st]}`}>
          {nf(model.total)} {qtyOnly ? 'cái' : 'đôi'}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-2.5 py-2">
        <p className="line-clamp-2 text-center text-xs leading-tight text-slate-800" title={model.name}>
          {model.name}
        </p>
        <span className="text-center text-[11px] tabular-nums text-slate-400">{model.code}</span>
        <div className="mt-auto flex flex-wrap justify-center gap-1 pt-0.5">
          {model.colors.map(c => (
            <span
              key={c.key}
              title={[c.skus.join(', '), c.sizes.length ? `Size: ${c.sizes.map(x => `${x.label} (${x.qty})`).join(', ')}` : ''].filter(Boolean).join('\n')}
              className={`inline-flex items-center gap-1 rounded-full py-0.5 pl-1.5 pr-2 text-[11px] tabular-nums ${CHIP_CLASS[qtyOnly ? 'qty' : c.status]}`}
            >
              <i className="h-2 w-2 rounded-full ring-1 ring-black/15" style={{ background: c.hex }} />
              {c.label === '—' ? 'Tồn' : c.label}
              <b>{c.qty}</b>
            </span>
          ))}
        </div>
        {sizes && <p className="text-center text-[10.5px] leading-snug text-slate-500">{sizes}</p>}
      </div>
    </div>
  );
}

function ModelCard({ model, qtyOnly, soft }: { model: ShelfModelEntry; qtyOnly: boolean; soft?: boolean }) {
  return (
    <div className={`flex gap-3 ${soft ? 'rounded-[14px] bg-slate-50 px-3 py-3' : 'rounded-lg border border-slate-200 px-3 py-2.5'}`}>
      <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100">
        {model.image ? (
          <img src={model.image} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <ImageIcon className="h-5 w-5 text-slate-300" aria-hidden="true" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className={`text-sm font-semibold text-slate-900 ${soft ? 'tabular-nums' : 'font-mono'}`}>{model.code}</span>
          <span className="min-w-0 flex-1 truncate text-xs text-slate-500" title={model.name}>
            {model.name}
          </span>
          <span className="text-xs font-semibold tabular-nums text-slate-700">
            {nf(model.total)} {qtyOnly ? 'cái' : 'đôi'}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {model.colors.map(c => (
            <span
              key={c.key}
              title={[c.skus.join(', '), c.sizes.length ? `Size: ${c.sizes.map(s => `${s.label} (${s.qty})`).join(', ')}` : ''].filter(Boolean).join('\n')}
              className={`inline-flex items-center gap-1.5 py-0.5 pl-1.5 pr-2 text-xs tabular-nums ${soft ? 'rounded-full' : 'rounded-md'} ${CHIP_CLASS[qtyOnly ? 'qty' : c.status]}`}
            >
              <i className="h-2.5 w-2.5 rounded-full ring-1 ring-black/15" style={{ background: c.hex }} />
              {c.label === '—' ? 'Tồn' : c.label}
              <b>{c.qty}</b>
            </span>
          ))}
        </div>
        {model.colors.some(c => c.sizes.length > 0) && (
          <p className="mt-1.5 text-[11px] text-slate-500">
            {model.colors
              .filter(c => c.sizes.length)
              .map(c => `${c.label === '—' ? '' : c.label + ': '}${c.sizes.filter(s => s.qty > 0).map(s => s.label).join(' ') || 'hết'}`)
              .join(' · ')}
          </p>
        )}
      </div>
    </div>
  );
}

function StatusBar({ data }: { data: ShelfSideInventory }) {
  const s = data.summary;
  const segs: [StockStatus, string, string][] = [
    ['ok', 'Đủ', LEVEL_HEX.ok],
    ['warn', 'Còn 3', LEVEL_HEX.warn],
    ['bad', 'Lẻ size', LEVEL_HEX.bad],
    ['out', 'Hết', '#94a3b8'],
  ];
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
        {segs.map(([k, , color]) => (s[k] ? <i key={k} style={{ width: `${(s[k] / s.ma) * 100}%`, background: color }} /> : null))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
        {segs.map(([k, label, color]) => (
          <span key={k} className="inline-flex items-center gap-1 tabular-nums">
            <em className="inline-block h-2 w-2 rounded-sm" style={{ background: color }} />
            {label} {s[k]}
          </span>
        ))}
      </div>
    </div>
  );
}

function Stat({ value, label, danger }: { value: string; label: string; danger?: boolean }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2.5">
      <b className={`block text-xl font-bold tabular-nums ${danger ? 'text-red-600' : 'text-slate-900'}`}>{value}</b>
      <span className="text-xs text-slate-500">{label}</span>
    </div>
  );
}

function LegendRow({ color, text }: { color: string; text: string }) {
  return (
    <li className="flex items-center gap-2.5">
      <span className="h-3.5 w-3.5 shrink-0 rounded" style={{ background: color }} />
      {text}
    </li>
  );
}

function groupsOf(side: ShelfSideInventory): string[] {
  return Array.from(new Set(side.models.map(m => m.group).filter(Boolean)));
}
