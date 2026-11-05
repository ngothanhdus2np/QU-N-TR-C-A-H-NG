/* Tự sinh từ bản thiết kế đã duyệt (artifact "Sơ đồ hệ thống", trang 2, 6, 7, 8). Sửa thiết kế rồi sinh lại, đừng sửa tay. */
import type { LaneSection } from './SwimlaneDiagram';

export const S2: LaneSection[] = [
 {
  "title": "Từ lúc bấm Thanh toán đến lúc đơn nằm trong sổ sách",
  "rows": [
   {
    "l": 0,
    "k": "dev",
    "t": "Bấm Thanh toán",
    "d": "Nhân viên chốt đơn sau khi chọn giày và khách.",
    "lamp": "none",
    "w": "—",
    "e": "—",
    "shape": "pill"
   },
   {
    "l": 1,
    "k": "dev",
    "t": "Đủ hàng?",
    "d": "App kiểm tra tồn kho xem hàng có đủ để bán không.",
    "lamp": "none",
    "w": "—",
    "e": "Không đủ: dừng, báo \"Không đủ tồn kho\", trừ khi cửa hàng cho bán âm kho.",
    "shape": "dia",
    "side": [
     0,
     "bad",
     "Báo không đủ tồn kho",
     "Không"
    ]
   },
   {
    "l": 1,
    "k": "dev",
    "t": "Gửi được?",
    "d": "Đơn gửi lên iMac qua internet. Bước này bắt buộc phải có mạng.",
    "lamp": "none",
    "w": "—",
    "e": "Mất mạng: báo lỗi, đơn chưa được tạo (không lưu tạm).",
    "yes": "Đủ",
    "shape": "dia",
    "side": [
     0,
     "bad",
     "Báo lỗi, đơn chưa tạo",
     "Không"
    ]
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Thẻ đúng?",
    "d": "iMac kiểm tra thẻ đăng nhập: đúng nhân viên mới được đi tiếp.",
    "lamp": "none",
    "w": "—",
    "e": "Sai thẻ: không đi tiếp.",
    "yes": "Có mạng",
    "shape": "dia",
    "side": [
     1,
     "bad",
     "Từ chối",
     "Không"
    ]
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Ghi trọn gói",
    "d": "4 việc trong một lượt: lưu đơn hàng; ghi phiếu xuất kho và trừ tồn; ghi công nợ nếu khách mua nợ; cộng dồn doanh thu của ngày. iMac kiểm tra tồn kho lần nữa.",
    "lamp": "new",
    "w": "đơn hàng, tồn kho, nợ, doanh thu ngày",
    "e": "Một việc lỗi (ví dụ tồn kho âm) thì hoàn tác cả bốn.",
    "rh": 140,
    "lt": "Ghi đơn",
    "yes": "Đúng",
    "lampId": "pos-place-order"
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Ghi được?",
    "d": "iMac xác nhận cả 4 việc đã xong.",
    "lamp": "none",
    "w": "—",
    "e": "Không: hoàn tác hết, báo lỗi về máy, đèn \"Ghi đơn\" chuyển màu.",
    "shape": "dia",
    "side": [
     1,
     "bad",
     "Hoàn tác, báo lỗi",
     "Không"
    ]
   },
   {
    "l": 3,
    "k": "ok",
    "t": "Đơn đã nằm trong sổ",
    "d": "Đơn, phiếu kho, nợ, doanh thu đều đã lưu.",
    "lamp": "ok",
    "w": "kho sổ sách",
    "e": "—",
    "yes": "Được",
    "lampId": "svc-db"
   },
   {
    "l": 1,
    "k": "warn",
    "t": "Cập nhật màn hình, cộng điểm",
    "d": "App cập nhật màn hình cho khớp, rồi cộng điểm, xét hạng khách. Bước này riêng: lỗi cũng không mất đơn đã ghi.",
    "lamp": "bad",
    "w": "bảng khách hàng",
    "e": "Cộng điểm lỗi: đơn vẫn đúng nhưng khách thiếu điểm. Giai đoạn 1 sẽ báo lỗi này về iMac.",
    "risk": true,
    "rh": 130,
    "lampId": "pos-customer-points"
   }
  ]
 }
];

