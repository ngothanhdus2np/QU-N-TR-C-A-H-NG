import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { AppData } from '../../types';
import { GROUP_LABEL, buildSearchIndex, searchIndex, type SearchItem } from '../../src/lib/globalSearch';
import { sendSearchTerm } from '../../src/lib/globalSearchHandoff';

type SearchData = Pick<AppData, 'posProducts' | 'posCustomers' | 'suppliers' | 'employees' | 'posOrders' | 'inventoryTransactions'>;

/**
 * Ô tìm kiếm chung ở thanh trên cùng: trang, hàng hóa, khách hàng, nhà cung cấp, nhân viên, đơn hàng, phiếu nhập.
 * Gõ không dấu vẫn tìm được. Cmd/Ctrl+K để gõ nhanh, mũi tên + Enter để chọn, Esc để đóng.
 */
const GlobalSearch: React.FC<{
  data: SearchData;
  onNavigate: (tab: string) => void;
  /** Trang không còn thanh trên cùng: không hiện ô tìm sẵn, chỉ mở hộp tìm nổi giữa màn hình khi bấm ⌘K / Ctrl+K. */
  floating?: boolean;
}> = ({ data, onNavigate, floating = false }) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const index = useMemo(
    () => buildSearchIndex(data),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.posProducts, data.posCustomers, data.suppliers, data.employees, data.posOrders, data.inventoryTransactions]
  );
  const deferred = useDeferredValue(query);
  const results = useMemo(() => searchIndex(index, deferred), [index, deferred]);

  useEffect(() => setActive(0), [deferred]);

  const close = useCallback(() => {
    setOpen(false);
    setMobile(false);
    inputRef.current?.blur();
  }, []);

  // Cmd/Ctrl+K → gõ ngay
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMobile(window.matchMedia?.('(max-width: 767px)').matches === true);
        setOpen(true);
        setTimeout(() => inputRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Bấm ra ngoài → đóng
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) close();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, close]);

  const choose = (it: SearchItem) => {
    onNavigate(it.tab);
    if (it.handoff) sendSearchTerm(it.handoff.page, it.handoff.term);
    setQuery('');
    close();
  };

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (query) setQuery('');
      else close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(a => Math.min(results.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(a => Math.max(0, a - 1));
    } else if (e.key === 'Enter' && results[active]) {
      e.preventDefault();
      choose(results[active]);
    }
  };

  useEffect(() => {
    if (!open) return;
    document.getElementById(`gs-opt-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const showList = open && query.trim().length > 0;
  let lastGroup = '';

  if (floating) {
    return (
      <div className={open ? 'fixed inset-0 z-modal flex items-start justify-center bg-slate-900/20 px-4 pt-[14vh]' : 'hidden'}>
        <div ref={boxRef} className="w-full max-w-[28rem]">
          <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={onInputKey}
            placeholder="Tìm mọi thứ…  Esc để đóng"
            aria-label="Tìm kiếm trong app"
            role="combobox"
            aria-expanded={showList}
            aria-controls="gs-list-floating"
            autoComplete="off"
            className="h-12 w-full rounded-2xl border border-slate-100 bg-white pl-11 pr-4 text-sm text-slate-800 shadow-2xl outline-none focus:ring-2 focus:ring-indigo-100"
          />
          </div>
          {showList && (
            <div id="gs-list-floating" role="listbox" className="mt-2 max-h-[60vh] overflow-y-auto rounded-2xl border border-slate-100 bg-white p-1.5 shadow-2xl">
              {results.length === 0 ? (
                <p className="px-3 py-4 text-center text-sm text-slate-400">Không tìm thấy “{query.trim()}”</p>
              ) : (
                results.map((it, i) => {
                  const header = it.group !== lastGroup ? GROUP_LABEL[it.group] : null;
                  lastGroup = it.group;
                  return (
                    <React.Fragment key={it.id}>
                      {header && <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{header}</p>}
                      <button
                        type="button"
                        id={`gs-opt-${i}`}
                        role="option"
                        aria-selected={i === active}
                        onMouseEnter={() => setActive(i)}
                        onClick={() => choose(it)}
                        className={`flex w-full flex-col items-start rounded-xl px-3 py-2 text-left transition-colors ${i === active ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
                      >
                        <span className="w-full truncate text-sm font-medium text-slate-800">{it.title}</span>
                        {it.subtitle && <span className="w-full truncate text-xs text-slate-500">{it.subtitle}</span>}
                      </button>
                    </React.Fragment>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={boxRef} className="relative">
      {/* Điện thoại: chỉ biểu tượng kính lúp */}
      {!mobile && (
        <button
          type="button"
          onClick={() => {
            setMobile(true);
            setOpen(true);
            setTimeout(() => inputRef.current?.focus(), 0);
          }}
          aria-label="Tìm kiếm"
          title="Tìm kiếm (Cmd+K)"
          className="rounded-xl p-2.5 text-slate-400 transition-all hover:bg-slate-50 hover:text-slate-700 md:hidden"
        >
          <Search className="h-4 w-4" />
        </button>
      )}
      <div
        className={
          mobile
            ? 'fixed inset-x-0 top-0 z-modal bg-white p-3 shadow-lg md:static md:bg-transparent md:p-0 md:shadow-none'
            : 'hidden md:block'
        }
      >
        <div className="relative md:w-56 md:transition-[width] md:duration-200 md:focus-within:w-80 lg:w-64 lg:focus-within:w-96">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onInputKey}
            placeholder="Tìm mọi thứ…  ⌘K"
            aria-label="Tìm kiếm trong app"
            role="combobox"
            aria-expanded={showList}
            aria-controls="gs-list"
            autoComplete="off"
            className="h-10 w-full rounded-xl border border-slate-100 bg-slate-50 pl-9 pr-9 text-sm text-slate-800 outline-none transition focus:border-indigo-200 focus:bg-white focus:ring-2 focus:ring-indigo-100"
          />
          {(query || mobile) && (
            <button
              type="button"
              onClick={() => (query ? (setQuery(''), inputRef.current?.focus()) : close())}
              aria-label={query ? 'Xóa' : 'Đóng'}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {showList && (
          <div
            id="gs-list"
            role="listbox"
            className="mt-2 max-h-[70vh] overflow-y-auto rounded-2xl border border-slate-100 bg-white p-1.5 shadow-2xl md:absolute md:right-0 md:top-full md:w-[26rem]"
          >
            {results.length === 0 ? (
              <p className="px-3 py-4 text-center text-sm text-slate-400">Không tìm thấy “{query.trim()}”</p>
            ) : (
              results.map((it, i) => {
                const header = it.group !== lastGroup ? GROUP_LABEL[it.group] : null;
                lastGroup = it.group;
                return (
                  <React.Fragment key={it.id}>
                    {header && <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{header}</p>}
                    <button
                      type="button"
                      id={`gs-opt-${i}`}
                      role="option"
                      aria-selected={i === active}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => choose(it)}
                      className={`flex w-full flex-col items-start rounded-xl px-3 py-2 text-left transition-colors ${i === active ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
                    >
                      <span className="w-full truncate text-sm font-medium text-slate-800">{it.title}</span>
                      {it.subtitle && <span className="w-full truncate text-xs text-slate-500">{it.subtitle}</span>}
                    </button>
                  </React.Fragment>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default GlobalSearch;
