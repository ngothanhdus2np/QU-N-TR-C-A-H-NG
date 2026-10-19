# Kế hoạch — Phong cách mới "Soft UI": vỏ app + trang Tổng quan gom việc cần làm

> **Trạng thái**: ⚠️ **ĐÃ THAY THẾ (20/10/2026)** — user chọn áp Soft UI lên bố cục cũ (không dựng lại vỏ cột biểu tượng). Bản đang dùng: theme `soft-ui` trong `index.css` (khối "KHUNG NỔI"), `components/overview/OwnerOverview.tsx`, xem HISTORY.md 2026-10-20 và FORMULAS.md §20. File này giữ để tham khảo.
> *(trạng thái cũ: thiết kế user duyệt 19/10/2026 · kế hoạch chờ user duyệt)*
> **Thiết kế đã duyệt**: trang thiết kế, hàng "XEM TRƯỚC · Phong cách mới Soft UI" — `SoftTongquan` (web), `SoftTongquanMobile` (điện thoại)
> **Phạm vi**: chỉ "Bố cục mới" (sidebar). "Bố cục cũ" giữ nguyên. Không đổi dữ liệu, không đổi cách tính.

## Đợt A — Vỏ app (áp cho toàn app)

| Phần | Hiện tại | Sau khi đổi |
|---|---|---|
| Khung | nền xám, nội dung trong hộp xám | cả app nằm trong khung nền chuyển màu tím xanh rất nhạt, bo góc to |
| Menu trái | 1 cột chữ trắng, mục con xổ xuống | **cột biểu tượng tròn** (mỗi mục lớn 1 biểu tượng; logo PS đỏ đô trên cùng; Cài đặt + ảnh đại diện dưới cùng) + **bảng menu mờ** hiện mục con của mục đang chọn; bấm nút thu gọn để ẩn bảng (trang bảng rộng như Hàng hóa) |
| Thanh trên cùng | thanh trắng: trạng thái mạng, đồng bộ, chuông, cài đặt, tài khoản | **bỏ nền trắng**: còn 1 dòng mảnh trong vùng nội dung — đường dẫn bên trái; tìm kiếm, chuông, đồng bộ, tài khoản bên phải. Giữ nguyên mọi chức năng |
| Nút Bán hàng | khối đỏ trong menu | nút đỏ đô ở góc trên phải (máy tính) / giữa thanh dưới (điện thoại) |
| Điện thoại | ngăn kéo menu | **thanh dưới cố định**: Tổng quan · Hàng hóa · Bán hàng · Đơn hàng · Menu |
| Trang danh sách cũ (Hàng hóa, Đơn hàng…) | | đặt trong 1 ô trắng bo góc trên khung mới — nội dung bên trong chưa đổi |

File: `components/layout/AppRail.tsx`, `components/layout/AppNavPanel.tsx` (mới, thay `AppSidebar.tsx` khi ở Bố cục mới), `components/layout/MobileBottomBar.tsx` (mới), `TopNav` (thêm kiểu mảnh), `App.tsx` (khung), `constants/navigation.ts` (biểu tượng mục lớn).

## Đợt B — Trang Tổng quan "Việc cần làm"

Thay nội dung ô **Tổng quan** (màn Tổng quan cũ vẫn giữ file, không xóa). Theo kỳ dùng chung.

1. **Lời chào + 1 câu tóm tắt** ("5 việc cần anh quyết định. Bán hàng và lương đang ổn.") + 2 số chính: tiền nằm trong hàng, còn nợ NCC.
2. **Cần anh quyết định** — gom việc từ mọi trang con, xếp theo số tiền ảnh hưởng, mỗi việc 1 nút đi thẳng tới chỗ xử lý:

| Việc | Lấy từ | Nút |
|---|---|---|
| Nợ NCC lâu chưa trả (> 90 ngày) | Mua hàng & NCC | Ghi trả nợ |
| Mã bán chạy gãy size | Tồn kho (Cần nhập lại) | Tạo phiếu nhập (điền sẵn) |
| Hàng chậm giữ vốn | Tồn kho | Xem hàng chậm |
| Nhập nhiều hơn bán ra | Mua hàng & NCC | Xem mua hàng |
| Doanh thu chậm hơn mục tiêu / cùng kỳ | Kinh doanh | Xem kinh doanh |
| Chưa ghi chi phí tháng | Kinh doanh | Ghi chi phí |
| Thiếu hụt két lặp lại (≥ 3 lần/tháng) | Nhân viên | Xem nhân viên |
| Số liệu bán hàng cũ > 2 ngày | dữ liệu | Nhập file |
| Cảnh báo hệ thống (đồng bộ lỗi, đơn chờ gửi) | cảnh báo hiện có | như hiện tại |

3. **Từng mảng** — "N / 5 mảng ổn" + 1 dòng tình trạng mỗi mảng. Quy tắc màu (ghi vào FORMULAS.md):
   - Kinh doanh: ổn khi doanh thu theo đúng tiến độ mục tiêu; cần xem khi chậm < 10%; cần xử lý khi chậm ≥ 10%.
   - Tồn kho: ổn khi ≥ 60% mã đủ size; cần xem 45–60%; cần xử lý < 45%.
   - Mua hàng & NCC: cần xử lý khi có nợ lâu chưa trả; cần xem khi nhập > bán ra quá 10%; còn lại ổn.
   - Nhân viên: ổn khi lương ≤ 5% doanh thu và thiếu hụt < 3 lần; còn lại cần xem.
   - Khách hàng: ổn khi đổi trả ≤ 5%; cần xem khi đổi trả > 5% hoặc < 20% đơn có SĐT.
4. **30 ngày tới** — đợt này chỉ hiện việc app **tự biết**: chốt tồn kho cuối tháng (máy chủ tự làm), tính lương (ngày 1), nhập file KiotViet (khi số liệu cũ). Lịch tự đặt (trả nợ, đối chiếu NCC…) để đợt sau qua Cài đặt.

File: `src/lib/homeOverview.ts` (mới, thuần tính toán + bài kiểm tra), `components/overview/HomeOverview.tsx` (mới), `components/MainContent.tsx`, FORMULAS.md mục 20.

## Thứ tự & điểm dừng

1. Đợt A (vỏ app) → trang xem thử → **user duyệt**.
2. Đợt B (trang Tổng quan) → trang xem thử → **user duyệt**.
3. Chuyển code về MacBook → user deploy một lần.

## Kiểm tra
- Bài kiểm tra cho `homeOverview.ts` (xếp việc, quy tắc màu từng mảng).
- `npx tsc --noEmit`, `npm test`; chụp màn web + điện thoại các trang chính (Tổng quan, Hàng hóa, Bán hàng, Cài đặt) để chắc vỏ mới không làm vỡ trang cũ.

## Rủi ro
| Rủi ro | Cách xử lý |
|---|---|
| Trang cũ có bố cục cố định chiều cao (Lương, POS) bị lệch trong khung mới | POS giữ toàn màn như hiện tại; trang lương thử riêng, chỉnh khoảng cách |
| Mất chức năng của thanh trên (đồng bộ, đơn chờ gửi, đăng xuất) | Giữ nguyên component, chỉ đổi hình thức; kiểm tra từng nút |
| Bảng menu chiếm chỗ trang bảng rộng | Nút thu gọn bảng menu, nhớ lựa chọn trên máy |