export const S6: LaneSection[] = [
 {
  "title": "A. Bán một đơn",
  "rows": [
   {
    "l": 0,
    "k": "dev",
    "t": "Bấm Thanh toán",
    "shape": "pill",
    "d": "Nhân viên chốt đơn trên màn hình.",
    "lamp": "none",
    "w": "chưa ghi gì",
    "e": "—"
   },
   {
    "l": 1,
    "k": "dev",
    "t": "Gửi đơn lên iMac",
    "d": "Máy gửi đơn lên iMac qua internet.",
    "lamp": "new",
    "w": "chưa ghi gì",
    "e": "Mất mạng: báo lỗi, KHÔNG lưu tạm. Nhân viên bấm lại."
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Ghi đơn trọn gói",
    "d": "iMac làm một lượt: tạo đơn, trừ kho, cộng doanh thu.",
    "lamp": "new",
    "w": "đơn, dòng hàng, tồn kho, doanh thu ngày",
    "e": "Lỗi giữa chừng: hoàn tác hết.",
    "lt": "Ghi đơn",
    "lampId": "pos-place-order"
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Ghi được?",
    "shape": "dia",
    "d": "Kiểm tra lượt ghi có thành công không.",
    "lamp": "new",
    "w": "—",
    "e": "Không thành công: báo lỗi về máy, đơn chưa lưu, đèn đỏ.",
    "side": [
     1,
     "bad",
     "Báo lỗi, đơn chưa lưu",
     "Không"
    ]
   },
   {
    "l": 3,
    "k": "ok",
    "t": "Đơn đã lưu",
    "d": "Đơn nằm trong kho sổ sách.",
    "lamp": "ok",
    "w": "bảng đơn hàng, tồn kho, doanh thu",
    "e": "—",
    "yes": "Có",
    "lampId": "svc-db"
   },
   {
    "l": 1,
    "k": "warn",
    "t": "Cộng điểm khách",
    "d": "Máy bán hàng cộng điểm cho khách, làm riêng sau khi đơn lưu.",
    "lamp": "bad",
    "w": "bảng khách hàng",
    "e": "Lỗi chỉ ghi console, không ai biết. Đề xuất: báo về iMac.",
    "risk": true,
    "lampId": "pos-customer-points"
   }
  ]
 },
 {
  "title": "B. Trả hàng / đổi hàng — 4 lời gọi nối nhau, có hoàn tác từng bước",
  "rows": [
   {
    "l": 0,
    "k": "dev",
    "t": "Bấm Trả / Đổi",
    "shape": "pill",
    "d": "Nhân viên chọn đơn gốc và hàng trả.",
    "lamp": "none",
    "w": "chưa ghi gì",
    "e": "—"
   },
   {
    "l": 2,
    "k": "imac",
    "t": "1. Cộng doanh thu",
    "d": "Cộng dồn doanh thu của ngày trả.",
    "lamp": "new",
    "w": "doanh thu ngày",
    "e": "Lỗi: dừng, chưa có gì thay đổi."
   },
   {
    "l": 2,
    "k": "warn",
    "t": "2. Lưu phiếu trả",
    "d": "Gọi riêng sau bước 1.",
    "lamp": "new",
    "w": "bảng đơn hàng",
    "e": "Lỗi: hoàn tác bước 1. Nếu hoàn tác cũng lỗi: doanh thu cao hơn thực tế.",
    "risk": true
   },
   {
    "l": 2,
    "k": "warn",
    "t": "3. Kho + phiếu kho",
    "d": "Gọi riêng sau bước 2.",
    "lamp": "new",
    "w": "tồn kho, phiếu kho",
    "e": "Lỗi: hoàn tác bước 1–2. Sập giữa chừng: phiếu trả có, kho chưa tăng.",
    "risk": true
   },
   {
    "l": 1,
    "k": "warn",
    "t": "4. Cập nhật khách",
    "d": "Máy bán hàng cập nhật chi tiêu của khách.",
    "lamp": "new",
    "w": "bảng khách hàng",
    "e": "Lỗi: hoàn tác bước 1–3. Hoàn tác lỗi chỉ ghi log, không ai biết.",
    "risk": true
   }
  ]
 },
 {
  "title": "C. Xóa đơn (trang chi tiết) — thực chất là hủy mềm",
  "rows": [
   {
    "l": 0,
    "k": "dev",
    "t": "Bấm Xóa đơn",
    "shape": "pill",
    "d": "Nút trong trang chi tiết đơn.",
    "lamp": "none",
    "w": "chưa ghi gì",
    "e": "—"
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Hàm trọn gói",
    "d": "Hoàn kho, đảo doanh thu, khách, nợ; đặt đơn \"đã hủy\" và giữ lại dòng đơn. Một lượt.",
    "lamp": "new",
    "w": "đơn, tồn kho, doanh thu",
    "e": "Lỗi: hoàn tác hết.",
    "lampId": "pos-void"
   },
   {
    "l": 3,
    "k": "ok",
    "t": "Số liệu đúng",
    "d": "Kho và doanh thu đã trả về như trước khi bán.",
    "lamp": "ok",
    "w": "—",
    "e": "—",
    "lampId": "svc-db"
   }
  ]
 },
 {
  "title": "D. Hủy nhanh (danh sách hóa đơn) — sẽ sửa: gọi cùng hàm với C",
  "rows": [
   {
    "l": 0,
    "k": "dev",
    "t": "Bấm Hủy nhanh",
    "shape": "pill",
    "d": "Nút nhanh ngay trong danh sách hóa đơn.",
    "lamp": "none",
    "w": "chưa ghi gì",
    "e": "—"
   },
   {
    "l": 2,
    "k": "bad",
    "t": "Chỉ đổi trạng thái",
    "d": "Chỉ đánh dấu đơn đã hủy. Không hoàn kho, không trừ doanh thu.",
    "lamp": "bad",
    "w": "trạng thái đơn",
    "e": "Không có báo lỗi vì không có lỗi: chỉ là thiếu bước.",
    "risk": true
   },
   {
    "l": 3,
    "k": "bad",
    "t": "Số liệu lệch",
    "d": "Kho và doanh thu vẫn như chưa hủy.",
    "lamp": "bad",
    "w": "—",
    "e": "Lệch cho đến khi sửa tay.",
    "risk": true
   }
  ]
 }
];

