# Kế hoạch — 3 màn Tổng quan: Mua hàng & NCC · Nhân viên · Khách hàng

> **Trạng thái**: user duyệt 19/10/2026 · code xong 19/10 (chờ user xem bản xem thử rồi deploy)
> **Khác kế hoạch:** (1) màn Nhân viên chọn theo tháng (‹ ›) thay dải nút kỳ — lương tính theo tháng; (2) chấm công không có ô "nửa ngày"; (3) giờ "vắng" = < 25% giờ đông nhất (40% đánh dấu cả 10–11h là vắng, sai với thực tế); (4) phiếu nhập gần đây chưa có cột "đã bán sau 30 ngày".
> **Thiết kế đã duyệt**: trang thiết kế, hàng "XEM TRƯỚC · Mua hàng & NCC · Nhân viên · Khách hàng" — `MuahangV1`, `NhanvienV1`, `KhachhangV1`
> **Thuộc**: BUSINESS-SCREEN-01 (màn 3, 4, 5 / 5). Cùng khuôn với màn Kinh doanh và Tồn kho.

## 1. Mục tiêu

Thêm 3 màn vào menu **Tổng quan**, cùng giao diện với Kinh doanh / Tồn kho, chạy được trên web và điện thoại:

| Màn | Trả lời câu hỏi |
|---|---|
| Mua hàng & NCC | Đang nợ ai bao nhiêu, ai lâu chưa trả, có đang nhập nhiều hơn bán không, hàng của ai bán chạy / ế |
| Nhân viên | Lương có hợp với doanh thu không, nhân viên bán được bao nhiêu, chấm công, tạm ứng / thiếu hụt |
| Khách hàng | Khách mua giờ nào, ngày nào, mỗi đơn bao nhiêu, đổi trả, khách quen |

**Nguyên tắc số liệu (như đã thống nhất):** số nhiều năm tính 1 lần ghi vào cơ sở dữ liệu, màn chỉ đọc ra hiển thị.

## 2. Phạm vi

**Làm:**
- 2 bảng tổng hợp mới, tính trong vòng chạy nền đã có của Tồn kho (10 phút / lần, chốt đêm, tính bù).
- 3 màn (web + điện thoại), 3 mục menu, 3 khung AI.
- Nút trên màn mở đúng trang đang có: Tạo phiếu nhập → Nhập hàng · Ghi trả nợ → Nhà cung cấp · Mở bảng lương → Lương & Thưởng › Tổng hợp.

**Không làm:**
- Không sửa cách ghi nợ, cách tính lương, trang khách hàng hiện có.
- Không làm bảng "khách quay lại / khách lâu không đến" cho tới khi đủ đơn có số điện thoại (xem §6.3).

## 3. Cơ sở dữ liệu

File: `supabase_migrations/045_overview_summaries.sql` (tự chạy khi deploy) + chép vào `supabase_setup.sql`. Quyền giống bảng Tồn kho: chỉ máy chủ ghi, người đăng nhập được đọc.

| Bảng | Một dòng = | Cột chính |
|---|---|---|
| `supplier_month` | 1 nhà cung cấp × 1 tháng | tháng, mã NCC, tên NCC, số phiếu nhập, đôi nhập, tiền nhập, đôi trả NCC, tiền trả NCC, đôi nhập đã đủ 30 ngày, số bán được trong 30 ngày đầu của các lô đó, `computed_at` |
| `order_month_stats` | 1 tháng | số đơn, tiền bán, số đôi, số đơn trả + tiền trả, đơn có khách, đơn có ghi người bán, số đơn theo **giờ** (24 ô), theo **thứ** (7 ô), theo **giờ × thứ**, đổi trả theo nhóm hàng (đôi bán / đôi trả), `computed_at` |

- Khóa chính (tháng, NCC) và (tháng) → tính lại = ghi đè, không nhân đôi.
- **Không lưu tên, số điện thoại khách** trong bảng tổng hợp — chỉ số đếm.
- Dung lượng nhỏ: ~70 NCC × 12 tháng ≈ 840 dòng/năm; 12 dòng/năm cho đơn.

