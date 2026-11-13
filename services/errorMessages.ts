/**
 * translateError — chuyển lỗi kỹ thuật (Supabase/PostgREST/mạng/JS) sang câu tiếng Việt
 * dễ hiểu cho nhân viên bán hàng. UI chỉ hiển thị câu thân thiện; raw message được log ra
 * console cho dev debug. Dùng thay cho việc đưa thẳng `err.message` lên toast/alert.
 *
 * Cách dùng:
 *   showToast(translateError(err), 'error');
 *   showToast(translateError(err, 'Không lưu được sản phẩm'), 'error');  // fallback riêng
 */
// Chữ cái chỉ có trong tiếng Việt (có dấu) — dấu hiệu câu do chính app viết cho người dùng.
const VIETNAMESE_CHARS =
  /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;

// Dấu hiệu "lỗi kỹ thuật lọt ra": tên cột/mã lỗi kiểu snake_case, từ tiếng Anh của
// Postgres/JS/mạng, mã HTTP trong ngoặc, ngoặc nhọn kiểu code. Câu có các dấu hiệu này KHÔNG được
// đưa thẳng lên màn hình dù có lẫn tiếng Việt (vd "Lỗi ở dòng 3: duplicate key value...").
const TECHNICAL_MARKERS = [
  /\b[a-z0-9]+_[a-z0-9_]+\b/i,
  /\b(error|exception|undefined|null|failed|violates|constraint|relation|column|syntax|json|fetch|token|jwt|unauthorized|forbidden|timeout|stack|pgrst|sqlstate|typeerror|cannot|unexpected|invalid|internal)\b/i,
  /\(\d{3}\)/,
  /\bhttp\s*\d{3}\b/i,
  /[{}]|::/,
];

const MAX_USER_MESSAGE_LENGTH = 300;

/**
 * Câu này có phải câu tiếng Việt viết sẵn cho người dùng không (vd máy chủ trả
 * "Khách này còn nợ nên không xóa được")? Nếu phải thì hiển thị nguyên văn — nó cụ thể và
 * hữu ích hơn mọi câu chung chung.
 */
export function isVietnameseUserMessage(raw: string): boolean {
  const text = raw.trim();
  if (!text || text.length > MAX_USER_MESSAGE_LENGTH) return false;
  if (!VIETNAMESE_CHARS.test(text)) return false;
  return !TECHNICAL_MARKERS.some(marker => marker.test(text));
}

export function translateError(
  err: unknown,
  fallback = 'Đã có lỗi xảy ra, vui lòng thử lại'
): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';

  // Câu tiếng Việt do app/máy chủ viết sẵn cho người dùng → giữ nguyên văn. Phải xét TRƯỚC
  // các mẫu bên dưới: chúng dò theo chuỗi con ("500", "không hợp lệ", "session"...) nên từng
  // biến câu rõ nghĩa thành câu sai nghĩa (vd "Phiên đăng nhập không hợp lệ" → "kiểm tra lại
  // các ô số/giá", hay thông báo có số tiền "1.500.000" → "Máy chủ gặp sự cố").
  if (isVietnameseUserMessage(raw)) return raw.trim();

  const msg = raw.toLowerCase();

  // Mã lỗi nghiệp vụ do các hàm DB bán hàng/hủy đơn/sửa đơn ném ra (RAISE EXCEPTION 'MÃ:...'
  // trong supabase_migrations 026–030). Trước đây thu ngân thấy nguyên mã, vd
  // "STOCK_WOULD_BE_NEGATIVE:8f2c… | P0001".
  if (msg.includes('stock_would_be_negative') || msg.includes('insufficient stock')) {
    return 'Không đủ tồn kho để bán. Vui lòng kiểm tra lại số lượng tồn của hàng trong đơn.';
  }
  if (msg.includes('order_already_exists')) {
    return 'Đơn hàng này đã được lưu rồi, không cần lưu lại.';
  }
  if (msg.includes('empty_cart')) {
    return 'Đơn hàng chưa có sản phẩm nào.';
  }
  if (msg.includes('already_cancelled')) {
    return 'Đơn này đã được hủy trước đó.';
  }
  if (msg.includes('order_not_found') || msg.includes('return_not_found')) {
    return 'Không tìm thấy đơn hàng. Vui lòng tải lại trang rồi thử lại.';
  }
  if (msg.includes('product_not_found')) {
    return 'Có sản phẩm trong đơn không còn trong danh mục hàng hóa. Vui lòng tải lại trang.';
  }
  if (msg.includes('return_qty_exceeds_new_qty')) {
    return 'Số lượng sửa nhỏ hơn số lượng khách đã trả hàng. Vui lòng kiểm tra lại.';
  }

  // Mạng / kết nối
  if (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('fetch failed') ||
    msg.includes('load failed') ||
    msg.includes('err_network')
  ) {
    return 'Mất kết nối mạng. Kiểm tra internet rồi thử lại.';
  }
  if (msg.includes('timeout') || msg.includes('timed out') || msg.includes('quá lâu')) {
    return 'Máy chủ phản hồi quá lâu. Vui lòng thử lại.';
  }

  // Xác thực / phân quyền
  if (
    msg.includes('401') ||
    msg.includes('unauthorized') ||
    msg.includes('jwt') ||
    msg.includes('invalid token') ||
    msg.includes('session')
  ) {
    return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  }
  if (
    msg.includes('403') ||
    msg.includes('permission denied') ||
    msg.includes('row-level security') ||
    msg.includes('42501')
  ) {
    return 'Bạn không có quyền thực hiện thao tác này.';
  }

  // Ràng buộc dữ liệu
  if (
    msg.includes('duplicate key') ||
    msg.includes('already exists') ||
    msg.includes('unique constraint') ||
    msg.includes('23505')
  ) {
    return 'Dữ liệu đã tồn tại (trùng mã). Vui lòng kiểm tra lại.';
  }
  if (
    msg.includes('check constraint') ||
    msg.includes('invalid input') ||
    msg.includes('không hợp lệ') ||
    msg.includes('22p02') ||
    msg.includes('không được âm')
  ) {
    return 'Dữ liệu nhập không hợp lệ. Vui lòng kiểm tra lại các ô số/giá.';
  }
  if (msg.includes('foreign key') || msg.includes('23503')) {
    return 'Dữ liệu liên quan không tồn tại hoặc đang được tham chiếu.';
  }
  if (msg.includes('not-null') || msg.includes('null value') || msg.includes('23502')) {
    return 'Thiếu thông tin bắt buộc. Vui lòng điền đầy đủ.';
  }

  // Lỗi máy chủ
  if (msg.includes('500') || msg.includes('internal server') || msg.includes('502') || msg.includes('503')) {
    return 'Máy chủ gặp sự cố. Vui lòng thử lại sau ít phút.';
  }

  // Không nhận diện được → giữ raw ở console cho dev, UI trả câu chung
  if (raw) console.error('[translateError] raw:', raw);
  return fallback;
}