export const S7: LaneSection[] = [
 {
  "title": "A. Bán, hủy, trả hàng làm tồn kho đổi (xem trang 6)",
  "rows": [
   {
    "l": 0,
    "k": "dev",
    "t": "Bán / hủy / trả",
    "d": "Nhân viên bấm Thanh toán, Xóa đơn hoặc Trả hàng.",
    "lamp": "none",
    "w": "—",
    "e": "—",
    "shape": "pill"
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Hàm trọn gói",
    "d": "iMac trừ hoặc cộng tồn kho cùng lúc với đơn và doanh thu.",
    "lamp": "new",
    "w": "tồn kho, phiếu kho",
    "e": "Lỗi: hoàn tác hết (trừ đường trả hàng, xem trang 6).",
    "lt": "Ghi đơn / Xóa đơn",
    "lampId": "pos-place-order"
   },
   {
    "l": 3,
    "k": "ok",
    "t": "Tồn kho đã đổi",
    "d": "Số tồn mới nằm trong kho sổ sách.",
    "lamp": "ok",
    "w": "tồn từng sản phẩm",
    "e": "—",
    "lampId": "svc-db"
   }
  ]
 },
 {
  "title": "B. Sửa tồn trực tiếp trên trang Hàng hóa",
  "rows": [
   {
    "l": 0,
    "k": "dev",
    "t": "Sửa tồn",
    "d": "Nhân viên sửa số tồn một sản phẩm trên trang Hàng hóa.",
    "lamp": "none",
    "w": "—",
    "e": "—",
    "shape": "pill"
   },
   {
    "l": 1,
    "k": "dev",
    "t": "Gửi lệnh sửa",
    "d": "Máy gửi lệnh sửa tồn lên iMac.",
    "lamp": "none",
    "w": "tồn kho",
    "e": "—"
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Hàm trọn gói chạy được?",
    "d": "iMac thử sửa tồn bằng hàm trọn gói. Nếu hàm lỗi, code chuyển sang đường dự phòng ghi từng dòng; lỗi giữa chừng sẽ lệch tồn mà không ai biết.",
    "lamp": "new",
    "w": "tồn kho",
    "e": "Đề xuất: mỗi lần phải dùng đường dự phòng thì ghi cảnh báo, đèn vàng.",
    "shape": "dia",
    "side": [
     1,
     "warn",
     "Dự phòng: ghi từng dòng",
     "Lỗi"
    ],
    "risk": true,
    "lt": "Sửa tồn dự phòng",
    "rh": 140
   },
   {
    "l": 3,
    "k": "ok",
    "t": "Tồn kho đúng",
    "d": "Tồn mới nằm trong kho sổ sách.",
    "lamp": "ok",
    "w": "tồn kho, phiếu kho",
    "e": "—",
    "yes": "Chạy được",
    "lampId": "svc-db"
   }
  ]
 },
 {
  "title": "C. Việc iMac tự chạy có đụng tồn kho",
  "rows": [
   {
    "l": 2,
    "k": "imac",
    "t": "Đồng bộ xuất kho Shopee",
    "d": "Mỗi 10 phút kéo đơn và trạng thái đơn Shopee về app.",
    "lamp": "ok",
    "w": "đơn xuất kho Shopee",
    "e": "Tất cả bot im: đèn đỏ. Một bot im: đèn vàng.",
    "lampId": "inventory-out-sync"
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Chốt tồn kho cuối ngày",
    "d": "Mỗi 10 phút chụp lại số tồn, tính lại tổng hợp tháng.",
    "lamp": "ok",
    "w": "tổng hợp tồn",
    "e": "Lỗi cập nhật bảng phụ: đèn vàng.",
    "nolink": true,
    "lampId": "inventory-summary"
   }
  ]
 },
 {
  "title": "D. Kiểm tra tồn mỗi đêm (mới, xem thử)",
  "rows": [
   {
    "l": 2,
    "k": "imac",
    "t": "Kiểm tra tồn (C2)",
    "d": "Tìm sản phẩm có tồn kho âm. Chỉ đọc.",
    "lamp": "new",
    "w": "tồn kho",
    "e": "Lỗi đọc dữ liệu: đèn đỏ.",
    "lt": "Kiểm tra số liệu",
    "lampId": "data-check"
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Có tồn âm?",
    "d": "Bán lố tồn có chủ đích cũng sẽ hiện ở đây.",
    "lamp": "none",
    "w": "—",
    "e": "Có: ghi sổ, hiện trên trang Bán hàng. Chưa nhắn Zalo cho tới khi bạn duyệt.",
    "shape": "dia",
    "side": [
     1,
     "warn",
     "Ghi sổ, chưa báo",
     "Có"
    ]
   }
  ]
 }
];