## 4. Máy chủ

| File | Việc |
|---|---|
| `src/lib/overviewMetrics.ts` (mới) | Hàm thuần tính toán, có bài kiểm tra: `buildSupplierMonthRows`, `buildOrderMonthStats`, `buildSupplierDebts`, `buildStaffMonths`, `buildAttendanceGrid`, `staffingHints`. |
| `routes/inventorySummary.ts` | Khi tính lại 1 tháng → tính thêm 2 bảng mới cho tháng đó. Lần chạy đầu tự xếp hàng 13 tháng (như Tồn kho). Không thêm vòng hẹn giờ mới. |
| `routes/overviewSummary.ts` (mới) | `GET /api/overview/suppliers?months=13` và `GET /api/overview/orders?months=13` — có `requireAuth`. |
| `routes/ai.ts` | 3 đường AI: `/api/ai/purchase-insight`, `/api/ai/staff-insight`, `/api/ai/customer-insight` — cùng khuôn Tồn kho: `requireAuth`, giới hạn 5 lần/phút, ≤ 12.000 ký tự, `claude-sonnet-4-6`. Chỉ gửi số đã tính; nhân viên gửi dạng "Nhân viên A/B"; **không gửi gì về khách**. |
| `server.ts` | Gắn router mới. |

## 5. Giao diện

| File | Việc |
|---|---|
| `components/overview/PurchaseOverview.tsx` (mới) | Màn Mua hàng & NCC theo `MuahangV1`. |
| `components/overview/StaffOverview.tsx` (mới) | Màn Nhân viên theo `NhanvienV1`, có nút chọn kỳ Hôm nay / Tuần này / Tháng này / Năm nay / Tùy chỉnh (dùng lại bộ chọn của Kinh doanh). |
| `components/overview/CustomerOverview.tsx` (mới) | Màn Khách hàng theo `KhachhangV1`, cùng bộ chọn kỳ. |
| `components/dashboard-ui/` | Dùng lại `Panel`, `Tile`, `BigNumber`, `Pill`, `AiInsightBox`. Thêm 1 khung biểu đồ cột dùng chung (`BarChart`) nếu cần. |
| `constants/navigation.ts`, `components/MainContent.tsx` | 3 mục mới dưới "Tồn kho": `purchase-overview`, `staff-overview`, `customer-overview`. |

**Số liệu màn lấy từ đâu:**
- Mua hàng: nợ tính trực tiếp từ sổ nợ NCC (đã tải đủ khi mở app); tiền nhập, lô bán hết theo NCC từ `supplier_month`; giá vốn bán ra từ `inventory_month_group` (đã có).
- Nhân viên: bảng lương, chấm công, doanh số nhân viên, tạm ứng, thiếu hụt (đã tải sẵn khi mở app); doanh thu cửa hàng như màn Kinh doanh; "% đơn ghi người bán" từ `order_month_stats`.
- Khách hàng: kỳ dài (Năm nay, Tùy chỉnh > 2 tháng) đọc `order_month_stats`; kỳ ngắn (Hôm nay, Tuần này, Tháng này) tính trực tiếp từ đơn của kỳ đó (tải theo khoảng ngày như màn Tồn kho).

## 6. Công thức

Ghi vào `FORMULAS.md` mục mới §16 (Mua hàng), §17 (Nhân viên), §18 (Khách hàng).

### 6.1 Mua hàng & NCC
- **Còn nợ NCC** = Σ nhập + Σ điều chỉnh − Σ trả − Σ chiết khấu (đúng cách trang Nhà cung cấp đang tính).
- **Lâu chưa trả** = còn nợ > 0 **và** lần trả gần nhất cách mốc tính > 90 ngày (chưa trả lần nào → tính từ phiếu nợ cũ nhất).
- **Tiền nhập 12 tháng** = Σ tiền phiếu nhập − Σ tiền trả hàng NCC, 12 tháng gần nhất.
- **Nhập so với bán ra (3 tháng)** = tiền nhập 3 tháng đủ gần nhất − giá vốn hàng bán ra 3 tháng đó. Dương = tiền đang dồn thêm vào hàng.
- **Lô bán hết 30 ngày theo NCC** = cùng công thức màn Tồn kho (§15), gom theo NCC của phiếu nhập. NCC có dưới 3 phiếu đủ 30 ngày → "chưa đủ phiếu".
- **Bán chạy / bị ế**: 3 NCC cao nhất / thấp nhất theo chỉ số trên, chỉ xét NCC đủ phiếu.

