import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { translateError, isVietnameseUserMessage } from '../../services/errorMessages';

const FALLBACK = 'Đã có lỗi xảy ra, vui lòng thử lại';

describe('translateError', () => {
  const originalConsoleError = console.error;
  beforeEach(() => {
    console.error = () => {}; // translateError log raw message có chủ đích
  });
  afterEach(() => {
    console.error = originalConsoleError;
  });

  describe('câu tiếng Việt viết sẵn cho người dùng → giữ nguyên văn', () => {
    const cases = [
      'Khách này còn nợ nên không xóa được. Hãy thu hết nợ trước, hoặc chuyển khách sang "Ngừng hoạt động".',
      'Nhân viên (mã NV01) đã chốt lương tháng 2026-10 — không thể sửa chấm công/tăng ca/doanh số/khấu trừ của tháng này.',
      'Phiên đăng nhập không hợp lệ',
      'Dữ liệu đơn hàng không hợp lệ',
      'Chỉ chủ cửa hàng mới được xem nhật ký hoạt động',
      'Tổng tiền thanh toán phải lớn hơn 0',
      'KHÔNG THỂ XÓA DỮ LIỆU',
    ];
    for (const message of cases) {
      it(message.slice(0, 50), () => {
        expect(translateError(new Error(message))).toBe(message);
        expect(translateError(message, 'câu dự phòng')).toBe(message);
      });
    }

    it('thông báo có số tiền chứa "500"/"401"/"403" không bị hiểu nhầm thành lỗi máy chủ/đăng nhập', () => {
      const a = 'Số tiền khách trả 1.500.000đ ít hơn tổng hóa đơn';
      const b = 'Mã hàng PS401 đã ngừng kinh doanh';
      const c = 'Đơn giá 403.000đ thấp hơn giá vốn';
      expect(translateError(new Error(a))).toBe(a);
      expect(translateError(new Error(b))).toBe(b);
      expect(translateError(new Error(c))).toBe(c);
    });

    it('cắt khoảng trắng thừa hai đầu', () => {
      expect(translateError(new Error('  Không thể xóa dữ liệu \n'))).toBe('Không thể xóa dữ liệu');
    });
  });

  describe('lỗi kỹ thuật → KHÔNG đưa nguyên văn lên màn hình', () => {
    it('mạng', () => {
      expect(translateError(new Error('Failed to fetch'))).toBe('Mất kết nối mạng. Kiểm tra internet rồi thử lại.');
      expect(translateError(new TypeError('NetworkError when attempting to fetch resource.'))).toContain('Mất kết nối mạng');
    });

    it('trùng mã (Postgres)', () => {
      expect(
        translateError(new Error('duplicate key value violates unique constraint "pos_products_sku_key"'))
      ).toBe('Dữ liệu đã tồn tại (trùng mã). Vui lòng kiểm tra lại.');
    });

    it('tiếng Việt lẫn lỗi kỹ thuật → vẫn dịch, không lộ phần kỹ thuật', () => {
      const out = translateError(new Error('Lỗi ở dòng 3: duplicate key value violates unique constraint "x_key"'));
      expect(out).toBe('Dữ liệu đã tồn tại (trùng mã). Vui lòng kiểm tra lại.');
      expect(out).not.toContain('duplicate');
    });

    it('tên cột kiểu snake_case không lọt ra (máy chủ báo giá âm)', () => {
      const out = translateError(new Error('Trường "sale_price" không được âm'));
      expect(out).toBe('Dữ liệu nhập không hợp lệ. Vui lòng kiểm tra lại các ô số/giá.');
      expect(out).not.toContain('sale_price');
    });

    it('mã lỗi nội bộ viết hoa chưa có câu dịch riêng → câu dự phòng, không lộ mã', () => {
      const out = translateError(new Error('RETURN_ORDER_NOT_SUPPORTED:HD000123'), 'Không thể hủy đơn');
      expect(out).toBe('Không thể hủy đơn');
    });

    it('mã lỗi nghiệp vụ bán hàng → câu tiếng Việt cụ thể (dạng thật: "MÃ:uuid | P0001")', () => {
      expect(translateError(new Error('STOCK_WOULD_BE_NEGATIVE:8f2c1a | P0001'), 'Không thể xử lý thanh toán')).toContain(
        'Không đủ tồn kho'
      );
      expect(translateError(new Error('ORDER_ALREADY_EXISTS:8f2c1a | P0001'))).toContain('đã được lưu rồi');
      expect(translateError(new Error('EMPTY_CART | P0001'))).toContain('chưa có sản phẩm');
      expect(translateError(new Error('ALREADY_CANCELLED:HD000123'))).toContain('đã được hủy');
      expect(translateError(new Error('ORDER_NOT_FOUND:8f2c1a'))).toContain('Không tìm thấy đơn hàng');
      expect(translateError(new Error('RETURN_QTY_EXCEEDS_NEW_QTY:x:new=1:returned=2'))).toContain('đã trả hàng');
      // không lộ mã / uuid
      expect(translateError(new Error('STOCK_WOULD_BE_NEGATIVE:8f2c1a | P0001'))).not.toMatch(/STOCK|8f2c1a|P0001/);
    });

    it('mã HTTP trong ngoặc → dịch theo loại lỗi', () => {
      expect(translateError(new Error('Yêu cầu ghi dữ liệu thất bại (500)'))).toBe(
        'Máy chủ gặp sự cố. Vui lòng thử lại sau ít phút.'
      );
      expect(translateError(new Error('Yêu cầu ghi dữ liệu thất bại (401)'))).toBe(
        'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
      );
    });

    it('lỗi JS thuần → câu dự phòng', () => {
      expect(translateError(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(FALLBACK);
      expect(translateError(new Error('Unexpected token < in JSON at position 0'), 'Không lưu được')).toBe('Không lưu được');
    });

    it('thông báo quá dài (nghi là dump) → câu dự phòng', () => {
      const long = 'Lỗi không rõ nguyên nhân. '.repeat(30);
      expect(translateError(new Error(long), 'Không lưu được')).toBe('Không lưu được');
    });
  });

  describe('đầu vào lạ', () => {
    it('không phải Error/chuỗi → câu dự phòng', () => {
      expect(translateError(undefined)).toBe(FALLBACK);
      expect(translateError(null, 'Không lưu được')).toBe('Không lưu được');
      expect(translateError({ code: 500 }, 'Không lưu được')).toBe('Không lưu được');
      expect(translateError(new Error(''), 'Không lưu được')).toBe('Không lưu được');
    });
  });
});

describe('isVietnameseUserMessage', () => {
  it('nhận đúng câu tiếng Việt cho người dùng', () => {
    expect(isVietnameseUserMessage('Không thể xóa dữ liệu')).toBe(true);
    expect(isVietnameseUserMessage('Đã nhập 12 sản phẩm từ file Excel KiotViet')).toBe(true);
  });
  it('loại câu không dấu, tiếng Anh, hoặc có dấu hiệu kỹ thuật', () => {
    expect(isVietnameseUserMessage('')).toBe(false);
    expect(isVietnameseUserMessage('Internal server error')).toBe(false);
    expect(isVietnameseUserMessage('Lỗi: relation "pos_orders" does not exist')).toBe(false);
    expect(isVietnameseUserMessage('Lỗi lưu {"id":1}')).toBe(false);
    expect(isVietnameseUserMessage('Không đọc được pos_customers')).toBe(false);
  });
});
