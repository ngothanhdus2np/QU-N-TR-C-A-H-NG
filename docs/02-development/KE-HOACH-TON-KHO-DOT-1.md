# Kế hoạch đợt 1 — Màn Tồn kho + Kệ hàng + số liệu tính sẵn

> **Trạng thái**: user duyệt 19/10/2026 · code xong 19/10 (chờ user xem bản xem thử rồi deploy)
> **Khác kế hoạch:** (1) "tính lại sau khi nhập file" làm bằng cách máy chủ quét đơn/phiếu mới ghi vào mỗi 10 phút (bắt được mọi đường ghi, không phải sửa từng route nhập file); (2) nút "Tính lại 13 tháng" đặt ở cuối màn Tồn kho thay vì Cài đặt.
> **Thiết kế đã duyệt hướng**: trang thiết kế, hàng "XEM TRƯỚC" — `TonkhoV2`, `TonkhoMobileV2`, `CaidatKe`
> **Thuộc**: BUSINESS-SCREEN-01 (màn thứ 2 / 5). Đợt 2 = nhập báo cáo Xuất nhập tồn KiotViet; đợt 3 = Kinh doanh đọc bảng tổng hợp.

## 1. Mục tiêu

Có màn **Tồn kho** cùng giao diện với Kinh doanh, đọc số **đã tính sẵn trong cơ sở dữ liệu** cho phần lịch sử, và mục **Cài đặt › Kệ hàng** để gán nhóm hàng vào kệ (không sửa từng hàng hóa).

## 2. Phạm vi

**Làm:**
- 3 bảng tổng hợp + cách gán kệ lưu trong cấu hình.
- Máy chủ tự chốt số mỗi đêm, tự tính bù, tính lại sau khi nhập file KiotViet, nút "Tính lại".
- Màn Tồn kho (web + điện thoại) đúng bản xem trước, kể cả khung AI.
- Cài đặt › Kệ hàng.
- Nút "Tạo phiếu nhập (điền sẵn)".
- Thêm mục "Tồn kho" vào menu Tổng quan.

**Chưa làm (đợt sau):**
- Nhập báo cáo Xuất nhập tồn KiotViet → các ô "cùng kỳ" (đợt 2).
- Màn Kinh doanh chuyển sang đọc bảng tổng hợp (đợt 3).
- Sơ đồ 3D, kiểm kho trên màn này, đổi tên menu "Toàn cảnh cửa hàng" (khi đủ 5 màn).

## 3. Cơ sở dữ liệu

File: `supabase_migrations/044_inventory_summaries.sql` (tự chạy khi deploy) + chép vào `supabase_setup.sql`.

| Bảng | Một dòng = | Cột chính | Dung lượng ước tính |
|---|---|---|---|
| `inventory_day_group` | 1 nhóm hàng × 1 ngày | ngày, nhóm, số mã đang bày, số mã đủ / thiếu / gãy / hết, tổng đôi, tiền tồn (giá vốn), tiền tồn (giá bán), `taken_at`, `late` (chốt muộn) | ~180 nhóm × 365 ≈ 65 nghìn dòng/năm |
| `inventory_month_sku` | 1 mã × 1 cuối tháng | tháng, mã gộp (model), nhóm, đôi, giá vốn, tiền tồn | ~10 nghìn × 12 ≈ 120 nghìn dòng/năm |
| `inventory_month_group` | 1 nhóm × 1 tháng | tháng, nhóm, đôi bán, doanh thu, giá vốn bán ra, đôi nhập, tiền nhập, đôi nhập đã đủ 30 ngày + số bán được trong 30 ngày đó, tiền tồn đầu/cuối tháng, `source` (`app` / `kiotviet_xnt` cho đợt 2), `computed_at` | ~180 × 12 ≈ 2 nghìn dòng/năm |