### 6.2 Nhân viên
- **Tổng lương tháng** = Σ (thực nhận + tạm ứng) các nhân viên trong tháng — đúng định nghĩa đang dùng ở bảng hiệu suất nhân viên.
- **Lương so với doanh thu** = tổng lương ÷ doanh thu thuần cửa hàng cùng tháng.
- **Nhân viên bán được** = Σ doanh số nhân viên (bảng doanh số trong Lương & Thưởng) trong kỳ; kèm % so với doanh thu cửa hàng.
- **1 đồng lương mang về** = doanh số nhân viên ÷ tổng lương.
- **Chấm công**: mỗi ngày đủ công / thiếu giờ / nghỉ theo trạng thái và số giờ đã chấm.
- **Dải nhắc** hiện khi % đơn có ghi người bán < 80%.
- Tháng chưa đủ số bán cửa hàng → không vẽ cột tháng đó, ghi rõ lý do.

### 6.3 Khách hàng
- **Số đơn** = đơn bán đã hoàn tất (không tính đơn trả, đơn nháp/hủy). **Giá trị TB** = tiền bán ÷ số đơn. **Đôi/đơn** = Σ số lượng ÷ số đơn.
- **Đổi trả** = số đơn trả ÷ số đơn bán.
- **Giờ / thứ đông khách** = đếm đơn theo giờ, thứ của thời điểm bán (giờ Việt Nam). **Khung cao điểm** = 5 giờ liền nhau có nhiều đơn nhất, kèm % tổng đơn.
- **Gợi ý xếp người**: khung cao điểm → "Cần đủ người"; giờ có số đơn < 40% giờ đông nhất → "vắng"; 2 thứ đông nhất → "Tránh cho nghỉ".
- **Hàng bị đổi trả nhiều**: 3 nhóm hàng có % đôi trả cao nhất, chỉ xét nhóm bán ≥ 30 đôi trong kỳ.
- **Khách quen**: hiện số khách đã lưu + % đơn có số điện thoại. Khi % đơn có khách ≥ 20% trong 3 tháng liền → tự mở thêm phần "khách quay lại / lâu không đến" (đợt sau).

## 7. Kiểm tra

- Bài kiểm tra cho từng công thức + tính lại ghi đè đúng, không nhân đôi.
- `npx tsc --noEmit`, `npm test` toàn bộ.
- Trang xem thử chạy bằng dữ liệu thật (đã ẩn danh, không có khách) → **user duyệt trước khi deploy**.
- Sau deploy: kiểm tra 2 bảng mới có đủ 13 tháng.

## 8. Thứ tự làm

1. Công thức + bài kiểm tra.
2. 2 bảng + tính trong vòng chạy nền + API + 3 đường AI.
3. Màn Mua hàng & NCC → Nhân viên → Khách hàng (+ menu).
4. Trang xem thử → **user duyệt** → chuyển code về MacBook → user bấm deploy.

## 9. Rủi ro

| Rủi ro | Cách xử lý |
|---|---|
| Đơn ít ghi người bán / số điện thoại | Màn ghi rõ "% đơn có ghi", không suy đoán; có dải nhắc |
| Tên NCC trên phiếu nhập lệch tên trong danh sách NCC | Dùng lại cách khớp NCC của trang Nhà cung cấp (mã NCC + tên gọi khác) |
| Số liệu bán hàng dừng ở 10/07 | Mốc tính lùi về ngày cuối có số liệu, như màn Tồn kho |
| Gửi dữ liệu cá nhân lên AI | Chỉ gửi số tổng; nhân viên ẩn tên; không gửi gì về khách |
