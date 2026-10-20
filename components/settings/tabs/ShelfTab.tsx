import React, { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { POSProduct, ShelfAssignments, ShelfFace } from '../../../types';
import {
  buildInventoryModels,
  leafOfPath,
  pathParts,
  resolveShelf,
  shelfLabel,
} from '../../../src/lib/inventoryMetrics';
import { SPECIAL_SHELF_NUMBERS, isSpecialShelfNumber } from '../../../constants/shelfLayout';
import { useToast } from '../../ui/Toast';

/**
 * Cài đặt › Kệ hàng — gán NHÓM HÀNG vào kệ (không sửa từng hàng hóa). Sơ đồ kệ ở màn Tồn kho vẽ
 * theo bảng này. Gán nhóm cha thì nhóm con theo, trừ nhóm con gán riêng. Lưu ở system_configs
 * (`shelf_assignments`, có ghi nhật ký).
 */

interface ShelfTabProps {
  products: POSProduct[];
  assignments?: ShelfAssignments;
  onSave: (next: ShelfAssignments) => Promise<void> | void;
}

interface GroupNode {
  path: string;
  name: string;
  depth: number;
  parentLabel: string;
  /** Số mã đang bày (còn hàng) trong nhóm và các nhóm con. */
  displayed: number;
  isLeaf: boolean;
}

const FACE_LABEL: Record<ShelfFace, string> = { both: 'Cả kệ', front: 'Mặt trước', back: 'Mặt sau' };
const MAX_SHELVES = 200;

const buildGroupNodes = (products: POSProduct[]): GroupNode[] => {
  const counts = new Map<string, number>();
  const all = new Set<string>();
  const parents = new Set<string>();
  for (const m of buildInventoryModels(products)) {
    const parts = pathParts(m.groupPath);
    for (let len = 1; len <= parts.length; len++) {
      const key = parts.slice(0, len).join('>>');
      all.add(key);
      if (len < parts.length) parents.add(key);
      if (m.stock > 0) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return Array.from(all)
    .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }))
    .map(path => {
      const parts = pathParts(path);
      return {
        path,
        name: parts[parts.length - 1],
        depth: parts.length - 1,
        parentLabel: parts.slice(0, -1).join(' › '),
        displayed: counts.get(path) ?? 0,
        isLeaf: !parents.has(path),
      };
    });
};