- Khóa chính theo (ngày/tháng, nhóm/mã) → tính lại = ghi đè, không nhân đôi.
- Quyền: chỉ máy chủ ghi; app đọc qua API có `requireAuth`, giống các bảng hiện có.
- **Cách gán kệ** không cần bảng riêng: lưu trong `system_configs`, khóa `shelf_assignments` = `{ shelfCount, groups: { "<đường dẫn nhóm>": { shelf, face } } }`. Đổi gán kệ ghi `auditLog` (thêm vào `AUDITED_CONFIG_KEYS`).
- Trạng thái chốt số: `system_configs` khóa `inventory_summary_state` (ngày đã chốt gần nhất, các tháng cần tính lại).

## 4. Máy chủ

| File | Việc |
|---|---|
| `services/inventorySummary.ts` (mới) | `snapshotDay(ngày)`: chụp tồn hiện tại theo nhóm (+ theo mã nếu là ngày cuối tháng). `recomputeMonth(tháng)`: cộng đơn bán, trả hàng, phiếu nhập của tháng theo nhóm. `catchUp()`: tính bù. |
| `server.ts` | Thêm 1 vòng hẹn giờ (10 phút/lần, như các vòng đồng bộ hiện có): sau 23:50 mà hôm nay chưa chốt → chốt; khởi động lại máy → chốt bù hôm nay, tính lại các tháng đang chờ. |
| `routes/import.ts` | Sau khi nhập hóa đơn / trả hàng / chi tiết nhập hàng / doanh thu KiotViet thành công → đánh dấu các tháng có trong file "cần tính lại" và tính ngay ở nền. |
| `routes/inventory.ts` (mới) | `GET /api/inventory/summary` (đọc 3 bảng theo khoảng ngày) · `POST /api/inventory/recompute` (nút Tính lại; chỉ chủ/quản lý; ghi `auditLog`). |
| `routes/ai.ts` | `POST /api/ai/inventory-insight` — cùng khuôn với Kinh doanh: `requireAuth`, giới hạn 5 lần/phút, ≤12.000 ký tự, `claude-sonnet-4-6`, chỉ gửi số đã tính, không dữ liệu khách. |

**Giới hạn cần biết:** tồn kho của một ngày chỉ chụp được **vào lúc đó**. Nếu iMac tắt cả đêm, ngày đó được chụp lúc máy bật lại và đánh dấu "chốt muộn". Còn bán hàng và nhập hàng của mọi tháng luôn tính lại được từ dữ liệu gốc.

## 5. Giao diện

| File | Việc |
|---|---|
| `components/dashboard-ui/` (mới) | Tách khung, ô số, nhãn, bảng màu, khung AI dùng chung từ màn Kinh doanh. `BusinessDashboard.tsx` đổi sang dùng lại — **không đổi hình thức**. |
| `components/inventory/InventoryDashboard.tsx` (mới) | Màn Tồn kho theo bản xem trước: 5 ô số liệu cao bằng nhau · dải vàng "bán hàng tính đến ngày …" · sơ đồ kệ + danh sách mã của kệ đang chọn · Cần nhập lại (tick chọn) · Hàng chậm giữ vốn · Hiệu quả theo nhóm hàng · khung AI. |
| `components/settings/tabs/ShelfTab.tsx` (mới) + `SettingsCenter.tsx` | Cài đặt › Kệ hàng: số kệ, lọc "Chưa gán", tìm nhóm, tick nhiều nhóm gán cùng lúc, gán nhóm cha thì nhóm con theo, mặt kệ (không bắt buộc), xem nhanh theo kệ, nút Lưu. |
| `components/purchase/…` + `components/pos/useGoodsPurchase.ts` | Nhận danh sách "điền sẵn" (mã + số lượng) khi mở trang Nhập hàng từ màn Tồn kho. Vướng thì bản đầu: mở trang Nhập hàng kèm danh sách để nhập tay (đã thống nhất). |
| `constants/navigation.ts`, `components/MainContent.tsx` | Mục "Tồn kho" dưới "Kinh doanh". |

## 6. Công thức

