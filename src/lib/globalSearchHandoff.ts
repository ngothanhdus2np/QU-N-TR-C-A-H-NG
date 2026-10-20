/**
 * Chuyển từ khóa từ ô tìm kiếm chung sang trang đích (Hàng hóa, Khách hàng, Nhà cung cấp).
 * Trang chưa mở: từ khóa chờ sẵn, trang đọc khi vừa hiện. Trang đang mở: nhận qua sự kiện.
 */
export type SearchHandoffPage = 'goods' | 'customers' | 'suppliers';

const EVENT = 'cfo:global-search';
const pending: Partial<Record<SearchHandoffPage, string>> = {};

export function sendSearchTerm(page: SearchHandoffPage, term: string): void {
  pending[page] = term;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { page, term } }));
}

export function takePendingSearchTerm(page: SearchHandoffPage): string | undefined {
  const t = pending[page];
  delete pending[page];
  return t;
}

export function onSearchTerm(page: SearchHandoffPage, fn: (term: string) => void): () => void {
  const handler = (e: Event) => {
    const d = (e as CustomEvent<{ page: SearchHandoffPage; term: string }>).detail;
    if (d?.page !== page) return;
    delete pending[page];
    fn(d.term);
  };
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