const ShelfTab: React.FC<ShelfTabProps> = ({ products, assignments, onSave }) => {
  const { showToast } = useToast();
  const [shelfCount, setShelfCount] = useState(assignments?.shelfCount || 32);
  const [groups, setGroups] = useState<ShelfAssignments['groups']>(assignments?.groups || {});
  const [filter, setFilter] = useState<'all' | 'unassigned'>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkShelf, setBulkShelf] = useState(1);
  const [saving, setSaving] = useState(false);

  // Dữ liệu tải về sau (đồng bộ) → nạp lại nếu người dùng chưa sửa gì.
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (dirty) return;
    setShelfCount(assignments?.shelfCount || 32);
    setGroups(assignments?.groups || {});
  }, [assignments, dirty]);

  const nodes = useMemo(() => buildGroupNodes(products), [products]);
  const current: ShelfAssignments = useMemo(() => ({ shelfCount, groups }), [shelfCount, groups]);

  const unassignedLeaves = useMemo(
    () => nodes.filter(n => n.isLeaf && n.displayed > 0 && !resolveShelf(n.path, current)),
    [nodes, current]
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = filter === 'unassigned' ? unassignedLeaves : nodes;
    if (q) list = list.filter(n => n.path.toLowerCase().includes(q));
    return list;
  }, [nodes, unassignedLeaves, filter, query]);

  const byShelf = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const n of nodes) {
      if (!n.isLeaf || n.displayed === 0) continue;
      const hit = resolveShelf(n.path, current);
      if (!hit) continue;
      const face = hit.face !== 'both' ? ` (${FACE_LABEL[hit.face].toLowerCase()})` : '';
      map.set(hit.shelf, [...(map.get(hit.shelf) ?? []), `${n.name}${face}`]);
    }
    return map;
  }, [nodes, current]);

  const emptyShelves = useMemo(() => {
    const out: number[] = [];
    for (let s = 1; s <= shelfCount; s++) if (!byShelf.has(s)) out.push(s);
    return out;
  }, [byShelf, shelfCount]);

  const setAssignment = (path: string, shelf: number, face?: ShelfFace) => {
    setDirty(true);
    setGroups(prev => {
      const next = { ...prev };
      if (shelf > 0) next[path] = { shelf, face: face ?? prev[path]?.face ?? 'both' };
      else delete next[path];
      return next;
    });
  };

  const toggleSelected = (path: string) =>
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  const applyBulk = () => {
    if (selected.size === 0) return;
    setDirty(true);
    setGroups(prev => {
      const next = { ...prev };
      selected.forEach(path => (next[path] = { shelf: bulkShelf, face: prev[path]?.face ?? 'both' }));
      return next;
    });
    setSelected(new Set());
  };

  const save = async () => {
    setSaving(true);
    try {
      // Bỏ gán trỏ tới kệ không còn (vd giảm số kệ).
      const cleaned = Object.fromEntries(Object.entries(groups).filter(([, a]) => a.shelf >= 1 && (a.shelf <= shelfCount || isSpecialShelfNumber(a.shelf))));
      await onSave({ shelfCount, groups: cleaned });
      setGroups(cleaned);
      setDirty(false);
      showToast('Đã lưu cách gán nhóm hàng vào kệ', 'success');
    } catch {
      showToast('Không lưu được — thử lại sau', 'error');
    } finally {
      setSaving(false);
    }
  };

  const shelfOptions = [
    ...Array.from({ length: shelfCount }, (_, i) => i + 1),
    ...SPECIAL_SHELF_NUMBERS.map(x => x.number).filter(n => n > shelfCount),
  ];

  return (
    <div className="flex flex-col gap-4">
      <section id="shelves-assign" className="rounded-2xl border border-slate-200 bg-white p-4 md:p-5">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-base font-semibold text-slate-900">Gán nhóm hàng vào kệ</h2>
          <p className="m-0 text-sm text-slate-500">
            Sơ đồ kệ ở màn Tồn kho vẽ theo bảng này — không cần sửa từng hàng hóa. Gán nhóm cha (vd "DÉP NỮ") thì các nhóm con
            đi theo, trừ nhóm con bạn gán riêng.
          </p>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            Cửa hàng có
            <input
              type="number"
              min={1}
              max={MAX_SHELVES}
              value={shelfCount}
              onChange={e => {
                setDirty(true);
                setShelfCount(Math.min(MAX_SHELVES, Math.max(1, Number(e.target.value) || 1)));
              }}
              className="h-10 w-20 rounded-xl border border-slate-300 px-2 text-center text-sm"
              aria-label="Số kệ của cửa hàng"
            />
            kệ
          </label>
          <div role="group" aria-label="Lọc nhóm hàng" className="flex gap-1 rounded-full bg-slate-100 p-1">
            {(
              [
                ['all', `Tất cả ${nodes.length}`],
                ['unassigned', `Chưa gán ${unassignedLeaves.length}`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={`h-9 rounded-full px-3.5 text-[13px] font-semibold ${filter === key ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="flex h-10 min-w-[200px] flex-1 items-center gap-2 rounded-full border border-slate-300 bg-white px-3.5 text-slate-500">
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">Tìm nhóm hàng</span>
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Tìm nhóm hàng…"
              className="min-w-0 flex-1 border-none bg-transparent text-sm text-slate-800 outline-none"
            />
          </label>
        </div>

        {selected.size > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-indigo-50 px-3 py-2.5 text-sm text-indigo-800">
            <span className="min-w-[180px] flex-1">
              <strong>Đã chọn {selected.size} nhóm</strong> — gán cùng lúc vào một kệ
            </span>
            <label className="flex items-center gap-2">
              Kệ
              <select
                value={bulkShelf}
                onChange={e => setBulkShelf(Number(e.target.value))}
                className="h-10 rounded-xl border border-indigo-200 bg-white px-2 text-sm text-slate-800"
                aria-label="Kệ cho các nhóm đã chọn"
              >
                {shelfOptions.map(s => (
                  <option key={s} value={s}>
                    {shelfLabel(s)}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" onClick={applyBulk} className="h-10 rounded-full bg-slate-900 px-4 text-sm font-semibold text-white">
              Gán
            </button>
            <button type="button" onClick={() => setSelected(new Set())} className="h-10 rounded-full px-3 text-sm font-medium text-indigo-700">
              Bỏ chọn
            </button>
          </div>
        )}

        <div className="mt-3 max-h-[60vh] overflow-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[620px] border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="w-10 px-3 py-2.5">
                  <span className="sr-only">Chọn</span>
                </th>
                <th className="px-3 py-2.5 font-semibold">Nhóm hàng</th>
                <th className="px-3 py-2.5 text-right font-semibold">Mã đang bày</th>
                <th className="px-3 py-2.5 font-semibold">Kệ</th>
                <th className="px-3 py-2.5 font-semibold">
                  Mặt kệ <span className="font-normal">(không bắt buộc)</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                    {filter === 'unassigned' ? 'Mọi nhóm đang bày đều đã có kệ.' : 'Không có nhóm hàng nào khớp.'}
                  </td>
                </tr>
              )}
              {visible.map(node => {
                const own = groups[node.path];
                const effective = resolveShelf(node.path, current);
                const inherited = !own && effective;
                const unassigned = !effective && node.displayed > 0 && node.isLeaf;
                return (
                  <tr key={node.path} className={`border-t border-slate-100 ${unassigned ? 'bg-rose-50/40' : ''}`}>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={selected.has(node.path)}
                        onChange={() => toggleSelected(node.path)}
                        aria-label={`Chọn nhóm ${node.name}`}
                        className="h-[18px] w-[18px] accent-slate-900"
                      />
                    </td>
                    <td className="px-3 py-2" style={{ paddingLeft: filter === 'all' && !query ? 12 + node.depth * 18 : 12 }}>
                      {(filter !== 'all' || query) && node.parentLabel && (
                        <span className="text-xs text-slate-400">{node.parentLabel} › </span>
                      )}
                      <span className={node.depth === 0 ? 'font-semibold text-slate-900' : 'font-medium text-slate-800'}>{node.name}</span>
                      {inherited && effective && (
                        <div className="text-xs text-slate-500">
                          theo nhóm cha {leafOfPath(effective.from)} → {shelfLabel(effective.shelf)}
                        </div>
                      )}
                      {unassigned && <div className="text-xs text-rose-700">Chưa gán kệ — đang ở ô "Chưa gán" trên sơ đồ</div>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-600">{node.displayed}</td>
                    <td className="px-3 py-2">
                      <select
                        value={own?.shelf ?? 0}
                        onChange={e => setAssignment(node.path, Number(e.target.value))}
                        aria-label={`Kệ của nhóm ${node.name}`}
                        className={`h-9 min-w-[130px] rounded-xl border bg-white px-2 text-sm ${unassigned ? 'border-rose-300 text-rose-700' : 'border-slate-300 text-slate-800'}`}
                      >
                        <option value={0}>{inherited ? '— Theo nhóm cha —' : '— Chưa gán —'}</option>
                        {shelfOptions.map(s => (
                          <option key={s} value={s}>
                            {shelfLabel(s)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <select
                        value={own?.face ?? 'both'}
                        disabled={!own}
                        onChange={e => setAssignment(node.path, own?.shelf ?? 0, e.target.value as ShelfFace)}
                        aria-label={`Mặt kệ của nhóm ${node.name}`}
                        className="h-9 min-w-[120px] rounded-xl border border-slate-300 bg-white px-2 text-sm text-slate-800 disabled:opacity-40"
                      >
                        {(Object.keys(FACE_LABEL) as ShelfFace[]).map(f => (
                          <option key={f} value={f}>
                            {FACE_LABEL[f]}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">Lưu cho cả cửa hàng · mỗi lần đổi được ghi vào nhật ký</span>
          <button
            type="button"
            onClick={save}
            disabled={saving || !dirty}
            className="h-11 rounded-full bg-slate-900 px-6 text-sm font-semibold text-white disabled:opacity-40"
          >
            {saving ? 'Đang lưu…' : 'Lưu cách gán'}
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 md:p-5">
        <h2 className="m-0 text-base font-semibold text-slate-900">Xem nhanh theo kệ</h2>
        <p className="m-0 mt-0.5 text-sm text-slate-500">Kệ nào đang chứa nhóm nào</p>
        <div className="mt-3 grid gap-x-6 gap-y-0 md:grid-cols-2">
          {Array.from(byShelf.entries())
            .sort((a, b) => a[0] - b[0])
            .map(([shelf, names]) => (
              <div key={shelf} className="flex gap-3 border-t border-slate-100 py-2 text-sm">
                <span className="w-14 shrink-0 font-semibold tabular-nums text-slate-900">{shelfLabel(shelf)}</span>
                <span className="min-w-0 text-slate-600">{names.join(' · ')}</span>
              </div>
            ))}
          {unassignedLeaves.length > 0 && (
            <div className="flex gap-3 border-t border-slate-100 py-2 text-sm">
              <span className="w-14 shrink-0 font-semibold text-rose-700">Chưa gán</span>
              <span className="min-w-0 text-rose-700">
                {unassignedLeaves
                  .slice(0, 6)
                  .map(n => n.name)
                  .join(' · ')}
                {unassignedLeaves.length > 6 ? ` · +${unassignedLeaves.length - 6} nhóm` : ''}
              </span>
            </div>
          )}
        </div>
        {emptyShelves.length > 0 && byShelf.size > 0 && (
          <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
            {emptyShelves.length > 12
              ? `${emptyShelves.length} kệ chưa có nhóm nào.`
              : `${emptyShelves.map(shelfLabel).join(', ')} chưa có nhóm nào.`}
          </div>
        )}
      </section>
    </div>
  );
};

export default ShelfTab;