File: `src/lib/inventoryMetrics.ts` (thuần tính toán, có bài kiểm tra), ghi vào `FORMULAS.md` mục mới.

- **Mốc tính**: các cửa sổ 14 / 30 / 45 ngày tính lùi từ **ngày cuối có số liệu bán hàng** (không phải hôm nay) khi số liệu cũ hơn 2 ngày.
- **Mã** = gộp biến thể size về mã cha (đã có `buildModels`). **Size**: còn 4–5 đôi đủ · 3 thiếu vài size · 1–2 gãy (đã có `SIZE_RULE`).
- **Tiền nằm trong hàng** = Σ tồn × giá vốn (mã tồn > 0); kèm Σ tồn × giá bán. Mã chưa có giá vốn đếm riêng và ghi chú.
- **Bán hết trong** = tiền nằm trong hàng ÷ (giá vốn bán ra 30 ngày ÷ 30).
- **Lô nhập bán hết sau 30 ngày** = Σ min(số bán trong 30 ngày kể từ ngày nhập, số nhập) ÷ Σ số nhập — chỉ lô đã đủ 30 ngày, tính theo từng mã. Ghi "từ N phiếu nhập"; quá ít phiếu → "chưa đủ phiếu nhập".
- **Hàng chậm** = mã còn hàng, 45 ngày không bán đôi nào, và nhập về trước mốc 45 ngày (hàng mới về không bị tính là chậm).
- **Cần nhập lại** = mã gãy size và bán ≥ 2 đôi trong 14 ngày. Đề xuất nhập = 5 − còn. Hết sau = còn ÷ (bán 14 ngày ÷ 14).
- **Kệ** = nhóm hàng → kệ theo Cài đặt; nhóm con theo nhóm cha trừ khi gán riêng; nhóm chưa gán → ô "Chưa gán". Màu kệ theo ngưỡng đang dùng ở mục "Cần bạn xử lý".
- **1 đồng vốn sinh lãi/năm** = lãi gộp 12 tháng ÷ tiền tồn bình quân các cuối tháng. Chưa đủ 12 tháng số chốt → tạm = lãi gộp 30 ngày × 12 ÷ tiền tồn hiện tại, ghi "ước tính theo 30 ngày".
- **Cùng kỳ năm trước**: hiện "chưa đủ dữ liệu" cho tới đợt 2 (hoặc khi đã có 12 tháng số chốt).

## 7. Kiểm tra

- Bài kiểm tra cho từng công thức và cho phần chốt/tính lại (ghi đè đúng, không nhân đôi, tính bù đúng ngày).
- `npx tsc --noEmit`, `npm test` toàn bộ.
- Trang xem thử trên điện thoại chạy bằng dữ liệu thật (đã ẩn danh) → user duyệt **trước khi deploy**.
- Sau deploy: kiểm tra bảng có dòng chốt đêm đầu tiên.

## 8. Thứ tự làm và điểm dừng để duyệt

1. Công thức + bài kiểm tra.
2. Bảng + máy chủ (chốt đêm, tính lại, API, AI).
3. Cài đặt › Kệ hàng.
4. Màn Tồn kho + tách phần dùng chung.
5. Trang xem thử → **user duyệt** → chuyển code về MacBook → user bấm deploy.

## 9. Rủi ro

| Rủi ro | Cách xử lý |
|---|---|
| iMac tắt qua đêm | Chụp bù lúc bật, đánh dấu "chốt muộn"; bán/nhập luôn tính lại được |
| Dữ liệu quá khứ đổi (nhập bù, sửa đơn) | Tính lại tự động các tháng bị ảnh hưởng + nút Tính lại |
| Giá vốn trên đơn cũ không đáng tin | Ưu tiên giá nhập từ phiếu nhập KiotViet khi có |
| Bảng phình to | Không lưu từng mã mỗi ngày; chỉ cuối tháng |
| Chưa nhập dữ liệu KiotViet mới | Các ô hiện "chưa đủ dữ liệu", không hiện số sai |