export const S8: LaneSection[] = [
 {
  "title": "A. Doanh thu được cộng vào đâu",
  "rows": [
   {
    "l": 0,
    "k": "dev",
    "t": "Bán / trả / hủy",
    "d": "Mỗi lần bán, trả, hủy đều làm doanh thu ngày thay đổi.",
    "lamp": "none",
    "w": "—",
    "e": "—",
    "shape": "pill"
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Cộng dồn doanh thu ngày",
    "d": "Cộng hoặc trừ vào dòng doanh thu của đúng ngày, cùng lượt với đơn.",
    "lamp": "new",
    "w": "doanh thu ngày",
    "e": "Trả hàng: cộng riêng một bước (xem trang 6).",
    "lt": "Ghi đơn",
    "lampId": "pos-place-order"
   },
   {
    "l": 3,
    "k": "warn",
    "t": "Doanh thu ngày đã lưu",
    "d": "Con số cộng dồn nhiều lần, có thể lệch so với tổng các đơn.",
    "lamp": "none",
    "w": "doanh thu ngày",
    "e": "Chưa ai đối chiếu với đơn: đây là việc của phép C1.",
    "risk": true
   }
  ]
 },
 {
  "title": "B. Chủ mở báo cáo doanh số",
  "rows": [
   {
    "l": 0,
    "k": "dev",
    "t": "Mở báo cáo",
    "d": "Chủ hoặc nhân viên mở màn hình doanh số.",
    "lamp": "none",
    "w": "—",
    "e": "—",
    "shape": "pill"
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Có số đã lưu?",
    "d": "iMac xem bảng doanh thu ngày đã có số chưa.",
    "lamp": "none",
    "w": "—",
    "e": "Chưa có: tự tính lại từ các đơn và KHÔNG báo gì.",
    "shape": "dia",
    "side": [
     3,
     "bad",
     "Tự tính lại từ đơn, im lặng",
     "Chưa"
    ]
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Trả số cho màn hình",
    "d": "iMac gửi con số về máy.",
    "lamp": "none",
    "w": "—",
    "e": "Số hiển thị vẫn đúng, nhưng nếu nguồn lưu hỏng thì không ai biết.",
    "yes": "Có",
    "risk": true
   },
   {
    "l": 1,
    "k": "dev",
    "t": "Hiện số",
    "d": "Màn hình hiện doanh số.",
    "lamp": "none",
    "w": "—",
    "e": "—"
   }
  ]
 },
 {
  "title": "C. Kiểm tra số liệu hằng đêm (mới, xem thử)",
  "rows": [
   {
    "l": 2,
    "k": "imac",
    "t": "Đối chiếu C1–C5",
    "d": "Đọc đơn 45 ngày gần nhất, doanh thu ngày, tồn kho, phiếu kho. Chỉ đọc, không sửa.",
    "lamp": "new",
    "w": "đơn, doanh thu, tồn, phiếu kho",
    "e": "Lỗi đọc dữ liệu: đèn đỏ.",
    "lt": "Kiểm tra số liệu",
    "lampId": "data-check"
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Có lệch?",
    "d": "So từng phép với dung sai.",
    "lamp": "none",
    "w": "—",
    "e": "Có: ghi sổ, hiện trên trang Bán hàng. Phép đã duyệt mới làm đèn vàng và Zalo.",
    "shape": "dia",
    "side": [
     1,
     "warn",
     "Ghi sổ, chưa báo (xem thử)",
     "Có"
    ]
   },
   {
    "l": 3,
    "k": "ok",
    "t": "Ghi \"chưa thấy lệch\"",
    "d": "Kết quả nằm trong sổ sự kiện.",
    "lamp": "ok",
    "w": "sổ sự kiện",
    "e": "—",
    "yes": "Không",
    "lampId": "data-check"
   }
  ]
 },
 {
  "title": "D. Báo lỗi từ máy bán hàng về iMac (mới)",
  "rows": [
   {
    "l": 1,
    "k": "warn",
    "t": "Cộng điểm khách lỗi",
    "d": "Máy bán hàng cộng điểm sau khi đơn lưu, gặp lỗi.",
    "lamp": "none",
    "w": "—",
    "e": "Trước đây chỉ ghi console, không ai biết."
   },
   {
    "l": 2,
    "k": "imac",
    "t": "Nhận báo lỗi",
    "d": "Chỉ nhận từ người đã đăng nhập, mã báo lỗi nằm trong danh sách, tối đa 20 lần mỗi phút.",
    "lamp": "new",
    "w": "sổ sự kiện",
    "e": "Máy mất mạng thì báo cũng không gửi được.",
    "lt": "Cộng điểm cho khách",
    "lampId": "pos-customer-points"
   },
   {
    "l": 3,
    "k": "ok",
    "t": "Đèn đổi màu",
    "d": "Lỗi 3 lần liên tiếp thì đèn đỏ và nhắn Zalo.",
    "lamp": "ok",
    "w": "sổ sự kiện",
    "e": "—",
    "lampId": "pos-customer-points"
   }
  ]
 }
];

