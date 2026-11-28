# Tổng hợp Công thức Tính toán — CFO Brain 4.0

> Tài liệu này liệt kê TẤT CẢ công thức đang được sử dụng trong app, phân chia theo nhóm chức năng.
> Source code tham chiếu được ghi kèm mỗi công thức.

---

## 1. GIÁ VỐN & TỒN KHO

### 1.1 Giá nhập thực tế sau chiết khấu NCC (Effective Unit Price)

> Source: `businessLogic.inventory.ts` → `calcEffectiveUnitPrice()`

Khi phiếu nhập có chiết khấu toàn đơn từ nhà cung cấp, chiết khấu được phân bổ tỷ lệ theo giá trị từng dòng:

```
itemNetAmount = quantity × price - itemDiscount
itemOrderDiscount = round((itemNetAmount / itemsNetTotal) × billDiscountAmount)
effectiveUnitPrice = max(0, (itemNetAmount - itemOrderDiscount) / quantity)
```

Trong đó:
- `itemsNetTotal` = tổng `itemNetAmount` của tất cả dòng trong phiếu nhập
- `billDiscountAmount` = max(0, itemsNetTotal - totalAmount)

### 1.2 Giá vốn bình quân gia quyền — WAC (Weighted Average Cost)

> Source: `businessLogic.inventory.ts` → `calculateNextImportPrice()` (mode `average`)
> Source: `reportCalculations.ts` → `buildCostHistory()`

```
newWAC = round((currentStock × currentWAC + importQty × effectiveUnitPrice) / (currentStock + importQty))
```

Quy tắc đặc biệt:
- `currentStock ≤ 0` → `newWAC = effectiveUnitPrice` (bắt đầu lại)
- Lần nhập đầu tiên của sản phẩm → `currentWAC` khởi tạo = `effectiveUnitPrice`
- Bán hàng giảm tồn kho nhưng **không thay đổi WAC**
- Trả hàng (khách trả) tăng tồn kho nhưng **không thay đổi WAC**

### 1.3 Giá vốn cố định (Fixed Cost Method)

> Source: `businessLogic.inventory.ts` → `calculateNextImportPrice()` (mode `fixed`)

```
newImportPrice = currentImportPrice > 0 ? currentImportPrice : incomingPrice
```

Giữ nguyên giá vốn hiện tại. Ngoại lệ: sản phẩm mới (giá vốn = 0) thì lấy giá nhập lần đầu.

### 1.4 Giá trị phiếu nhập hàng

> Source: `reportCalculations.ts` → `getTransactionAmount()`

```
transactionValue = quantity × max(0, price - discount)
```

---

## 2. DOANH THU & LỢI NHUẬN

### 2.1 Doanh thu đơn hàng

> Source: `reportCalculations.ts` → `calcOrderRevenue()`

```
revenue = totalAmount - discount        (đơn bán)
revenue = -totalAmount                  (đơn trả)
```

**Nguồn `totalAmount`/`discount` tại POS** (Source: `components/pos/POSComputer.tsx`, hàm dựng `newOrder`):

```
itemsDiscountTotal = Σ (item.discount × item.quantity)     — giảm giá áp riêng từng dòng sản phẩm
totalAmount = Σ item.total (đã net item-discount) + itemsDiscountTotal   — TỔNG GỘP TRƯỚC mọi giảm giá
discount    = (giảm giá hóa đơn + khuyến mãi tự động) + itemsDiscountTotal — TỔNG CẢ 2 loại giảm giá
```

Trước 2026-08-13, `totalAmount`/`discount` chỉ tính phần giảm giá HÓA ĐƠN (nút "Giảm giá" bên phải khung thanh toán) — giảm giá áp riêng từng sản phẩm (click vào ô đơn giá trong giỏ) bị bỏ sót hoàn toàn, khiến `revenue_records.discount` luôn thiếu/sai khi nhân viên chỉ dùng giảm giá theo sản phẩm (`netRevenue`/lợi nhuận gộp không bị ảnh hưởng, chỉ riêng khoản mục "Giảm giá" báo cáo sai). Đã sửa để cộng dồn đủ cả 2 loại — xem HISTORY.md 2026-08-13.

### 2.2 Doanh thu thuần

> Source: `reportCalculations.ts` → `addOrderAmount()`

```
netRevenue = revenue - returnedValue
```

### 2.3 Giá vốn hàng bán (COGS)

> Source: `reportCalculations.ts` → `getSalesProfitRowsByDate()`

Thứ tự ưu tiên lấy giá vốn cho mỗi sản phẩm trong đơn:

```
1. WAC từ costHistory (tại thời điểm bán)    ← tính từ phiếu nhập
2. item.importPrice (từ dữ liệu KiotViet)    ← fallback
3. product.importPrice (giá nhập hiện tại)    ← fallback cuối
```

```
COGS = Σ (unitCost × quantity)    cho tất cả item trong đơn
```

### 2.4 Lợi nhuận gộp

> Source: `reportCalculations.ts` → `getSalesProfitRowsByDate()`

```
profit = revenue - COGS
```

### 2.5 Tiền trả khách (Refund)

> Source: `reportCalculations.ts` → `getSalesHorizontalRowsByDate()`

```
returnRefund = |order.finalAmount|       (đơn trả hàng)
```

### 2.6 Import KiotViet — Doanh thu theo ngày ("Chi tiết hóa đơn")

> Source: `routes/importParsers.ts` → `parseInvoiceDetailRow()`, `orderRevenue()`, `accumulateInvoiceDayAgg()`
> Đầu vào: file Excel "Chi tiết hóa đơn" KiotViet. Mỗi đơn dedup theo mã HĐ.

Doanh thu mỗi đơn (`orderRevenue`):

```
rev = đơn trả thuần (mã "TH")           → -Tổng tiền hàng
      đơn ĐỔI/trả (có "Mã trả hàng" c11) → "Khách đã trả"  (col 42, đã net hàng đổi)
      đơn bán thường                     → "Khách cần trả" (col 41, ghi nhận ĐỦ kể cả COD chưa thu)

netRev  += rev
profit  += rev
totalGross   += Tổng tiền hàng   (col 38, chỉ đơn bán)
returnsGross += |Tổng tiền hàng|  (chỉ đơn trả thuần)
```

- **Đơn trả** nhận diện CHỈ qua mã bắt đầu `TH`. Hóa đơn bán có "Mã trả hàng" (col 11)
  là đơn **BÁN** liên kết phiếu đổi/trả (sửa BUG: trước đây nhận nhầm thành đơn trả → hiện số âm).
- **Tại sao 2 cơ sở khác nhau:** đơn bán thường lấy "Khách cần trả" (ghi nhận đủ, đúng kế toán,
  khớp KiotViet, không hụt đơn online/COD chưa thu). Đơn đổi/trả lấy "Khách đã trả" để tự trừ
  phần hàng khách đổi lại (vì file "Phiếu trả hàng" KHÔNG được import riêng).
- Đơn lưu vào `pos_orders` với `discount = max(0, Tổng tiền hàng − rev)`, `finalAmount = rev`
  → `calcOrderRevenue` (mục 2.1) ra đúng doanh thu cho mọi báo cáo UI.
- **Để khớp KiotViet 100%:** import THÊM file "Phiếu trả hàng" (xem 2.7) — trừ doanh thu theo
  "Đã trả khách". Đã kiểm chứng tháng 05/2026: hóa đơn 294.105.000 − phiếu trả 435.000 =
  **293.670.000**, khớp đúng số "Doanh thu" KiotViet.

### 2.7 Import KiotViet — Phiếu trả hàng ("Danh sách chi tiết phiếu trả hàng")

> Source: `routes/importParsers.ts` → `resolveReturnColumns()` + `parseReturnRow()`
> Endpoint: `/api/import/kiotviet-returns`. Mỗi phiếu trả → 1 đơn `pos_orders` với `is_return = true`.

**Doanh thu đơn trả** (khớp KiotViet):

```
doanh thu giảm = -|Đã trả khách|     (col 19 — tiền mặt THỰC hoàn)
```

- Lưu `total_amount = |Đã trả khách|` → `calcOrderRevenue` (đơn trả = −totalAmount) ra đúng
  −tiền hoàn. Đơn **ĐỔI hàng** (hoàn 0) → doanh thu giảm **0** (đúng: đổi hàng không sinh/mất doanh thu).
- KHÔNG trừ theo "Tổng tiền hàng trả" (giá trị hàng) — sẽ trừ thừa rất nhiều (hàng đổi). Giá trị
  hàng lưu trong `items` + `notes` để đối chiếu/tồn kho.

**Thành tiền dòng** (line item):

```
lineTotal = có cột "Thành tiền"/"Thành tiền trả"  → giá trị cột đó
            chỉ có cột "Giá bán" (đơn giá)         → |Giá bán| × quantity
```

- Phải dùng **"Thành tiền"** (line total), KHÔNG dùng "Giá bán" (đơn giá) (BUG #7 đã sửa).

---

## 3. LƯƠNG & NHÂN SỰ

### 3.1 Thâm niên

> Source: `businessLogic.payroll.ts` → `calculateSeniority()`

```
seniorityDays = floor((targetDate - joinDate) / 86400000) + 1
```

Tính cả ngày gia nhập (inclusive). Mốc tham chiếu: ngày 15 hàng tháng.

### 3.2 Xác định bậc lương

> Source: `businessLogic.payroll.ts` → `determineCurrentPolicy()`

Logic **Top-Down Range Matching**:
1. Nếu nhân viên có `assignedPolicyId` → dùng policy đó
2. Nếu không → sắp xếp policy theo `startThreshold` giảm dần
3. Tìm policy đầu tiên mà `seniorityDays ∈ [startThreshold, endThreshold)`
4. `endThreshold = 0` được hiểu là vô cực (∞)

### 3.3 Lương cơ bản

> Source: `businessLogic.payroll.ts` → `calculateEmployeePayroll()`

**Lương theo tháng:**
```
basicActual = round((baseSalary / daysInMonth) × workingDays)
```

**Lương theo ngày (giờ):**
```
basicActual = round((baseSalary / 11) × totalHoursWorked)
```

Trong đó `11` = số giờ 1 ca chuẩn.

### 3.4 Phụ cấp

> Source: `businessLogic.payroll.ts` → `calculateEmployeePayroll()`

**Lương tháng:**
```
allowance = round((chuyenCan + veSinh + cskh + nhaO) × proRateFactor) + round(comToi × workingDays)
proRateFactor = workingDays / daysInMonth
```

**Lương ngày:**
```
allowance = round(comToi × workingDays)
```

Phụ cấp bị mất nếu vi phạm kỷ luật tương ứng (chuyên cần, vệ sinh, CSKH, nhà ở, cơm tối).

### 3.5 Lương trách nhiệm

```
responsibilityPay = round((responsibilityAllowance / daysInMonth) × workingDays)
```

Điều kiện: phải được phê duyệt (`isResponsibilityApproved`) VÀ không bị tước do vi phạm.

### 3.6 Hoa hồng (Commission)

```
commissionPay = round(totalSalesAmount × (commissionRate / 100))
```

### 3.7 Tăng ca (Overtime)

```
otHours = totalOvertimeMinutes / 60
otPay = round(otHours × otRate)
```

### 3.8 Thưởng thâm niên

```
seniorityBonus = floor(seniorityDays / 365) × seniorityBonusPerYear
```

Chỉ áp dụng cho nhân viên chính thức (`seniorityDays ≥ 30`).

### 3.9 Thưởng ngày lễ

```
holidayBonus = monthHolidaysCount × (baseSalary / daysInMonth)     (lương tháng)
holidayBonus = monthHolidaysCount × baseSalary                      (lương ngày)
```

Chỉ tính nếu nhân viên đi làm ngày lễ đó.

### 3.10 Thưởng Tết

Thưởng trước Tết:
- 28 Tết (có mặt): `carAllowance`
- 29 Tết (có mặt): `bonus29Tet`
- 30 Tết (có mặt): `bonus30Tet`
- Ngày extra trước Tết (đi đủ tất cả): `beforeTetExtraBonus`

Thưởng sau Tết:
- Ngày mùng (có mặt): `lixiBonus`
- Ngày extra sau Tết (đi đủ tất cả): `afterTetExtraBonus`

### 3.11 Phạt kỷ luật

> Source: `businessLogic.payroll.ts` → `calculateEmployeePayroll()`

Parse từ `ViolationType.fine1/fine2/fine3`:
- Pattern `XYZk` → `XYZ × 1000` VNĐ
- Số cuối cùng < 1000 → nhân 1000
- Số cuối cùng ≥ 1000 → giữ nguyên

### 3.12 Lương thực nhận (Net Pay)

```
rawNet = basicActual + allowance + responsibilityPay + otPay + commissionPay
       + seniorityBonus + holidayBonus + tetBonus
       - disciplinaryDeduction - shortageAmount - totalAdvance

available = max(0, rawNet)
cfDeduction = min(available, carryForwardDebt)
netPay = available - cfDeduction

newDebtThisPeriod = max(0, -rawNet)
carryForwardDebtOut = carryForwardDebt - cfDeduction + newDebtThisPeriod
```

Lương âm → chuyển thành nợ kỳ sau, trừ dần khi có lương dương.

### 3.13 Chuyên cần — Điều kiện mất phụ cấp

> Source: `businessLogic.payroll.ts` → `shouldCutAttendanceAllowanceByLeave()`

```
mấtChuyênCần = (nghỉ phép > 1 ngày) HOẶC (nghỉ không phép > 0 ngày)
```

---

## 4. PHÂN TÍCH TÀI CHÍNH

### 4.1 Biên lợi nhuận ròng (Net Margin)

> Source: `businessLogic.revenue.ts` → `calculateFinancialHealthScore()`

```
netProfit = totalGrossProfit - totalOpEx
netMargin = (netProfit / totalRevenue) × 100
```

### 4.2 Doanh thu trên nhân viên (RPE)

> Source: `businessLogic.revenue.ts` → `calculateStaffProductivity()`

```
RPE = totalRevenue / activeStaffCount
```

### 4.3 Tỷ lệ quỹ lương

```
payrollRatio = (totalPayroll / totalRevenue) × 100
```

### 4.4 Điểm hòa vốn (Break-Even)

> Source: `businessLogic.revenue.ts` → `calculateExpenseAnalysis()`

```
variableRatio = (totalCOGS + variableCosts) / totalRevenue
contributionMarginRatio = 1 - variableRatio
breakEvenRevenue = totalFixedCosts / contributionMarginRatio
safetyMargin = ((totalRevenue - breakEvenRevenue) / totalRevenue) × 100
```

`totalFixedCosts` = chi phí cố định + khấu hao + lãi vay.

### 4.5 Hòa vốn theo ngày

> Source: `businessLogic.revenue.ts` → `calculateDailyBreakEven()`

```
dailyFixedCost = monthlyFixedCosts / daysInMonth
dailyBreakEvenRevenue = dailyFixedCost / (grossMarginPercent / 100)
progress = min((currentRevenue / dailyBreakEvenRevenue) × 100, 100)
```

### 4.6 Điểm sức khỏe tài chính

> Source: `businessLogic.revenue.ts` → `calculateFinancialHealthScore()`

```
baseScore = 70
+ 15 nếu netMargin > 20%
+ 10 nếu coverageRatio > 50%
score ∈ [0, 100]
```

### 4.7 Độ phủ đội sale (Coverage Ratio)

```
coverageRatio = (totalConsultedSales / totalRevenue) × 100
```

---

## 5. PHÂN TÍCH CHIẾN LƯỢC

### 5.1 Phân loại ABC (theo doanh thu tích lũy)

> Source: `businessLogic.revenue.ts` → `calculateSeasonalityAnalysis()`

Sắp xếp nhóm hàng theo doanh thu giảm dần, tính % tích lũy:

```
≤ 70% tích lũy → Nhóm A (chủ lực)
≤ 90% tích lũy → Nhóm B (trung bình)
> 90% tích lũy → Nhóm C (đuôi dài)
```

### 5.2 Ma trận BCG

> Source: `businessLogic.revenue.ts` → `calculateSeasonalityAnalysis()`

```
avgRevenue = totalAllRevenue / numberOfGroups
avgGrowth = mean(growthRate của tất cả nhóm)

growthRate = (secondHalfRevenue - firstHalfRevenue) / firstHalfRevenue × 100
```

| | Tăng trưởng cao | Tăng trưởng thấp |
|---|---|---|
| **Thị phần cao** | ⭐ Star | 🐄 Cash Cow |
| **Thị phần thấp** | ❓ Question Mark | 🐕 Dog |

### 5.3 KPI nhân viên bán hàng

> Source: `businessLogic.revenue.ts` → `calculateMarketingPerformance()`

```
mean = totalSales / numberOfStaff
variance = Σ(staffSales - mean)² / numberOfStaff
kpiMin = max(mean - √variance, mean × 0.5)
kpiMax = mean(top 20% performers)
```

- `≥ kpiMax` → **Elite**
- `≥ kpiMin` → **Safety**
- `< kpiMin` → **Under**

**Attribution chủ cửa hàng**: ô chọn người bán trên POS có 1 lựa chọn giả `OWNER_STAFF_ID` = `'OWNER'` (tên hiển thị "Ngô Thành Du" — `OWNER_STAFF_NAME`, `components/shared/staff.ts`) — dùng khi chủ cửa hàng tự bán mà không muốn gắn doanh số cho một nhân viên thật. Đây KHÔNG phải bản ghi trong bảng `employees` nên không lọt vào `mean`/`variance`/`kpiMin`/`kpiMax` ở trên hay vào `totalStoreSales` ở mục 5.4 — `buildPosSalesRecordsForDate`/`buildPosSalesRecordUpsertsForDate` (`src/lib/posSalesAttribution.ts`) lọc bỏ các dòng `employeeId === OWNER_STAFF_ID` trước khi ghi vào bảng `sales_records`. Riêng báo cáo cuối ngày (`EndOfDayReport` → `calculateStaffSalesForDate`) vẫn hiển thị đúng dòng "Ngô Thành Du" để đối soát tổng doanh thu trong ngày.

### 5.4 Xếp hạng nhân viên

> Source: `businessLogic.payroll.ts` → `calculateStaffRanking()`

```
contribution = (staffSalesAmount / totalStoreSales) × 100
```

Sắp xếp theo `totalAmount` giảm dần, gán rank 1, 2, 3...

---

## 6. BENCHMARKS NGÀNH (MIS)

> Source: `businessLogic.revenue.ts` → `calculateMISMetrics()`

| Chỉ số | Mục tiêu | Ngưỡng cảnh báo | Ngưỡng nguy hiểm |
|---|---|---|---|
| Giá vốn (COGS) | 65% | > 65% | > 75% |
| Nhân sự (Labor) | 12% | > 12% | > 18% |
| Mặt bằng (Rent) | 10% | > 10% | > 15% |
| Marketing | 5% | > 5% | > 8% |
| Vận hành (OpEx) | 30% | > 30% | > 40% |

Tất cả tính theo % trên doanh thu.

**Hotspots**: So sánh chi phí kỳ hiện tại vs kỳ trước, lấy top 3 danh mục tăng nhiều nhất.

---

## 7. BÁO CÁO

### 7.1 Báo cáo cuối ngày

> Source: `reportCalculations.ts` → `getEndOfDayReportRows()`

```
invoiceCount = số đơn bán (không phải trả hàng)
invoiceRevenue = Σ calcOrderRevenue(đơn bán)
returnCount = số đơn trả hàng
returnValue = Σ |totalAmount| (đơn trả)
netRevenue = invoiceRevenue - returnValue
```

### 7.2 Báo cáo nhà cung cấp

> Source: `reportCalculations.ts` → `getSupplierReportRows()`

```
importValue = Σ getTransactionAmount(phiếu nhập)
returnValue = Σ getTransactionAmount(phiếu trả NCC)
netValue = importValue - returnValue
```

### 7.3 Báo cáo hàng hóa

> Source: `reportCalculations.ts` → `getGoodsReportRows()`

Theo từng sản phẩm:
```
quantity = Σ item.quantity (đơn bán)
revenue = Σ (item.quantity × item.price - item.discount)
returnQuantity = Σ item.quantity (đơn trả)
returnValue = Σ (item.quantity × item.price) (đơn trả)
```

---

## PHỤ LỤC: Phân loại chi phí

> Source: `businessLogic.revenue.ts` → `getCategoryType()`

Truy vết danh mục cha cao nhất (root category), phân loại theo tên/ID:

| Root category | Loại |
|---|---|
| `cat-fixed` / chứa "cố định" | Fixed |
| `cat-depreciation-root` / chứa "khấu hao" | Depreciation |
| `cat-interest-root` / chứa "lãi vay" / "lãi ngân hàng" | Interest |
| Chứa "giá vốn" / "cogs" | COGS |
| Còn lại | Variable |

Nhân sự luôn được tính là chi phí **cố định** (fixed) trong phân tích hòa vốn.

---

## 8. KHÁCH HÀNG

### 8.1 Mã khách hàng (Customer Code)

> Source: `CustomerListPage.tsx` → `codeMap` useMemo

```
code = "KH" + padStart(index + 1, 6, '0')
```

Khách hàng được sắp xếp theo `id` (alphabetical), rồi đánh mã tự tăng: KH000001, KH000002...
Mã này tạo ở frontend, không lưu trong database.

### 8.2 Doanh thu khách hàng (Order Stats — Tổng bán / Trả hàng)

> Source: `CustomerListPage.tsx` → `orderStats` useMemo
> Source: `reportCalculations.ts` → `calcOrderRevenue()`

```
sold = Σ calcOrderRevenue(đơn bán)              cho tất cả đơn bán của khách
returned = Σ |totalAmount|                       cho tất cả đơn trả hàng của khách
```

Trong đó `calcOrderRevenue`:
```
revenue = totalAmount - discount                 (đơn bán)
discount = |order.discount|                       (nếu có)
         = max(0, totalAmount - finalAmount)      (nếu không có discount field)
```

- `sold` = tổng doanh thu đơn bán (hiển thị cột "Tổng bán")
- `returned` = tổng giá trị trả hàng (dùng `|totalAmount|`, không dùng finalAmount)

### 8.3 Doanh thu thuần khách hàng (Net Spent)

> Source: `CustomerListPage.tsx` → `totals.net`
> Source: `CustomerDetailPage.tsx` → `netSpent`

```
netSpent = sold - returned
```

Hiển thị cột "Trừ trả hàng" trong trang danh sách.

### 8.4 Doanh thu theo khoảng thời gian (Spent in Range)

> Source: `CustomerListPage.tsx` → `spentInRangeMap` useMemo

```
spentInRange = Σ calcOrderRevenue(đơn bán trong [spentFrom, spentTo])
```

Chỉ tính đơn bán (không tính trả hàng), chỉ đơn trong khoảng ngày filter.
Dùng khi user filter "Tổng bán" kết hợp với "Thời gian".

### 8.5 Ngày giao dịch cuối (Last Transaction)

> Source: `CustomerListPage.tsx` → `lastTransactionMap` useMemo

```
lastTransaction = max(order.date)    cho tất cả đơn của khách (bán + trả)
```

So sánh bằng `new Date().getTime()`, lấy đơn có ngày lớn nhất.

### 8.6 Nợ từng đơn hàng (Order Debt)

> Source: `routes/data.ts` → `GET /api/data/customer-stats` (tính ở server, xem ghi chú 8.7)
> Source: `CustomerDetailPage.tsx` → `customerDebt` (vẫn tính client, vì đã có sẵn orders của riêng khách đó qua `apiService.fetchOrdersForCustomer`)

```
orderDebt = finalAmount - cashReceived        (đơn bán thường)
orderDebt = -(finalAmount - cashReceived)     (đơn trả hàng, is_return = true)
```

Trong đó:
- `finalAmount` = giá trị đơn hàng sau chiết khấu (`pos_orders.final_amount`)
- `cashReceived` = số tiền khách đã trả (`pos_orders.cash_received`, lấy từ cột "Khách đã trả" trong KiotViet)
- Đơn trả hàng (`is_return = true`, prefix TH): nợ bị trừ (khách trả hàng → giảm nợ)

### 8.7 Nợ hiện tại của khách hàng (Customer Debt)

> Source: `routes/data.ts` → `GET /api/data/customer-stats` (route backend, dùng cho trang Danh sách khách hàng)
> Source: `CustomerDetailPage.tsx` → `customerDebt` + `DebtTab` (tính client, riêng cho 1 khách)
> **Hai nơi PHẢI dùng đúng cùng công thức này** — nếu lệch, danh sách/chi tiết/bảng lịch sử hiện số khác nhau.
>
> **[2026-08-21] Chuyển tính toán từ client sang server**: trước đây `CustomerListPage.tsx` tự kéo
> TOÀN BỘ `pos_orders` về trình duyệt rồi tính `debtStats`/`orderStats`/`lastTransactionMap` bằng JS
> mỗi lần mở trang — đây là lý do trang Khách hàng chậm hơn hẳn trang Hàng hoá dù ít bản ghi hơn
> (Hàng hoá dùng data đã bootstrap sẵn + phân trang, không fetch thêm). Nay route
> `GET /api/data/customer-stats` (service-role, `requireAuth`) làm đúng công thức bên dưới bằng
> Node, phân trang `pos_orders` + `customer_debt_history` ở server, trả về 1 dòng tổng hợp/khách
> thay vì toàn bộ đơn hàng. `apiService.fetchCustomerStats()` cache kết quả 60s (tránh gọi lại mỗi
> lần chuyển tab qua lại). Công thức toán học KHÔNG đổi, chỉ đổi nơi tính.

```
recordDelta  = Σ ( type === 'repay' ? -amount : +amount )
               trên customer_debt_history của khách,
               LOẠI bản ghi type='debt' có orderId khớp 1 đơn còn tồn tại
customerDebt = max(0, Σ orderDebt + recordDelta)            cho tất cả đơn + bản ghi của khách đó
```

Quy tắc:
- Nợ tính từ **toàn bộ đơn hàng** (all-time) **cộng** các bản ghi điều chỉnh thủ công (`customer_debt_history`)
- Bản ghi `customer_debt_history`: "Thu nợ" và "Ghi giảm nợ" là `type='repay'` (trừ nợ); "Điều chỉnh" có thể `repay` hoặc `debt` tùy chênh lệch so với nợ hiện tại
- **[FIX 2026-08-14] Tránh đếm trùng**: khi bán nợ qua POS (Ghi nợ khách hàng), hệ thống ghi CẢ HAI: (1) đơn hàng với `cashReceived=0` → đã cộng đủ vào `orderDebt`, VÀ (2) 1 bản ghi `customer_debt_history` type='debt' cùng `orderId`, `amount` = đúng khoản chưa thu đó (dùng để hiển thị lịch sử/audit). Nếu cộng cả 2 → nợ hiển thị gấp đôi thực tế. Bản ghi `debt` có `orderId` trỏ tới đơn edit (khi sửa đơn tăng nợ) cũng bị loại theo cùng lý do — `finalAmount`/`cashReceived` sau khi sửa đã phản ánh đúng số nợ mới nhất của đơn đó.
  - Chỉ **điều chỉnh nợ thủ công** (không có `orderId`, tạo từ trang Chi tiết khách hàng — "Điều chỉnh", "Ghi giảm nợ") và **mọi khoản thu nợ** (`type='repay'`, không phản ánh lại vào `cashReceived` của đơn) mới được cộng từ `customer_debt_history`.
  - Nếu đơn hàng gắn với 1 bản ghi `debt` bị xóa khỏi hệ thống (huỷ đơn...), bản ghi đó không còn bị loại nữa (orderId không khớp đơn nào còn tồn tại) → tự động được tính lại từ `customer_debt_history`, tránh mất nợ khi đơn gốc biến mất.
- Nợ **không được âm** (floor ở 0) — khách trả thừa / ghi giảm quá tay không tạo credit, khớp logic KiotViet
- Chỉ tính đơn + bản ghi có `customerId` khớp với `pos_customers.id`

### 8.8 Tổng nợ trang danh sách khách hàng

> Source: `CustomerListPage.tsx` → `totals.debt` (cộng từ `debtStats` Map, dữ liệu lấy từ `GET /api/data/customer-stats`)

```
totalDebt = Σ customerDebt    cho tất cả khách trong danh sách đã filter
```

Vì `debtStats` Map chỉ chứa khách có nợ > 0, khách nợ ≤ 0 tự động = 0.

### 8.9 Tổng doanh thu trang danh sách

> Source: `CustomerListPage.tsx` → `totals.spent`, `totals.net` (cộng từ `orderStats` Map, dữ liệu lấy từ `GET /api/data/customer-stats`)

```
totalSpent = Σ (orderStats[customerId].sold)       cho tất cả khách đã filter
totalNet   = Σ (sold - returned)                   cho tất cả khách đã filter
```

### 8.10 Xác định đơn trả hàng (isReturn)

> Source: `apiService.ts` → `inferIsReturnOrder()`

```
isReturn = explicit === true
         OR orderCode bắt đầu bằng "TH" (regex /^TH/i)
         OR finalAmount < 0
```

Ưu tiên giá trị `is_return` từ database, fallback theo mã đơn và giá trị.

### 8.11 Nguồn dữ liệu `cashReceived`

> Source: `apiService.ts` → `mapPosOrderRow()`, `routes/import.ts`

- Cột `cash_received` trong bảng `pos_orders` (Supabase)
- Import từ KiotViet Excel: cột "Khách đã trả" (thường index 42 trong format "Chi tiết hóa đơn" và "kiotviet-invoices")
- Tìm cột động bằng `col('Khách đã trả', 42)` — ưu tiên tên cột, fallback index 42
- Mapping: `cash_received` (DB) → `cashReceived` (frontend) qua `mapPosOrderRow()`
- Nếu `cash_received` = null trong DB → `cashReceived` = undefined → tính như 0
- `POS_ORDER_BOOTSTRAP_DAYS = 0` → load toàn bộ đơn hàng (không giới hạn ngày)

---

## 9. Khách đặt (customerOrders) — Tính tự động từ đơn đặt hàng

> Source: `components/pos/GoodsInventory.tsx` → `pendingOrdersMap` + `enrichProduct()`

### 9.1 Công thức

```
pendingQuantity(productId) = SUM(item.quantity)
  WHERE order.status = 'pending'
  AND item.productId = productId

customerOrders(productId) = MAX(pendingQuantity, importedValue)
```

- `importedValue`: giá trị `customerOrders` gốc trên sản phẩm (từ KiotViet import hoặc nhập tay)
- `pendingQuantity`: tổng số lượng sản phẩm trong các đơn đặt hàng đang chờ (`status = 'pending'`)
- Lấy `MAX` để không bỏ sót: nếu KiotViet có số lớn hơn thì giữ, nếu app có nhiều đơn hơn thì dùng số app

### 9.2 Nguồn dữ liệu

- `posOrders` (bảng `pos_orders`) — filter `status = 'pending'`
- `posProducts.customerOrders` — giá trị import gốc (fallback)

### 9.3 Nơi hiển thị

- Cột "Khách đặt" trong bảng danh sách hàng hoá (`GoodsProductRow.tsx`)
- Panel chi tiết sản phẩm → bảng tồn kho chi nhánh (`GoodsProductDetailPanel.tsx`)
- Tính "Tồn dự kiến" = stock - customerOrders

### 9.4 Quy tắc đặc biệt

- Cơ chế import KiotViet vẫn được giữ nguyên — giá trị import lưu trên field `customerOrders` của sản phẩm
- Giá trị hiển thị được tính realtime (computed) tại thời điểm render, không ghi đè lên database
- Khi đơn đặt hàng hoàn thành hoặc huỷ, `pendingQuantity` tự động giảm

---

## 10. SHOPEE — BÁO CÁO XUẤT KHO (InventoryOutTab)

> Source: `components/revenue/InventoryOutTab.tsx`

### 10.0 PiShip = Phí bảo vệ người bán (đã xác minh bằng dữ liệu thật 2026-07-08)

Cột **"Phí PiShip"** = giá trị Shopee field **`SELLER_PROTECTION_FEE`** (Shopee hiển thị
"Phí dịch vụ PiShip"), KHÔNG phải phí vận chuyển. Bot (`shopee-monitor/bots/orders.js` +
`backfill-fees-fast.js`) trích từ `seller_income_breakdown.breakdown → FEES_AND_CHARGES →
SELLER_PROTECTION_FEE`. Trước 2026-07-06 bot dò khóa `PISHIP_FEE`/`PISHIP_SERVICE_FEE`
(không tồn tại trong JSON Shopee) → luôn = 0.

**Xác minh 2026-07-08**: đối chiếu trực tiếp với screenshot Shopee đơn `2607072XFTWSWH` —
fetch lại đúng đơn này bằng field `SELLER_PROTECTION_FEE` cho ra `piship_fee = -2.700` và
`escrow_amount = 208.085`, **khớp tuyệt đối** (từng đồng) với "Phí dịch vụ PiShip" và
"Doanh thu đơn hàng ước tính" Shopee hiển thị. Field này **KHÔNG cố định giá trị ở mọi đơn**
(một số đơn = 0 thật, không phải lỗi quét) — khác giả định ban đầu "đơn nào cũng có".
Việc sửa field cũng làm `total_fee` khớp đúng `FEES_AND_CHARGES` (trước đây thiếu khoản
bảo vệ người bán).

**Công thức đối chiếu (đơn mẫu, khớp Shopee)**:
```
Doanh thu ước tính = Tổng tiền SP − Phụ phí (cố định+PiShip+dịch vụ+xử lý GD) − Thuế (VAT+TNCN)
208.085            = 299.000        − 86.430                                   − 4.485
```
Phí vận chuyển (`ACTUAL_SHIPPING_FEE`) không nằm trong công thức trên vì Shopee đã bù
(`SHIPPING_REBATE_FROM_SHOPEE`) về **net 0** ở đơn thành công — không cần cột riêng trong
`calcPlatformNet()`.

### 10.0b Phí Ads Shopee = AMS_COMMISSION_FEE (thêm 2026-07-08)

**Nguyên nhân lệch 65-81% đơn, 12-15k đ/đơn so với escrow thật**: thiếu field
Shopee **`AMS_COMMISSION_FEE`** (Ads Management System) — phí hoa hồng quảng cáo
Shopee tự trừ theo **TỪNG đơn cụ thể** do Shopee Ads mang lại. Khác hoàn toàn với
cột `adsCost` hiện có (ngân sách QC user tự nhập tay, phân bổ theo ngày — xem §10.2b).

Bot (`shopee-monitor/bots/orders.js`, `backfill-fees-fast.js`) trích từ
`seller_income_breakdown.breakdown → FEES_AND_CHARGES → AMS_COMMISSION_FEE`, lưu
cột `ams_commission_fee` (SQLite) → prorate theo tỷ trọng giá trị SKU (như §10.3)
→ `shopee_ads_fee` (Supabase, cột `shopeeAdsFee` phía app).

**Lưu ý khi đọc dữ liệu**: `shopeeAdsFee = 0` có thể là **giá trị đúng** (đơn hữu
cơ — không đến từ quảng cáo), không nhất thiết là lỗi/thiếu dữ liệu.

> ⚠️ **Tiêu chí "đơn hiệu quả" KHÔNG còn dựa vào `shopeeAdsFee > 0`.** User chốt
> 2026-07-09: đơn hiệu quả = đơn có `status ∈ {OK, SHIPPING}` (đã giao / đang giao)
> — xem §10.2b. Lý do đổi: `shopeeAdsFee` (từ AMS_COMMISSION_FEE) đồng bộ trễ vài
> ngày do Shopee quyết toán chậm, khiến các ngày gần nhất luôn phân bổ ra 0.

### 10.1 Sàn Thanh Toán (Platform Net)

```
Sàn Thanh Toán = Giá trị đơn
               − Phí cố định (platformFee)
               − PiShip = phí bảo vệ người bán (pishipFee)
               − Phí dịch vụ vận chuyển (freeshipExtra)
               − Phí thanh toán (paymentFee)
               − VAT (vatTax)
               − Thuế TNCN (personalIncomeTax)
               − Affiliate fee (affiliateFee)
               − Phí Ads Shopee = AMS_COMMISSION_FEE (shopeeAdsFee)  ← thêm 2026-07-08
```

Source: `calcPlatformNet()` — chỉ tính cho **đơn thành công** (OK/SHIPPING); đơn khác = 0.
Không bao gồm chi phí quảng cáo tự nhập tay (`adsCost`, xem §10.2b) và vận hành.

### 10.2 Lợi Nhuận (Net Profit) — theo loại đơn (cập nhật 2026-07-11)

> **Source (2026-07-11, nguồn DUY NHẤT)**: `src/lib/shopeeProfit.ts` —
> `shopeeOrderKind()`, `calcShopeePlatformNet()`, `calcShopeeNetProfit()`.
> Mọi nơi (UI hiển thị `InventoryOutTab.tsx`, job phân bổ QC `routes/adsSpendSync.ts`,
> 3 đường ghi + nhập tay + **luồng import Excel** trong `useShopeeInventoryOut.ts`)
> đều import từ đây — KHÔNG chép lại.
> Trước 2026-07-11, 3 đường ghi frontend dùng bản cũ thiếu PiShip/VAT/TNCN/Phí Ads
> Shopee và không phân nhánh đơn hủy/hoàn → cột `net_profit` lưu trên Supabase lệch
> với số hiển thị (audit 2026-07-11 mục A, đã sửa). Audit lần 3 cùng ngày phát hiện
> thêm đường thứ 5 (import Excel) còn sót bản inline: đơn hoàn ghi 0 thay vì
> −(PiShip + Vận hành) và giá vốn quên nhân số lượng — đã đưa về công thức chuẩn.

Phân loại theo `status`, `calcShopeeNetProfit()`:

| Loại đơn | status | Lợi nhuận |
|---|---|---|
| **Thành công** | `OK`, `SHIPPING` | Sàn TT − Giá gốc×SL − QC (adsCost) − Thuế QC (adsTax) − Phí Vận Hành (handlingFee) |
| **Giao thất bại / Hoàn hàng** | `FAILED`, `RETURN`, `RETURNED` | **−(PiShip + Phí Vận Hành)** — lỗ thuần, **không trừ giá gốc** (hàng về kho) |
| **Huỷ chưa giao / chờ / thất lạc** | `CANCEL`, `PENDING`, `LOST` | **0** |

Giá gốc (`importPrice`) tra theo SKU từ `shopeeSourceData`.

Quy tắc hiển thị cột theo loại đơn:
- **Thành công**: hiện đủ mọi phí + doanh thu.
- **Lỗ ship (FAILED/RETURN/RETURNED)**: CHỈ hiện **PiShip + Phí Vận Hành**; các phí Shopee khác, Khách TT, Sàn TT, SL = 0; Lợi Nhuận = −(PiShip + Phí Vận Hành).
- **Huỷ/chờ/thất lạc**: mọi cột tiền = 0, SL = 0.
- Nếu SKU không tìm thấy trong `shopeeSourceData` → Giá gốc = 0 (không lỗi).
- Lợi Nhuận âm → màu đỏ (`text-rose-600`); dương → xanh (`text-emerald-700`).
- Badge LÃI/LỖ: đơn huỷ/chờ/thất lạc → hiện trạng thái (xám); còn lại → **LÃI**/**LỖ** theo dấu tổng lợi nhuận cả đơn.
- Tổng (footer) tính lại theo đúng các quy tắc trên (không cộng phí của đơn không phát sinh).

### 10.2b Phân bổ chi phí QC theo ngày cho đơn hiệu quả (cập nhật 2026-07-09)

> Source: `components/revenue/useShopeeInventoryOut.ts` → `handleDistributeAdsCost()`
> (`isEffectiveOrder`, `ADS_TAX_RATE`; netProfit tính qua `calcShopeeNetProfit()`
> của `src/lib/shopeeProfit.ts` từ 2026-07-11)

User nhập tổng chi QC thực tế của 1 ngày (từ Shopee Ads Manager, nhập tay). Hệ
thống chia số tiền này **chỉ cho các đơn "hiệu quả"** trong ngày đó — đơn hiệu quả
= đơn có **`status ∈ {OK, SHIPPING}`** (đã giao hoặc đang giao). Đơn huỷ/hoàn/giao
thất bại/thất lạc/chờ xử lý **không** gánh phí QC.

```
đơn_hiệu_quả(ngày)   = { đơn trong ngày | status ∈ {OK, SHIPPING} }
adsCost(mỗi đơn hiệu quả) = tổng_QC_ngày / số_lượng(đơn_hiệu_quả)
adsCost(đơn không hiệu quả) = 0
adsTax(mỗi đơn) = adsCost × 8%     (ADS_TAX_RATE, user chốt 2026-07-10)
```

Nếu ngày không có đơn hiệu quả nào → không có cơ sở phân bổ, tất cả giữ `adsCost = 0`.

**Quyết định 2026-07-08**: trước đây chia đều tổng QC/ngày cho **mọi** đơn trong
ngày, khiến đơn không phát sinh doanh thu bị tính lỗ sai. User chốt: chỉ đơn hiệu
quả gánh **toàn bộ** phí QC của ngày.

**Đổi tiêu chí 2026-07-09**: trước dùng `shopeeAdsFee > 0` để nhận diện đơn hiệu
quả, nhưng field này đồng bộ trễ vài ngày (Shopee quyết toán chậm) → các ngày gần
nhất luôn ra 0. Chuyển sang dùng `status` (OK/SHIPPING) — có ngay khi đơn phát sinh.

Việc tự động lấy tổng chi QC/ngày trực tiếp từ Shopee Ads Manager (thay vì user
nhập tay) — xem §10.2c, đã triển khai 2026-07-09 cho 2 shop hiện có.

### 10.2c Tự động lấy + phân bổ tiền QC theo ngày/shop (thêm 2026-07-09)

> Source: `routes/adsSpendSync.ts` → `runAdsSpendSync()`, gọi mỗi 30 phút từ `server.ts`
> (biến `ADS_SPEND_SYNC_INTERVAL`). Bot lấy dữ liệu: `src/adsReport.js` (`getAdsSpendSnapshot`)
> trong repo `shopee-monitor` (**không nằm trong repo này**, xem `[[reference_bot_deploy_imac]]`).

Thay vì user nhập tay tổng chi QC/ngày (§10.2b), bot Shopee tự động lấy con số
này từ API ví quảng cáo Shopee (`pas/v1/wallet/get` → `ads_expense_today.total`,
chia 100000 ra VNĐ) cho **từng shop riêng** (trước đây input chỉ có 1 ô chung
cho cả 2 shop).

```
total_spend(ngày, shop) = ads_expense_today.total / 100000   (từ API Shopee Ads)
đơn_hiệu_quả(ngày, shop) = { đơn trong ngày | platform = shop AND status ∈ {OK, SHIPPING} }
adsCost(mỗi đơn hiệu quả) = total_spend(ngày, shop) / số_lượng(đơn_hiệu_quả)
```

Công thức phân bổ giống hệt §10.2b, chỉ thêm điều kiện lọc theo `platform`.
Chạy lặp lại mỗi 30 phút trong ngày nên tự "làm mới" (true-up) khi
`ads_expense_today` tăng dần hoặc có đơn hiệu quả mới phát sinh — không cộng dồn,
mỗi lần chạy tính lại từ đầu.

Lưu vào bảng `shopee_ads_daily_spend` (date, platform, total_spend,
effective_orders_count) — nguồn dữ liệu tham chiếu cho lịch sử chi QC/ngày/shop.

Mỗi lần chạy, job ghi lại **4 cột** cho từng đơn thay đổi: `ads_cost`, `ads_tax`,
`handling_fee`, và `net_profit` (tính qua `calcShopeeNetProfit()` của
`src/lib/shopeeProfit.ts` — công thức chuẩn dùng chung, từ 2026-07-11). Các đơn
thay đổi của cùng 1 ngày được gom **batch upsert 1 request** (trước 2026-07-11
update từng dòng — lỗi giữa chừng để ngày ở trạng thái nửa cập nhật). Điều kiện
bỏ qua (`unchanged`) so cả `net_profit` nên đơn cũ tự được true-up khi công thức
đổi, kể cả khi `ads_cost` vốn đã đúng.

**Giới hạn đã biết**:
- UI (`InventoryOutTab.tsx` → `calcNetProfit()`) vẫn tính lại `netProfit` client-side
  mỗi lần render, không đọc cột `net_profit` lưu sẵn — nên cột này chủ yếu phục vụ
  file export CSV và query báo cáo. Vì job đã ghi `net_profit` (khác mô tả cũ),
  cột này KHÔNG còn "lag" như trước.
- Backfill dữ liệu quá khứ (`backfill-ads-spend.js` trong repo bot) chỉ lấy được
  lô giao dịch mặc định Shopee trả về (chưa xác định được tham số phân trang của
  `transaction_history/get`), KHÔNG phải toàn bộ lịch sử vài tuần/tháng.

### 10.2d Lưu giao dịch gốc ví quảng cáo để phân tích sau (thêm 2026-07-09)

> Source: `getAdsSpendSnapshot()` (`src/adsReport.js` trong repo bot) → `runAdsSpendSync()` (`routes/adsSpendSync.ts`)

Mỗi lần đồng bộ (30 phút/lần), ngoài việc ghi `total_spend` vào
`shopee_ads_daily_spend` (§10.2c), hệ thống còn lưu **từng giao dịch gốc** của
Ví Quảng cáo (nạp/trừ tiền, kèm `transaction_type` — vd
`manual_product_deduction_roi_two_bidding`) vào bảng `shopee_ads_wallet_transactions`
(migration 033), dedup theo `(platform, transaction_id)`.

Mục đích: dữ liệu thô để phân tích sau này (tổng nạp/chi theo tuần/tháng, theo
loại hình quảng cáo...) — KHÔNG dùng cho việc tự động phân bổ `ads_cost` (đó là
việc của `shopee_ads_daily_spend`, §10.2c).

**Lợi ích phụ**: vì chạy đều 30 phút/lần và dedup theo transaction_id, bảng này
tự tích lũy thành lịch sử ngày càng đầy đủ theo thời gian — gần như giải quyết
được giới hạn phân trang ở trên, miễn phát sinh dưới ~10-20 giao dịch mỗi 30
phút. Không backfill ngược được giao dịch xảy ra TRƯỚC khi tính năng này chạy.

**Đã verify bằng dữ liệu thật (2026-07-08, staging)**: 10 giao dịch lưu đúng,
toàn bộ giao dịch `deduction` của Shopee 2 đều thuộc loại
`manual_product_deduction_roi_two_bidding` — xác nhận đây là ROI-2.0 auto-bidding,
khớp với phần `product_ads_auto_bidding` trong `ads_expense_today` (§10.2c).

### 10.3 Đơn nhiều sản phẩm khác nhau — chia phí theo tỷ trọng giá trị (thêm 2026-07-05)

> Source: `routes/inventoryOutSync.ts` → `mapOrderToRows()`

1 đơn Shopee có thể chứa nhiều sản phẩm khác nhau (`items[]` từ bot, lấy từ
`order_item_list.order_items` của Shopee). Mỗi sản phẩm → 1 dòng riêng trong
`shopee_inventory_out` (key `order_id + sku`). Shopee chỉ trả phí (hoa hồng/vận
chuyển/thuế/PiShip) ở **cấp đơn**, không tách theo từng sản phẩm → chia theo
**tỷ trọng giá trị** (subtotal = đơn giá × số lượng) của từng sản phẩm trong đơn:

```
subtotal(sp_i)     = price(sp_i) × quantity(sp_i)
tổng_subtotal      = Σ subtotal(sp_i) toàn đơn
tỷ_trọng(sp_i)     = subtotal(sp_i) / tổng_subtotal   (nếu tổng_subtotal = 0 → chia đều 1/số_sản_phẩm)

sale_price(sp_i)       = subtotal(sp_i)  (nếu có giá; fallback: tỷ_trọng × giá đơn cũ)
customer_paid(sp_i)    = tỷ_trọng × buyer_paid (cấp đơn)
platform_fee(sp_i)     = tỷ_trọng × commission_fee (cấp đơn)
freeship_extra(sp_i)   = tỷ_trọng × service_fee
payment_fee(sp_i)      = tỷ_trọng × transaction_fee
piship_fee(sp_i)       = tỷ_trọng × piship_fee
shopee_ads_fee(sp_i)   = tỷ_trọng × ams_commission_fee   ← thêm 2026-07-08
vat_tax(sp_i)          = tỷ_trọng × vat_tax (cấp đơn)
personal_income_tax(sp_i) = tỷ_trọng × pit_tax (cấp đơn)
```

Ví dụ: đơn 388.700đ có SP A (giá 250.000đ) + SP B (giá 138.700đ) → tỷ trọng
A ≈ 64%, B ≈ 36% → phí hoa hồng của đơn chia theo đúng tỷ lệ đó cho từng dòng.

Giá + phân loại (`price`/`variation`) từng sản phẩm lấy từ API Shopee
`get_order_income_components` → `order_item_list.order_items[].price/model_name`
(field `price` cùng scale ÷100000 như các field tiền khác trong bot).

---

## 11. HỦY PHIẾU TRẢ & XÓA ĐƠN (SOFT-DELETE) — thêm 2026-07-04

### 11.1 Xóa đơn bán = soft-delete (không xóa khỏi DB)

> Source: `services/posOrderService.ts` → `deletePosOrder()`

Đơn bị "xóa" chuyển `status = 'cancelled'`, vẫn xem lại được ở trang Hóa đơn qua lọc
"Đã hủy". **Đơn cancelled bị loại khỏi TOÀN BỘ tính toán**: doanh thu, doanh số NV,
thống kê khách hàng, báo cáo, POS (chọn đơn sửa/trả), AI agent, recalculate backend.

Phép đảo khi hủy đơn bán:
```
tồn kho          += quantity từng item        (qua RPC delete_inventory_transaction_with_stock_v2)
revenue_records  -= buildRevenueDelta(đơn)    (delta đảo dấu, atomic theo ngày bán)
customer.totalSpent -= finalAmount            (clamp ≥ 0)
customer.points     -= pointsEarned           (clamp ≥ 0)
customer.debtAmount -= Σ(debt) − Σ(payment)   (các dòng customer_debt_history có orderId, bị xóa kèm)
sales_records    = tính lại cả ngày, loại đơn đã hủy
```

Điểm lọc tập trung: `components/MainContent.tsx` → `activeData`/`activePosOrders`
(mọi trang tính toán nhận orders đã lọc cancelled — trừ trang Hóa đơn/Trả hàng cần
hiển thị lịch sử). Backend: các query `pos_orders` thêm
`.or('status.is.null,status.neq.cancelled')`.

### 11.2 Hủy phiếu trả hàng

> Source: `services/posOrderService.ts` → `processCancelReturn()` (phiếu TH chuẩn)
> và `processCancelLegacyReturnTransaction()` (phiếu kiểu cũ chỉ có inventory transaction)

Phiếu trả chuyển `status = 'cancelled'`. Phép đảo (nghịch đảo đúng của `processReturnOrder`):
```
tồn kho:  hàng TRẢ (lineType ≠ 'exchange')  → TRỪ lại kho (khách lấy lại hàng)
          hàng ĐỔI (lineType = 'exchange')  → CỘNG lại kho (hàng đổi quay về)
          — cả 2 qua RPC delete theo tx.type đã lưu; hàng trả đã bán tiếp → RPC chặn (exception)
revenue_records += negate(buildReturnRevenueDelta)   (atomic theo ngày phiếu)
customer.points     += floor(Σ item trả có allowPoints / pointsRate)
customer.totalSpent += totalReturnValue − totalExchangeValue   (clamp ≥ 0)
sales_records = tính lại cả ngày (phiếu cancelled đóng góp 0)
```
Bản sao inventory transaction `status='cancelled'` được giữ lại làm lịch sử kho.

### 11.3 Doanh số NV với phiếu trả (fix POS-RETURN-01)

> Source: `src/lib/posSalesAttribution.ts` → `calculateOrderStaffSales()`

```
Phiếu POS native (items có lineType):
  extraPaid = max(0, Σ total hàng đổi − Σ total hàng trả)   — trả thuần → 0
Đơn import KiotViet (không lineType):
  extraPaid = max(0, finalAmount)                            — fallback duy nhất
```
Phiếu trả thuần POS lưu `finalAmount` DƯƠNG = tiền hoàn khách (FIX C2) — **không**
được đọc là "khách bù thêm". Doanh số NV chỉ tăng khi khách thật sự bù tiền đổi hàng.

### 11.4 Guard chống trả trùng

> Source: `src/lib/returnGuards.ts` → `getReturnedQuantitiesForOrder()`

```
SL còn được trả (mỗi SP) = SL mua gốc − Σ SL đã trả ở các phiếu trước (chưa hủy)
```
Nguồn "đã trả": phiếu TH có `original_order_id` = đơn gốc (migration 025; phiếu cũ
match qua notes chứa mã đơn) + inventory transaction 'Return' kiểu cũ có
`referenceId` = đơn gốc. Đơn trả đủ toàn bộ → chặn mở tab trả hàng.

### 11.5 Guard sửa đơn đã có phiếu trả liên kết (ORDERS-EDIT-02)

> Source: `services/posOrderService.ts` → `editPosOrder()` (check nhanh phía client)
> **+ `edit_pos_order_tx()` SQL** (`supabase_migrations/028_edit_pos_order_tx.sql`,
> nguồn sự thật — verify độc lập, không tin dữ liệu client gửi lên), dùng chung
> `getReturnedQuantitiesForOrder()` ở 11.4

`editPosOrder()` tính lại tồn kho theo delta (SL CŨ vs SL MỚI của đơn đang sửa),
độc lập với phiếu trả đã xử lý trước đó. Sửa SL xuống THẤP HƠN số đã trả sẽ làm
tồn kho bị cộng trùng phần phiếu trả đã cộng lại rồi:
```
Chặn khi: SL mới (mỗi SP) < SL đã trả của SP đó (tính theo 11.4)
Cho phép: SL mới ≥ SL đã trả — vẫn đúng vì 2 phép tính (sửa đơn + phiếu trả) độc lập
          nhưng không chồng lấn phần đã trả
```
Vi phạm → throw lỗi chặn lưu, không đụng tới tồn kho/doanh thu (guard chạy trước
mọi bước ghi dữ liệu — cả ở JS lẫn RPC SQL đều chặn độc lập).

### 11.6 Sửa đơn (`editPosOrder`) — RPC `edit_pos_order_tx` [TXN-RPC-01]

> Source: `services/posOrderService.ts` → `editPosOrder()` +
> `supabase_migrations/028_edit_pos_order_tx.sql`

Toàn bộ hoàn/áp tồn kho + xóa/ghi nợ + ghi đè đơn + đảo doanh thu chạy trong 1
transaction DB (RPC), thay vì chuỗi nhiều lời gọi mạng cũ:
```
Tồn kho mới (mỗi SP) = Tồn hiện tại + SL đơn CŨ (hoàn lại) − SL đơn MỚI (trừ lại)
Delta doanh thu ròng = −buildRevenueDelta(đơn CŨ, cogsCũ) + buildRevenueDelta(đơn MỚI, cogsMới)
                        (gộp 1 delta duy nhất — ngày bán giữ nguyên, không tính 2 lần)
```
`inventory_transactions` của đơn CŨ bị **xóa hẳn** (không đánh dấu cancelled) và
ghi transaction Sale MỚI theo items đã sửa — khác cơ chế "cancelled" của xóa/hủy
trả vì sửa đơn là ghi đè, không phải hoàn tác.

**Ngoài phạm vi RPC** (vẫn 2 lời gọi mạng thật riêng qua `updateSurgical` sau khi
RPC xong): cập nhật điểm/hạng khách hàng (`computeNewTier()` đọc cấu hình
localStorage, server không truy cập được) và tính lại `sales_records` ngày đó.

### 11.7 Tạo đơn (`processPlaceOrder`) — RPC `place_pos_order_tx` [TXN-RPC-01 — hoàn tất]

> Source: `services/posOrderService.ts` → `processPlaceOrder()` +
> `supabase_migrations/029_place_pos_order_tx.sql`

Insert order + ghi inventory transaction & trừ tồn kho + ghi nợ (nếu bán nợ) +
cộng dồn doanh thu chạy trong 1 transaction DB (RPC), thay chuỗi nhiều lời gọi
mạng + cơ chế rollback thủ công từng bước cũ:
```
Tồn kho mới (mỗi SP) = Tồn hiện tại − SL đơn (gộp theo SP nếu 1 SP xuất hiện nhiều dòng)
COGS = Σ (importPrice mỗi item × SL) — importPrice ưu tiên client gửi, fallback
       import_price hiện tại của SP trong DB nếu client không gửi
```
Không trùng với RPC `pos_mobile_checkout` (mục 019, dành riêng POS mobile — staff
cố định, tier tính cứng trong SQL) — `place_pos_order_tx` giữ nguyên order đã
dựng sẵn từ client (giá/PTTT/giảm giá đã tính ở POSComputer, không tính lại).

**Ngoài phạm vi RPC** (vẫn 2 lời gọi mạng thật riêng qua `updateSurgical` sau khi
RPC xong): cập nhật điểm/hạng khách hàng và tính lại `sales_records` ngày đó —
cùng ranh giới với `edit_pos_order_tx`.

Với luồng này, **TXN-RPC-01 hoàn tất toàn bộ 4 luồng** (xóa đơn, hủy phiếu trả,
sửa đơn, tạo đơn) — không còn luồng POS nào dùng chuỗi nhiều lời gọi mạng +
rollback thủ công phía client.

---

## 12. TỔNG QUAN MỚI — "Bố cục mới" (LAYOUT-SIDEBAR-01) — thêm 2026-10-17

> Source: `src/lib/overviewMetrics.ts` (test: `tests/unit/overviewMetrics.test.ts`).
> Chỉ hiện khi người dùng chọn **Bố cục mới** (Cài đặt → Giao diện → Bố cục). Màn Tổng quan cũ (`OverviewPage.tsx`) giữ nguyên công thức của nó.
> Dữ liệu đầu vào: `posOrders` đã tải sẵn (60 ngày gần nhất, đã bỏ đơn `cancelled`), `posProducts`, `inventoryTransactions`, `/api/alerts`.

### 12.1 Doanh thu & lãi gộp

Không tự tính lại — gọi `getSalesProfitRowsByDate(orders, products, range, { status: 'completed' }, inventoryTransactions)` (cùng hàm Báo cáo bán hàng, xem 2.1–2.4), nên **doanh thu = tiền hàng − giảm giá − tiền trả hàng** và **giá vốn theo thứ tự WAC → item.importPrice → product.importPrice**.

```
Doanh thu hôm nay        = revenue(hôm nay)
So sánh                  = (hôm nay − cùng thứ tuần trước) / cùng thứ tuần trước      (null nếu tuần trước = 0)
Doanh thu 7 ngày         = Σ revenue(6 ngày trước … hôm nay);  so với 7 ngày liền trước
Lãi gộp tháng            = Σ profit(ngày 1 … hôm nay);  Biên = lãi gộp / doanh thu tháng
Biên tháng trước         = chỉ hiện khi đơn đã tải phủ từ ngày 1 tháng trước (earliest order ≤ ngày 1)
Tỷ trọng cuối tuần       = Σ revenue(T7 + CN, 28 ngày) / Σ revenue(28 ngày)
```

### 12.2 Quy tắc size theo mã

Mỗi mã (mỗi màu) nhập 5 đôi:

```
tồn ≥ 4  → đủ size        tồn = 3 → thiếu vài size
tồn 1–2  → gãy size        tồn ≤ 0 → hết hàng (không tính là "đang bày")
```

- Mẫu chia size thành biến thể (`parentId`): **cộng tồn các biến thể về mã cha** rồi mới xếp loại — nếu không mỗi size 1 đôi bị tính nhầm là gãy size.
- Bỏ hàng `Inactive` và `productType = 'Dịch vụ'`; bỏ dòng cha `isParent` (chỉ là tiêu đề).
- **Mã bán chạy** = bán ≥ 2 đôi trong 14 ngày (chỉ đơn bán hoàn thành).

### 12.3 Sức khỏe kệ

- Chia theo ô **Vị trí** (`product.location`) nếu ≥ 50% mã đang bày đã có vị trí; ngược lại tạm chia theo **nhóm hàng** (cấp cuối của `categoryPath`) và màn hình nhắc người dùng điền Vị trí.

```
tỷ lệ gãy      = số mã gãy / số mã đang bày trên kệ
tỷ lệ chưa đủ  = (số mã gãy + số mã thiếu vài size) / số mã đang bày
Gãy size nhiều nếu tỷ lệ gãy ≥ 30%
Thiếu vài size nếu tỷ lệ chưa đủ ≥ 20%
Còn lại: Đủ size
```

### 12.4 Việc cần xử lý (giai đoạn 1 — tính tại chỗ, chưa có bảng "việc")

| Việc | Điều kiện | Ảnh hưởng lớn khi |
|---|---|---|
| Kệ gãy size | Kệ ở mức "Gãy size nhiều" — lấy tối đa 3 kệ nhiều mã gãy nhất | Có ít nhất 1 mã gãy size là mã bán chạy |
| Cảnh báo hệ thống | Mỗi dòng từ `/api/alerts` (tồn thấp, nợ NCC quá hạn, doanh thu giảm) | `severity = critical` |
| Chưa đồng bộ | `offlinePendingCount > 0` | Luôn |
| Hàng chậm | Còn hàng, **0 đôi bán trong 45 ngày**, và mã đã có ≥ 45 ngày (theo `createdAt` hoặc lần nhập gần nhất) | — |

- "Hàng chậm" **chỉ tính khi đơn đã tải phủ đủ 45 ngày**, để không báo nhầm.
- "Dự kiến hết" = tồn của các mã gãy / (số đôi bán 7 ngày ÷ 7), làm tròn ngày.
- Sắp xếp: ảnh hưởng lớn trước; cùng mức thì Kệ → Đồng bộ → Cảnh báo → Hàng chậm.

### 12.5 Gợi ý cải thiện (theo quy tắc, chưa dùng AI)

```
với mỗi nhóm hàng có ≥ 3 mã gãy:
  tỷ trọng gãy = mã gãy của nhóm / tổng mã gãy
  tỷ trọng mã  = mã đang bày của nhóm / tổng mã đang bày
chọn nhóm có (tỷ trọng gãy − tỷ trọng mã) lớn nhất, với tỷ trọng gãy ≥ 25% và chênh > 10 điểm
```

Chỉ hiện khi có ≥ 10 mã đang bày và ≥ 3 mã gãy. Nếu tỷ trọng cuối tuần (12.1) ≥ 35% thì thêm câu nhắc bổ sung size trước cuối tuần. Luôn ghi nguồn số liệu dưới gợi ý.

---

## 13. MÀN KINH DOANH (BUSINESS-SCREEN-01) — thêm 2026-10-18

> Source: `src/lib/businessMetrics.ts` → `buildBusinessSummary()`, `buildMoneyPosition()`, `buildGroupMargins()`, `findMarginDrag()` (test: `tests/unit/businessMetrics.test.ts`). Màn hình: `components/business/BusinessDashboard.tsx` (menu Tổng quan → Kinh doanh).
> Dữ liệu đầu vào: `revenue_records` (tải hết, có từ 03/2023), đơn `pos_orders` của tháng đang xem (có sẵn nếu trong 60 ngày gần nhất, ngoài ra tải riêng qua `apiService.fetchPosOrdersByDateRange`), `pos_products`, `inventory_transactions`, `expense_records`, `supplier_debts` (tải hết — xem 13.6), `system_configs.monthly_targets`.

### 13.1 Doanh thu & ngày so sánh

```
doanh thu ngày D = revenue_records.netRevenue của ngày D (cộng nếu nhiều dòng)
                   nếu ngày D chưa có dòng nào → doanh thu từ đơn của tháng (hàm báo cáo 2.1)
ngày so sánh     = hôm nay                      (tháng hiện tại)
                 = ngày cuối có dữ liệu         (tháng mà dữ liệu dừng giữa chừng, vd đến 10/07)
                 = ngày cuối tháng              (tháng đã qua, đủ dữ liệu)
doanh thu tháng  = Σ doanh thu ngày 1 … ngày so sánh
```

- Chọn kỳ bằng dải nút **Hôm nay · Tuần này (Thứ Hai–Chủ nhật) · Tháng này · Năm nay · Tùy chỉnh**; "Tùy chỉnh" mở popup chọn nhanh cũ (hôm qua, tuần/tháng/quý/năm trước, âm lịch…) và lịch "Chọn từ ngày – đến ngày". Bấm cột biểu đồ 12 tháng = kỳ tùy chỉnh.
- Kỳ mặc định khi mở màn: **luôn là tháng này** (kể cả khi chưa có số liệu). Dữ liệu cũ hơn 2 ngày → hiện dải nhắc "nhập file KiotViet"; nếu kỳ đang xem nằm sau ngày có số liệu cuối cùng, dải nhắc có thêm nút "Xem tháng M/YYYY" (tháng gần nhất có số liệu).

### 13.2 Mục tiêu tháng

Lưu ở `system_configs` key `monthly_targets` = `{ "YYYY-MM": { revenue, grossMarginPct? } }` (không cần bảng mới). Mỗi lần lưu ghi `audit_logs` (`table_name = system_configs`, `record_id = monthly_targets`).

**Mục tiêu mặc định (chưa đặt riêng):** mục tiêu doanh thu = **doanh thu cả tháng cùng kỳ năm trước** (`targetSource = 'last-year'`), không có mục tiêu biên lãi. Năm trước không có dữ liệu → không có mục tiêu. Màn ghi rõ "Mục tiêu = cả tháng M/YYYY · Đặt mục tiêu riêng".

**Mục tiêu riêng (đặt tay):** nhập theo **% tăng so với cùng tháng năm trước** (nút nhanh 0/+5/+10/+15/+20%, gõ được số âm) hoặc gõ thẳng số triệu — hai ô tự đổi theo nhau:
```
doanh thu mục tiêu = doanh thu cả tháng cùng kỳ năm trước × (1 + % tăng / 100)
% tăng             = (doanh thu mục tiêu / doanh thu cả tháng cùng kỳ năm trước − 1) × 100
```
Vẫn lưu **số tiền** (`monthly_targets[YYYY-MM].revenue`), không lưu %. Màn hiện "Mục tiêu riêng: +X% so với tháng M/YYYY · Sửa mục tiêu" (X tính lại từ số tiền đã lưu). Nút "Về mặc định (bằng năm ngoái)" xóa mục tiêu riêng của tháng. Ô biên lãi gộp mong muốn ẩn sau "+ Thêm mục tiêu biên lãi" (mở sẵn nếu tháng đó đã đặt).

```
tiến độ doanh thu = doanh thu tháng / mục tiêu
tiến độ thời gian = ngày so sánh / số ngày của tháng
trạng thái        = Vượt tiến độ nếu (tiến độ doanh thu − tiến độ thời gian) > 3 điểm
                    Chậm tiến độ nếu < −3 điểm, còn lại Đúng tiến độ
cần mỗi ngày      = max(0, mục tiêu − doanh thu tháng) / số ngày còn lại     (chỉ tháng hiện tại)
```

### 13.3 So cùng kỳ (tháng này so với cùng tháng các năm trước)

```
cùng kỳ năm N    = Σ doanh thu tháng đó năm N, ngày 1 … ngày so sánh   (Tháng 2 tự cắt theo số ngày thật)
% thay đổi       = (doanh thu tháng − cùng kỳ) / cùng kỳ                (null nếu năm đó không có dữ liệu)
lũy kế năm       = Σ từ 01/01 đến ngày so sánh của tháng đang xem; so với cùng khoảng năm trước
dự kiến cả tháng = doanh thu tháng + (cả tháng năm trước − cùng kỳ năm trước) × (doanh thu tháng / cùng kỳ năm trước)
```

- Biểu đồ 12 tháng × 3 năm: cột = doanh thu cả tháng; tháng tương lai hoặc không có dữ liệu thì để trống (không vẽ 0). Tháng đang xem chưa hết thì tô nhạt.
- Tết rơi vào T1 hoặc T2 tùy năm → ghi chú xem gộp hai tháng.

### 13.4 Lãi gộp, chi phí, lãi ròng, hòa vốn

```
lãi gộp, doanh thu bán hàng = getSalesProfitRowsByDate(đơn tháng, …, status completed)   (cùng hàm báo cáo 2.1–2.4)
biên lãi gộp     = lãi gộp / doanh thu bán hàng
chi phí tháng    = Σ expense_records.amount có date trong tháng (nhóm theo category)
lãi ròng tạm tính = lãi gộp − chi phí tháng           (chỉ hiện khi tháng có ≥ 1 khoản chi phí)
doanh thu hòa vốn = chi phí tháng / biên lãi gộp
ngày qua hòa vốn  = ngày đầu tiên lãi gộp cộng dồn ≥ chi phí tháng
```

- **Không dùng** `revenue_records.grossProfit` / `totalCogs`: dữ liệu cũ có tháng giá vốn = 0 và lãi âm (đã kiểm tra bản sao lưu 18/10/2026).
- Chưa tải đủ đơn của tháng → không hiện lãi gộp/lãi ròng/hòa vốn (ghi "chưa đủ dữ liệu", không bịa).
- Sổ chi phí tháng có < 3 khoản → nhắc "lãi ròng có thể cao hơn thực tế".
- Lương: chỉ tính khi đã ghi vào sổ chi phí (không cộng thêm `payroll_records` để tránh tính trùng).

### 13.5 Vì sao biên lãi thấp (theo nhóm hàng — ước tính)

> **Cập nhật 2026-10-18 (BUSINESS-AI-01):** màn dùng `analyzeMarginDrags()` thay cho `findMarginDrag()` — xem 13.7. Phần dưới giữ để tham khảo.

```
theo nhóm (cấp cuối categoryPath, biến thể theo mã cha), đơn bán hoàn thành trong tháng, bỏ phiếu trả:
  doanh thu nhóm = Σ item.total
  giá vốn nhóm   = Σ số lượng × (item.importPrice, không có thì giá nhập hiện tại)
chọn nhóm: tỷ trọng doanh thu ≥ 10% và biên ≤ biên chung − 8 điểm; lấy nhóm biên thấp nhất
biên nếu bỏ nhóm = (doanh thu còn lại − giá vốn còn lại) / doanh thu còn lại
```

Chỉ để tìm nguyên nhân — con số lãi gộp chính thức vẫn ở 13.4. Ghi rõ "ước tính theo giá nhập" trên màn.

### 13.6 Tiền đang nằm ở đâu (số hiện tại, không theo tháng)

```
tiền trong hàng = Σ tồn × giá nhập (mã còn hàng, biến thể cộng về mã cha — 12.2)
bán hết trong   ≈ tiền trong hàng / (giá vốn bán ra của tháng đang xem / ngày so sánh)
nợ NCC          = Σ theo từng NCC (nhập + điều chỉnh − trả − chiết khấu); chỉ cộng NCC còn nợ > 0
```

- `supplier_debts` đổi từ "2000 dòng mới nhất" sang **tải hết** (`fetchAllRows`) — prod đã có > 2000 dòng, cắt bớt làm mất giao dịch cũ → nợ sai (ảnh hưởng cả trang Nhà cung cấp).
- Số dư tiền mặt/ngân hàng: **chưa có nguồn đáng tin** (Sổ quỹ chỉ cộng đơn 60 ngày + chi phí, không có quỹ đầu kỳ) → màn ghi rõ "chưa được theo dõi", không hiện số.


---

## 14. KỲ XEM & ÂM LỊCH (BUSINESS-PERIOD-01, LUNAR-01) — thêm 2026-10-18

> Source: `src/lib/periods.ts` (`classifyPeriod`, `shiftPeriod`, `comparePeriodsOf`, `monthsOfPeriod`), `src/lib/lunarCalendar.ts`, `src/lib/businessMetrics.ts` → `buildBusinessSummary({ period, … })`. Test: `tests/unit/businessMetrics.test.ts`, `tests/unit/lunarCalendar.test.ts`.
> Mục 13 vẫn đúng cho kỳ **tháng**; mục này mở rộng ra mọi kỳ. Màn Kinh doanh chọn kỳ bằng dải nút **Hôm nay · Tuần này · Tháng này · Năm nay · Tùy chỉnh** (nút "Tùy chỉnh" = popup chọn ngày giống trang Báo cáo, `TimeFilter` với `customTrigger`). Từ 19/10/2026 đã bỏ nút ‹ ›.

### 14.1 Âm lịch Việt Nam

- Thuật toán thiên văn Hồ Ngọc Đức, **múi giờ +7** (khác lịch Trung Quốc +8 ở vài năm, vd Tết 2007: VN 17/02, TQ 18/02).
- Tháng âm = từ mùng 1 đến ngày trước mùng 1 tháng sau (29 hoặc 30 ngày). Năm âm = từ **Tết** đến ngày trước Tết năm sau. Có tháng nhuận (vd năm 2025 nhuận tháng 6).
- Các nút "(âm lịch)" trong popup chọn ngày **trước đây chỉ là tháng/năm dương** — nay tính đúng âm lịch, áp dụng cho mọi trang dùng `TimeFilter` (Báo cáo, Chi phí, Phân tích…).

### 14.2 Đoán loại kỳ từ "từ ngày – đến ngày"

```
từ = đến                                   → Ngày
từ là thứ Hai, đến = Chủ nhật             → Tuần
từ = ngày 1, đến = cuối tháng             → Tháng
từ = 1/1, 1/4, 1/7, 1/10, đến = cuối quý  → Quý
từ = 1/1, đến = 31/12                      → Năm
từ = mùng 1 âm, đến = cuối tháng âm        → Tháng âm
từ = Tết, đến = trước Tết năm sau          → Năm âm
còn lại                                    → Khoảng tự chọn
```
Kỳ đang chạy (đến ngày = hôm nay) cũng được nhận ra, vd 01/10 – 18/10 = Tháng 10. `shiftPeriod` (lùi/tiến đúng một kỳ cùng loại, không tiến quá hôm nay) vẫn còn trong code nhưng màn hiện không dùng.

### 14.3 Ngày cuối được tính

```
ngày cuối = min(cuối kỳ, hôm nay, ngày cuối có dữ liệu bán hàng nếu nó nằm trong kỳ)
```
Áp dụng cả cho kỳ đang chạy: dữ liệu dừng giữa kỳ (chưa nhập KiotViet) thì so cùng kỳ chỉ đến ngày đó, không đem vài ngày có số so với cả kỳ.

### 14.4 So sánh theo loại kỳ

| Kỳ | So với |
|---|---|
| Tháng / quý / năm | Cùng kỳ 1 và 2 năm trước (dời đúng ngày dương; 29/2 → 28/2) |
| Tháng âm / năm âm | Cùng tháng âm / năm âm 1 và 2 năm trước (Tết rơi đúng chỗ) |
| Ngày | Cùng thứ tuần trước (−7 ngày) và cùng thứ năm ngoái (−364 ngày) |
| Tuần | Tuần trước và cùng tuần năm ngoái (−364 ngày) |
| Tự chọn | Khoảng liền trước cùng độ dài và cùng ngày năm ngoái |

Tất cả cắt "đến cùng ngày": kỳ so sánh tính từ đầu kỳ đến ngày tương ứng với ngày cuối được tính.

### 14.5 Mục tiêu, chi phí, lãi theo kỳ

- **Mục tiêu**: Tháng như 13.2. **Quý/năm** = cộng mục tiêu từng tháng (tháng chưa đặt lấy cả tháng cùng kỳ năm trước; thiếu cả hai thì không có mục tiêu). **Tháng âm/năm âm** = mục tiêu tạm bằng cả kỳ âm năm trước. **Ngày/tuần/tự chọn**: không có thanh mục tiêu.
- **Chi phí, lãi ròng, hòa vốn** chỉ tính cho kỳ **tròn tháng dương** (tháng/quý/năm), vì chi phí ghi theo tháng. Kỳ khác màn ghi rõ "chọn tháng, quý hoặc năm để xem lãi ròng".
- **Lãi gộp** mọi kỳ: hàm báo cáo trên đơn của kỳ (ngoài 60 ngày thì tải riêng).
- **Kỳ 1 ngày**: biểu đồ theo giờ = Σ tiền đơn theo giờ (đơn bán +, phiếu trả −), so với cùng thứ tuần trước. Kỳ khác: đường cộng dồn theo ngày thứ mấy của kỳ.
- **Dự kiến cả kỳ** (không cho ngày/tự chọn): như 13.3 nhưng dùng kỳ so sánh "năm trước" của loại kỳ đó.


### 13.7 Nhóm hàng kéo biên lãi xuống + dòng không khớp mã hàng + AI phân tích (BUSINESS-AI-01) — thêm 2026-10-18

> Source: `src/lib/businessMetrics.ts` → `buildGroupMargins()`, `analyzeMarginDrags()`, `listUnmatchedLines()`; AI: `routes/ai.ts` → `POST /api/ai/business-insight`.

**Lý do đổi:** ngưỡng cũ "nhóm ≥ 10% doanh thu và biên thấp hơn ≥ 8 điểm" không bao giờ kích hoạt với Phúc Sang (≈ 95 nhóm, nhóm lớn nhất ~7%) — bỏ sót thủ phạm thật (T7/2026: Giày Asia nam 7,2% doanh thu, lãi 17,9% so với mức chung 38%).

```
dòng hóa đơn không tìm thấy mã hàng VÀ không ghi giá nhập → nhóm "Không khớp mã hàng" (không biết giá vốn)
biên chung      = (doanh thu − giá vốn) / doanh thu, KHÔNG tính nhóm "Không khớp mã hàng"
tiền lãi mất    = doanh thu nhóm × (biên chung − biên nhóm)        (chỉ nhóm có biên < biên chung)
xếp hạng        = theo tiền lãi mất, lấy 3 nhóm đầu; bỏ "Chưa phân nhóm" và "Không khớp mã hàng"
biên nếu bỏ nhóm = (doanh thu còn lại − giá vốn còn lại) / doanh thu còn lại
```
- Khung **luôn hiện** khi có lãi gộp của kỳ (không cần đặt mục tiêu biên lãi).
- Cảnh báo **dòng không khớp mã hàng** hiện khi chiếm ≥ 1% doanh thu, kèm danh sách mã (gộp theo mã, sắp theo doanh thu).
- **AI phân tích:** màn gửi lên server một JSON gọn các con số ĐÃ TÍNH (doanh thu, so sánh, mục tiêu, lãi gộp, 3 nhóm kéo biên, chi phí, lãi ròng, hòa vốn, tiền trong hàng, nợ NCC — không có dữ liệu khách hàng); route dùng `claude-sonnet-4-6`, giới hạn 5 lần/phút, tối đa 12.000 ký tự; AI chỉ diễn giải 3 mục Tình hình / Vì sao / Nên làm gì, không được bịa số. Kết quả lưu 4 giờ trên máy (`services/aiCache.ts`), chỉ gọi AI khi người dùng bấm nút.

---

## 15. MÀN TỒN KHO + KỆ HÀNG + SỐ CHỐT (BUSINESS-SCREEN-01 màn 2) — thêm 2026-10-19

> **Source:** `src/lib/inventoryMetrics.ts` (`buildInventorySnapshot`, `buildDayGroupRows`, `buildMonthSkuRows`, `buildMonthGroupRows`, `resolveShelf`) · màn `components/inventory/InventoryDashboard.tsx` · chốt số `routes/inventorySummary.ts` · kế hoạch `docs/02-development/KE-HOACH-TON-KHO-DOT-1.md`.
> **Dữ liệu:** `pos_products` (tồn, giá vốn `import_price`, giá bán `sale_price`, nhóm `category_path`, mã cha `parent_id`), `pos_orders` (dòng hàng `items`), `inventory_transactions` loại `Import` (phiếu nhập, gồm phiếu nhập từ file "Chi tiết nhập hàng" KiotViet), cấu hình `system_configs.shelf_assignments`.

### 15.1 Quy ước chung
- **Mã** = gộp biến thể size về mã cha (`buildModels`); dòng cha có SKU `__PARENT__xxx` hiển thị `xxx`. Bỏ hàng ngừng kinh doanh, dịch vụ.
- **Size** (mỗi mã nhập 5 đôi): còn 4–5 đôi = đủ size · 3 = thiếu vài size · 1–2 = gãy size · 0 = hết. "Mã đang bày" = còn ≥ 1 đôi.
- **Ngày mốc** = hôm nay; nếu số liệu bán hàng mới nhất cũ hơn 2 ngày → ngày mốc = ngày cuối có số liệu (doanh thu hoặc đơn). Mọi cửa sổ 14 / 30 / 45 ngày tính lùi từ ngày mốc. Màn hiện dải vàng khi dùng mốc cũ.
- **Nhóm hàng** lưu theo đường dẫn đầy đủ chuẩn hóa (`"DÉP NỮ>>DÉP MỦ NỮ"`), hiển thị tên lá.
- Màn tải đơn 120 ngày trước ngày mốc (30 + 90 ngày cho lô nhập).

### 15.2 Năm ô số liệu
```
Tiền nằm trong hàng = Σ (tồn × giá vốn)      — mã đang bày; kèm Σ (tồn × giá bán)
Bán hết trong        = tiền nằm trong hàng ÷ (giá vốn bán ra 30 ngày ÷ 30)
Lô nhập bán hết 30 ngày = Σ min(số bán trong 30 ngày kể từ ngày nhập, số nhập) ÷ Σ số nhập
                         (chỉ lô nhập trong 90 ngày, đã đủ 30 ngày tính tới ngày mốc; theo từng mã)
Size trên kệ         = mã đủ size ÷ mã đang bày
Hàng chậm            = mã còn hàng, không bán đôi nào trong 45 ngày, KHÔNG nhập về trong 45 ngày
                       và KHÔNG tạo mới trong 45 ngày (hàng mới về không tính)
```
- Giá vốn bán ra 30 ngày: giá nhập ghi trên dòng hóa đơn, không có thì giá vốn hiện tại của hàng hóa; phiếu trả hàng trừ ra (giống `buildGroupMargins`).
- "Lô nhập bán hết" cần ≥ 5 phiếu nhập trong khoảng xét, ít hơn → "chưa đủ phiếu nhập" (không hiện %). Bán không bao giờ tính vượt số nhập của lô.
- Mã đang bày mà giá vốn = 0 → đếm "N mã chưa có giá vốn" (tiền tồn thấp hơn thực tế).
- **Cùng kỳ năm trước** của "Bán hết trong" = tiền tồn đã chốt đúng ngày này năm trước ÷ (giá vốn bán ra của tháng đó ÷ số ngày tháng). Chưa có số chốt năm trước → "chưa đủ dữ liệu" (đợt 2 nhập báo cáo Xuất nhập tồn KiotViet để có lịch sử).

### 15.3 Kệ hàng & sơ đồ kệ
- Cài đặt › Kệ hàng lưu `{ shelfCount, groups: { "<đường dẫn nhóm>": { shelf, face } } }`; đổi gán có `auditLog`.
- **Kệ của một nhóm** = gán riêng của nhóm; không có thì theo **nhóm cha gần nhất** đã gán (`resolveShelf`). Không có → ô "Chưa gán".
- Chưa gán nhóm nào → sơ đồ tạm chia **theo nhóm hàng** (32 nhóm nhiều mã nhất).
- Màu ô kệ theo ngưỡng mục 9.3 (`shelfStatusOf`): gãy ≥ 30% mã → đỏ; (gãy + thiếu) ≥ 20% → xanh tím; còn lại → xanh chanh. Kệ chưa có nhóm nào = ô "trống".

### 15.4 Cần nhập lại & theo nhóm
```
Cần nhập lại  = mã gãy size VÀ bán ≥ 2 đôi trong 14 ngày
Đề xuất nhập  = 5 − số còn          Hết sau = số còn ÷ (bán 14 ngày ÷ 14)
1 đồng vốn sinh lãi/năm (ước tính) = (doanh thu 30 ngày − giá vốn 30 ngày) × 12 ÷ tiền tồn của nhóm
Bán hết trong (nhóm)               = tiền tồn nhóm ÷ (giá vốn bán ra 30 ngày của nhóm ÷ 30)
```
- "Tạo phiếu nhập (điền sẵn)" gửi các mã đã tick + số đề xuất sang trang Nhập hàng (sessionStorage `cfo:purchase-prefill`); mã chia size (mã cha) không điền được — phải chọn size tay.
- Khi đủ 12 tháng số chốt, "lãi/năm" sẽ dùng lãi gộp 12 tháng ÷ tiền tồn bình quân các cuối tháng (chưa làm ở đợt 1).

### 15.5 Số chốt máy chủ (bảng tổng hợp)
| Bảng | Một dòng | Khi nào ghi |
|---|---|---|
| `inventory_day_group` | nhóm × ngày: số mã đủ/thiếu/gãy/hết, đôi, tiền tồn (vốn, bán) | mỗi đêm sau 23:50; máy tắt qua đêm → chụp bù HÔM QUA lúc bật lại, `late = true` |
| `inventory_month_sku` | mã × cuối tháng: đôi, giá vốn, tiền tồn | khi chụp ngày cuối tháng |
| `inventory_month_group` | nhóm × tháng: đôi bán, doanh thu, giá vốn, đôi/tiền nhập, lô nhập + bán trong 30 ngày, tiền tồn đầu/cuối tháng | tháng có đơn/phiếu MỚI ghi vào (quét `created_at` mỗi 10 phút — bao gồm nhập file KiotViet), tháng vừa chốt, nút "Tính lại", lần chạy đầu (13 tháng) |
- Ghi đè theo khóa (ngày/tháng × nhóm/mã) → tính lại bao nhiêu lần cũng ra cùng kết quả. Mỗi nhịp 10 phút tính lại tối đa 1 tháng.
- Tiền tồn đầu tháng = số chốt ngày cuối tháng trước; cuối tháng = số chốt ngày cuối tháng (chưa chốt → `null`).
- Tồn kho của một ngày chỉ chụp được tại thời điểm chụp; bán / nhập luôn tính lại được từ dữ liệu gốc.
- Sửa / xóa đơn cũ (không tạo dòng mới) không tự kích hoạt tính lại → dùng nút "Tính lại 13 tháng" (chủ / quản lý, có ghi nhật ký).

---

## 16. MÀN MUA HÀNG & NHÀ CUNG CẤP (BUSINESS-SCREEN-01 màn 3) — thêm 2026-10-19

> **Source**: `src/lib/overviewScreens.ts` — `buildSupplierDebts`, `buildSupplierMonthRows`, `aggregateSuppliers`, `rankSuppliers`, `buildPurchaseMonths`; màn `components/overview/PurchaseOverview.tsx`. Kế hoạch: `docs/02-development/KE-HOACH-3-MAN-TONG-QUAN.md`.
> **Nguồn dữ liệu**: sổ nợ NCC `supplier_debts` (tải đủ khi mở app), danh sách `suppliers`; bảng tính sẵn `supplier_month` (từ `inventory_transactions` loại `Import` / `PurchaseReturn` + `pos_orders`), giá vốn bán ra từ `inventory_month_group` (mục 15.5).
> **Mốc tính** = ngày cuối có số liệu bán hàng khi số liệu cũ hơn 2 ngày (như mục 15).

**Kỳ xem**: dùng chung của Tổng quan (mục 19). Nợ là số **hiện tại**, không theo kỳ.

```
Còn nợ NCC          = Σ nhập + Σ điều chỉnh − Σ trả − Σ chiết khấu      (nợ < 1.000đ coi như hết)
Lâu chưa trả        = còn nợ VÀ (mốc tính − lần trả gần nhất) > 90 ngày
                      (chưa trả lần nào → tính từ phiếu nợ cũ nhất)
Tiền nhập trong kỳ  = Σ tiền phiếu nhập − Σ tiền trả hàng NCC có ngày trong kỳ
                      (app chưa tải đủ phiếu của kỳ → cộng bảng supplier_month các tháng kỳ chạm tới)
Nhập so với bán ra  = tiền nhập các tháng kỳ chạm tới − giá vốn hàng bán ra các tháng đó (tháng trọn)
                      (> 0 = tiền dồn thêm vào hàng; thiếu giá vốn tháng nào → không tính)
Lô bán hết 30 ngày  = Σ min(bán trong 30 ngày kể từ ngày nhập, số nhập) ÷ Σ số nhập
                      (lô nhập trong các tháng của kỳ, đã đủ 30 ngày; toàn cửa hàng cần ≥ 5 phiếu)
```
- Tiền 1 phiếu = `total_amount`; trống thì Σ (số lượng × giá − giảm giá) của các dòng. Phiếu nháp / hủy không tính.
- Phiếu nhập khớp NCC theo `supplier_id`; không có id thì theo tên / mã NCC (viết thường) — giống trang Nhà cung cấp.
- **Bán chạy / bị ế**: 3 NCC % lô bán hết cao nhất / thấp nhất, chỉ xét NCC có ≥ 3 phiếu đã đủ 30 ngày trong kỳ.
- Cột "Nhập trong kỳ" của bảng nợ = tiền nhập của NCC trong các tháng kỳ chạm tới.
- Biểu đồ tháng: các tháng của kỳ (≥ 3 tháng, tối đa 12), kỳ ngắn hơn → 7 tháng tới tháng cuối của kỳ; tháng chưa có giá vốn → không vẽ cột bán ra.

## 17. MÀN NHÂN VIÊN (BUSINESS-SCREEN-01 màn 4) — thêm 2026-10-19

> **Source**: `src/lib/overviewScreens.ts` — `buildStaffMonths`, `buildStaffRows`, `defaultStaffMonth`; màn `components/overview/StaffOverview.tsx`.
> **Nguồn dữ liệu**: `payroll_records`, `sales_records` (doanh số nhân viên ở Lương & Thưởng), `attendance_records`, `advance_records`, `shortage_records`, `employees`; doanh thu cửa hàng từ `revenue_records.netRevenue`; % đơn có ghi người bán từ `order_month_stats` (mục 18).

```
Lương tháng          = Σ (thực nhận + tạm ứng)      — cùng định nghĩa bảng hiệu suất (getPayrollSalaryCost)
Lương so doanh thu   = lương tháng ÷ doanh thu thuần cửa hàng cùng tháng
Nhân viên bán được   = Σ doanh số nhân viên trong tháng;  % = ÷ doanh thu cửa hàng
1 đồng lương mang về = doanh số nhân viên ÷ lương tháng
Ngày công            = số ngày chấm "Đi làm" hoặc "Lễ"
```
- Theo **kỳ dùng chung** (mục 19): doanh số nhân viên, ngày công, tạm ứng, thiếu hụt tính **đúng khoảng ngày**; **lương** tính theo tháng nên cộng **các tháng kỳ chạm tới** (kỳ Hôm nay / Tuần này → lương cả tháng đó, có ghi chú).
- Lương so doanh thu, 1 đồng lương mang về = theo các tháng có bảng lương của kỳ; tháng nào chưa đủ số bán hàng tới cuối tháng → không tính "% doanh thu".
- Kỳ chưa có bảng lương → nút "Xem tháng gần nhất có bảng lương" (tháng có lương và đủ số bán).
- Lịch chấm công = tháng cuối của kỳ có chấm công. Biểu đồ: các tháng của kỳ (≥ 3) hoặc 6 tháng tới tháng cuối của kỳ.
- Lịch chấm công: Đi làm / Lễ = xanh; Nghỉ có phép = vàng; Nghỉ không phép / Vắng = đỏ; không có dòng = "Chưa chấm".
- Dải nhắc hiện khi **% đơn có ghi người bán < 80%** (đơn có `staff_id` hoặc dòng hàng có người bán, kể cả chủ cửa hàng).
- Gửi AI: nhân viên đổi tên thành "Nhân viên A, B…".

## 18. MÀN KHÁCH HÀNG — HÀNH VI MUA (BUSINESS-SCREEN-01 màn 5) — thêm 2026-10-19

> **Source**: `src/lib/overviewScreens.ts` — `buildOrderStats`, `buildOrderMonthRow`, `sumOrderStats`, `buildCustomerBehavior`, `staffingHints`; màn `components/overview/CustomerOverview.tsx`.
> **Nguồn dữ liệu**: `pos_orders` (đơn hoàn tất). Kỳ ≤ 62 ngày tính trực tiếp từ đơn; kỳ dài đọc bảng tính sẵn `order_month_stats` (cộng các tháng chạm kỳ — kỳ tự chọn lệch đầu tháng thì tính theo tháng trọn). **Không lưu / không gửi AI tên hay số điện thoại khách.**

```
Số đơn            = đơn bán hoàn tất (không tính đơn trả, nháp, hủy)
Giá trị TB 1 đơn  = Σ tiền khách trả (final_amount) ÷ số đơn
Đôi mỗi đơn       = Σ số lượng các dòng bán ÷ số đơn
Đổi trả           = số đơn trả ÷ số đơn bán
Đơn có khách      = số đơn có gắn khách ÷ số đơn
Khung cao điểm    = 5 giờ liền nhau có nhiều đơn nhất; % = đơn trong khung ÷ tổng đơn
```
- Giờ / thứ lấy theo thời điểm bán (giờ Việt Nam). Thứ hiện từ Thứ 2 → Chủ nhật; 2 thứ đông nhất tô đậm. Biểu đồ giờ cắt 2 đầu các giờ có < 0,5% tổng đơn (vd 1 đơn lúc 0h).
- **Gợi ý xếp người**: giờ trong khung cao điểm → "Cần đủ người"; giờ có < 25% số đơn của giờ đông nhất → "vắng" (nghỉ trưa / kiểm hàng); còn lại "đông vừa"; chỉ hiện khung ≥ 2 giờ liền; 2 thứ đông nhất → "Tránh cho nghỉ".
- **Hàng bị đổi trả nhiều**: 3 nhóm hàng có % đôi trả cao nhất, chỉ xét nhóm bán ≥ 30 đôi trong kỳ.
- **Khách quen**: hiện số khách đã lưu + % đơn có số điện thoại. Phần "khách quay lại / lâu không đến" chỉ làm khi ≥ 20% đơn có khách (đợt sau).
- Bảng `order_month_stats` tính trong cùng vòng chạy nền với mục 15.5 (`SUMMARY_SCHEMA_VERSION = 2`: bản đã chạy trước đó tự tính lại 13 tháng một lần).

## 19. TỔNG QUAN = THANH CHỌN TRANG + KỲ XEM DÙNG CHUNG — thêm 2026-10-19

> **Source**: `components/overview/OverviewTabs.tsx`, `components/dashboard-ui/PeriodBar.tsx` (`useSharedPeriod`, `PeriodBar`), `constants/navigation.ts` (`OVERVIEW_TABS`, `navActiveId`).

- Menu trái chỉ còn **Tổng quan**; trên cùng trang có thanh chọn: Tổng quan · Kinh doanh · Tồn kho · Mua hàng & NCC · Nhân viên · Khách hàng. Bấm Tổng quan luôn mở trang Tổng quan; link cũ (`/business`, `/stock-overview`…) vẫn mở đúng ô.
- **Kỳ xem dùng chung** (Hôm nay / Tuần này / Tháng này / Năm nay / Tùy chỉnh): chọn ở trang nào thì sang trang khác giữ nguyên; mặc định Tháng này; giữ trong phiên (sessionStorage `cfo:overview-period`).
- Trang **theo kỳ**: Kinh doanh, Khách hàng, Nhân viên (lương theo tháng — mục 17), Mua hàng & NCC (trừ nợ — mục 16).
- Trang **không theo kỳ**: Tồn kho (ảnh chụp hiện tại), Tổng quan (giữ nội dung cũ, sẽ thiết kế lại thành nơi gom số quan trọng + việc cần làm của mọi trang con).

## 20. TRANG TỔNG QUAN = SỐ QUAN TRỌNG + VIỆC CẦN LÀM — thêm 2026-10-19 (bản xem thử, chờ duyệt)

> **Source**: `src/lib/homeOverview.ts` — `buildDecisions`, `buildAreas`, `HOME_RULES` (test `tests/unit/homeOverview.test.ts`); màn `components/overview/OwnerOverview.tsx` (thay `OverviewDashboard` ở bố cục mới; file cũ giữ lại).
> **Không tự tính lại**: mỗi số lấy đúng hàm của trang con để khớp nhau — Kinh doanh `buildBusinessSummary` (mục 13–14), Tồn kho `buildInventorySnapshot` (mục 15), nợ `buildSupplierDebts` (mục 16), nhập so bán ra `buildPurchaseMonths` (mục 16), lương `buildStaffMonths` (mục 17), khách `buildOrderStats` / `sumOrderStats` (mục 18).

**Hàng 1 — 6 số chính** (bấm ô → mở trang con):
| Ô | Số | Dòng phụ | Theo |
|---|---|---|---|
| Doanh thu | doanh thu kỳ (13.1) | thanh tiến độ + "Đạt X% mục tiêu · cần Y/ngày" (13.2); kỳ chưa có số liệu → "Số liệu bán hàng đang dừng ở dd/mm" | kỳ dùng chung |
| Lãi gộp | lãi gộp (13.4) | biên lãi gộp; chưa đủ đơn → không hiện số | kỳ dùng chung |
| Lãi ròng | lãi ròng tạm tính (13.4) | "Qua hòa vốn ngày dd/mm" / "Hòa vốn khi doanh thu đạt X"; chưa ghi chi phí → nút Ghi chi phí; kỳ không tròn tháng → không tính | kỳ dùng chung |
| Số hóa đơn | số đơn bán hoàn tất trong kỳ (không tính đơn trả) = `OrderStats.orders` (giống mảng Khách hàng) | "Trung bình {doanh thu ÷ số đơn}/hóa đơn · N đơn trả"; dưới 1 triệu ghi "xxx nghìn"; kỳ chưa đủ đơn → "Chưa đủ đơn để tính" (không hiện số thiếu). Bấm → trang Hóa đơn (`order-invoices`). Source: `buildOrderStats` (src/lib/overviewScreens.ts), `OwnerOverview.tsx` | kỳ dùng chung |
| Giá trị tồn kho (trước đây "Tiền trong hàng") | Σ tồn × giá vốn (15.2) | "Bán hết trong ~N ngày" | hiện tại |
| Nợ nhà cung cấp | còn nợ NCC (16) | số nhà + tiền lâu chưa trả (> 90 ngày) | hiện tại |

**Bố cục** (user chốt 19/10/2026): hàng 1 = 6 ô (thêm Số hóa đơn giữa Lãi ròng và Giá trị tồn kho — 20/10/2026); hàng 2 = biểu đồ doanh thu (2/3) + Cần anh quyết định (1/3); hàng 3 = sơ đồ kệ (2/3) + Từng mảng (1/3).

**Hàng 2 — Biểu đồ doanh thu** (`buildRevenueBars`, theo kỳ dùng chung; số = doanh thu ngày mục 13.1):
```
kỳ tháng / tuần / tự chọn ≤ 62 ngày → mỗi ngày 1 cột;  kỳ năm hoặc dài hơn → mỗi tháng 1 cột;  kỳ 1 ngày → 7 ngày tới ngày đó
cột đậm      = doanh thu ngày / tháng;  sau ngày cuối có số (min(hôm nay, ngày cuối có số liệu)) → để trống, không vẽ 0
cột nhạt     = cùng ngày năm trước (29/2 → 28/2) / cùng tháng năm trước; năm trước không có dòng nào trong khoảng → không vẽ
tổng         = Σ cột đậm;  so cùng kỳ = (tổng − Σ cột nhạt của các cột đã có số) ÷ Σ đó   (tháng đang chạy: năm trước cộng tới cùng ngày)
vạch đỏ đứt  = mục tiêu kỳ (13.2) ÷ số cột — chỉ kỳ tháng / năm có mục tiêu
```

**Hàng 3 — Sơ đồ kệ** (số hiện tại): thanh đủ / thiếu vài / gãy size = `snap.size` (15.2); ô kệ = `buildShelfMapTiles` (dùng chung màn Tồn kho, quy tắc màu 15.3); trong ô = mã gãy / mã đang bày.

**Hàng 2 — Cần anh quyết định**: xếp đỏ → vàng → xanh; cùng mức thì số tiền ảnh hưởng lớn trước; hiện tất cả trong khung cố định chiều cao (bằng biểu đồ doanh thu bên cạnh), kéo thanh trượt để xem hết; không có nút "Xem thêm".
| Việc | Khi nào hiện | Mức |
|---|---|---|
| Thao tác chưa gửi lên máy chủ | có thao tác chờ gửi | đỏ |
| Nợ NCC lâu chưa trả | có NCC còn nợ & > 90 ngày chưa trả | đỏ |
| Doanh thu chậm mục tiêu | kỳ đang chạy, số liệu mới (≤ 2 ngày), có mục tiêu; doanh thu < mục tiêu × % thời gian đã qua; < 90% = đỏ, 90–100% = vàng | đỏ/vàng |
| Mã bán chạy gãy size | "Cần nhập lại" (15.4) không rỗng — nút điền sẵn phiếu nhập | vàng |
| Hàng chậm giữ vốn | hàng chậm ≥ 20% tiền tồn | vàng |
| Nhập nhiều hơn bán ra | 3 tháng trọn trước tháng mốc: nhập > giá vốn bán ra quá 10% | vàng |
| Thiếu hụt két lặp lại | ≥ 3 lần trong tháng lương gần nhất | vàng |
| Chưa ghi / ghi ít chi phí tháng | tháng này < 3 khoản chi và đã qua ngày 5 | xanh |
| Ít đơn có ghi người bán | < 80% đơn của kỳ có người bán | xanh |
| Số liệu bán hàng cũ | ngày cuối có số liệu cách hôm nay > 2 ngày | xanh |

**Hàng 2 — Từng mảng** (ổn / cần xem / cần xử lý / chưa đủ số):
- Tồn kho (hiện tại): % mã đủ size ≥ 60 = ổn; 45–60 = cần xem; < 45 = cần xử lý. Dòng phụ: % đủ size · tiền hàng chậm.
- Mua hàng & NCC: có nợ lâu chưa trả = cần xử lý; nhập > bán ra quá 10% = cần xem; còn lại ổn.
- Nhân viên (tháng có lương & đủ số bán gần nhất): lương ≤ 5% doanh thu **và** thiếu hụt < 3 lần = ổn; còn lại cần xem.
- Khách hàng (kỳ dùng chung): đổi trả ≤ 5% = ổn; còn lại cần xem. Dòng phụ: giá trị TB 1 đơn · % đổi trả. (Bỏ điều kiện "≥ 20% đơn có SĐT" — cửa hàng chưa lưu SĐT thường xuyên nên mảng luôn bị "cần xem".)
- Chưa có nguồn đáng tin nên **chưa hiện**: tiền mặt / ngân hàng hiện có, khách quay lại.


## 21. GIÁ TRỊ KHO TỪNG THÁNG (biểu đồ ở trang Tồn kho) — thêm 2026-10-20 (bản xem thử, chờ duyệt)

Source: `src/lib/inventoryMetrics.ts` → `buildStockValueSeries`; hiển thị `components/inventory/StockValueChart.tsx`.
```
giá trị kho cuối tháng = Σ (Giá trị kho = tồn × giá vốn) của mọi mã, kể cả mã tồn âm (cộng cả số âm, giống tổng KiotViet)
nguồn số     = (1) bảng inventory_value_month: nhập từ báo cáo "Giá trị kho" KiotViet, mỗi tháng 1 file xuất cuối tháng (03/2023 → 09/2026);
               (2) tháng chưa có số nhập → Σ stock_close_cost của inventory_month_group (số app tự chốt cuối tháng);
               (3) tháng đang chạy = tồn kho hiện tại (snap.stockCost, cùng số ô "Tiền nằm trong hàng")
tháng không có số nào = để trống, không vẽ 0
```
Quy tắc đặc biệt:
- 12/2024: loại dòng SP001780 "CHAI TẨY GIÀY" (tồn 99.996, trị giá 725.970.960 đ) vì nghi nhập nhầm (tháng sau biến mất) → ghi vào cột `note`, cột vẽ màu cam kèm chú thích.
- Số nhập chỉ có tổng theo tháng (không lưu từng mã); nhập lại từ file KiotViet thì ghi đè theo khóa tháng.
## 24. TRANG TỔNG QUAN CHÍNH — 5 Ô BÁN HÀNG, BIỂU ĐỒ, TOP HÀNG — thêm 2026-10-20 (bản xem thử, chờ duyệt)

Source: `src/lib/todayMetrics.ts` (test `tests/unit/todayMetrics.test.ts`); vẽ ở `components/overview/{SalesKpis,SalesChart,TopProducts,useCompareFigures}`.
Kỳ mặc định của trang = Hôm nay (chưa chọn kỳ); các trang con khác vẫn mặc định Tháng này.

**6 ô** theo thứ tự Doanh thu → Trả hàng → Doanh thu thuần → Giá vốn → Lợi nhuận → Số hóa đơn (kỳ đang xem, đến "ngày cuối được tính" của màn Kinh doanh):
- Doanh thu = Σ doanh thu đơn bán (sau giảm giá), CHƯA trừ trả hàng. Trả hàng = Σ giá trị phiếu trả. **Doanh thu thuần = Doanh thu − Trả hàng.** Giá vốn = giá vốn hàng bán − giá vốn hàng trả (cùng `getSalesProfitRowsByDate`, có lịch sử giá vốn).
- Lợi nhuận = Doanh thu thuần − Giá vốn = **Lãi gộp** của màn Kinh doanh (có test đối chiếu).
- Số hóa đơn = số đơn bán đã hoàn thành (không tính đơn trả).
- Lãi ròng không có ở đây (chi phí ghi theo tháng, không có số theo ngày) — xem màn Kinh doanh.

**So sánh mỗi ô:** 1 dòng "Cùng kỳ năm ngoái" (% = (nay − trước) / trước; kỳ trước bằng 0 hoặc chưa có số → "chưa có số") + biểu đồ đường nhỏ, mỗi năm 1 điểm (3 năm trước, năm kia, năm ngoái, năm nay; rê chuột hoặc chạm vào điểm hiện "năm: giá trị") = giá trị của CHÍNH chỉ số đó trong cùng kỳ (cùng ngày dương lịch, cắt đến cùng ngày): kỳ "Hôm nay" → số của riêng ngày này mỗi năm; kỳ "Tháng này" → tổng từ ngày 1 đến hôm nay mỗi năm. Năm thiếu số thì bỏ điểm.

**Kỳ cũ tính ở máy chủ (OVERVIEW-SERVER-01):** 6 ô của kỳ nằm ngoài số đơn đã tải sẵn (cũ hơn ~60 ngày: năm, quý, tháng cũ và các "cùng kỳ" năm trước) lấy từ `GET /api/overview/sales-figures?ranges=start_end,...` (≤ 6 kỳ, mỗi kỳ ≤ 400 ngày). Máy chủ đọc đơn (bỏ đơn hủy), sản phẩm, 2000 phiếu nhập mới nhất rồi gọi ĐÚNG hàm `figuresFromOrders` như trình duyệt → cùng công thức, không viết lại. Source: `routes/salesFigures.ts`, `services/posOrderMapper.ts` (đọc dòng đơn dùng chung). Nhớ kết quả: kỳ chạm hôm nay 1 phút, kỳ đã qua 10 phút; trình duyệt nhớ trong phiên. Máy chủ lỗi → quay về cách tính cũ trong trình duyệt.

**Bảng tổng theo ngày (OVERVIEW-SERVER-02):** bảng `sales_day_summary` (mỗi ngày có đơn 1 dòng: doanh thu, trả hàng, doanh thu thuần, giá vốn, số hóa đơn) do vòng chạy nền 10 phút/lần giữ đúng (`routes/salesDaySummary.ts`): lần đầu tính lại toàn bộ lịch sử theo tháng; mỗi nhịp tính lại ngày có đơn mới ghi (theo created_at) + 3 ngày gần nhất; mỗi ngày 1 lần tính lại 62 ngày gần nhất (bắt sửa/hủy đơn cũ, trả hàng, đổi giá vốn do phiếu nhập). Công thức = `figuresByDay` (cộng các ngày = `figuresFromOrders` cả kỳ, có bài kiểm tra đối chiếu). Khi đọc: cộng bảng cho các ngày TRƯỚC hôm qua, hôm qua + hôm nay tính trực tiếp từ đơn → luôn mới. Bảng chưa sẵn sàng / lỗi → tính thẳng từ đơn như OVERVIEW-SERVER-01. Giá vốn dùng giá nhập bình quân tại ngày bán; phiếu nhập nhập lùi ngày cũ hơn 62 ngày không tự cập nhật các ngày cũ đó (cần tính lại thủ công — chưa có nút).

**Biểu đồ "Doanh thu thuần" và Top 10 hàng bán chạy:** cùng theo kỳ chọn ở đầu trang (không còn ô chọn kỳ riêng). Biểu đồ: kỳ 1 ngày mặc định "Theo giờ"; kỳ ≤ 62 ngày "Theo ngày"; kỳ dài hơn gộp "Theo tháng" (không có "Theo giờ"); luôn có "Theo thứ". Ngày bảng KiotViet chưa có dòng thì lấy doanh thu thuần từ đơn app.
- Kỳ nằm trong số đơn app đã tải → tính từ đơn. Kỳ cũ hơn → từ bảng doanh thu KiotViet: Doanh thu = tổng tiền hàng − giảm giá; Trả hàng = giá trị trả; Giá vốn = giá vốn; kỳ chưa có giá vốn thì giá vốn/lợi nhuận để trống. Số hóa đơn kỳ cũ đếm từ đơn tải riêng khi kỳ ≤ 62 ngày, dài hơn thì chưa có.
- Màu dòng so sánh: Doanh thu, Doanh thu thuần, Lợi nhuận, Số hóa đơn tăng = xanh; Trả hàng tăng = đỏ; Giá vốn không tô màu.

**Biểu đồ "Doanh thu thuần"** (khoảng riêng: tháng này / tháng trước / 7 / 30 ngày): theo ngày = doanh thu thuần ngày (bảng KiotViet, ngày chưa có dòng thì lấy từ đơn app); theo giờ = đơn bán + phiếu trả − theo giờ bán; theo thứ = cộng theo thứ trong tuần.
**Top 10 hàng bán chạy:** theo mã cha (cộng biến thể), doanh thu thuần hoặc số lượng, đã trừ hàng trả; khoảng riêng: hôm nay / 7 ngày / tháng này / tháng trước.

## 25. KHUNG CHAT — SO SÁNH DOANH THU GIỮA CÁC KỲ (CHAT-COMPARE-01) — thêm 2026-11-12 (bản xem thử, chờ duyệt)

Source: `src/lib/revenueCompare.ts` (`planRevenueCompare`, `summarizeRevenueCompare`, `formatMoneyVi`; test `tests/unit/revenueCompare.test.ts`); công cụ AI `compare_revenue` ở `services/agents/cfoAgent.ts`; chạy ở `components/ChatInterface.tsx`; phân quyền ở `src/lib/chatPermissions.ts` + `routes/ai.ts`.

**Nguyên tắc:** AI không tự tính. Số của từng kỳ lấy từ `GET /api/overview/sales-figures` (mục 24 — cùng hàm `figuresFromOrders` với 6 ô trang Tổng quan, đọc được cả năm cũ). Chênh lệch, % và câu trả lời do code viết sẵn; AI chỉ chuyển lời.

**Chọn kỳ** (cùng cách với trang Tổng quan: `classifyPeriod` + `buildCompareRanges`):
- Kỳ đang hỏi = từ ngày đầu đến **ngày cuối được tính** = ngày nhỏ hơn giữa (ngày cuối của kỳ, hôm nay theo giờ Việt Nam).
- Không nêu kỳ để so → kỳ liền trước + cùng kỳ 1, 2, 3 năm trước (cùng ngày dương lịch). Kỳ năm không có "kỳ liền trước".
- **Kỳ chưa hết → so với cùng số ngày:** kỳ kia cắt đến (ngày đầu kỳ kia + số ngày đã qua của kỳ đang hỏi). Ví dụ hôm nay 12/11/2026 hỏi "tháng này so với năm ngoái" → 01–12/11/2026 so với 01–12/11/2025. Áp dụng cả khi người dùng tự nêu kỳ để so.
- Giới hạn: mỗi kỳ ≤ 400 ngày; kỳ chưa bắt đầu → từ chối.

**Công thức** (cho từng chỉ số: Doanh thu thuần — mặc định, Doanh thu chưa trừ trả hàng, Lợi nhuận):
- Chênh lệch = số kỳ đang hỏi − số kỳ kia.
- % = Chênh lệch / số kỳ kia × 100, làm tròn 1 chữ số thập phân (`deltaPct`). Kỳ kia ≤ 0 → không tính %, chỉ báo số tiền chênh.
- Hướng: chênh lệch > 0 = "tăng", < 0 = "giảm", = 0 = "không đổi".
- Lợi nhuận chỉ so khi CẢ HAI kỳ có giá vốn.

**Quy tắc đặc biệt:**
- Kỳ không có đơn nào trong app → trả "chưa có số liệu", không suy đoán. Kỳ đang hỏi không có số → không so sánh.
- Tiền hiển thị: ≥ 1 tỷ → "1,25 tỷ"; ≥ 1 triệu → "410,2 triệu"; nhỏ hơn → "850.000 đ".
- Cùng kỳ năm trước theo ngày DƯƠNG lịch (như trang Tổng quan) → tháng 1–2 có thể lệch Tết giữa các năm.

**Phân quyền:** chỉ tài khoản `owner` được hỏi về tiền. Tài khoản khác (kể cả `manager`): máy chủ chỉ đưa cho AI hai công cụ tra hàng hóa (`get_inventory_alerts`, `get_product_details`; giá nhập chỉ kèm khi có quyền "xem giá vốn"), nên AI không thể lấy số doanh thu, lợi nhuận, lương, công nợ. Vai trò đọc từ phiên đăng nhập ở máy chủ (thiếu vai trò trong hồ sơ → coi như thu ngân).

**Nguồn dữ liệu đầu vào:** bảng `pos_orders` (bỏ đơn hủy), `pos_products.import_price`, `inventory_transactions`; kỳ trước hôm qua đọc bảng tổng `sales_day_summary`.

## 22. SƠ ĐỒ KỆ — TÌNH TRẠNG ĐỦ SIZE THEO MẶT KỆ — thêm 2026-10-14

**Source**: `src/lib/shelfMap.ts` (`stockStatus`, `parseShelfLocation`, `splitSku`, `buildShelfInventory`, `summarizeSide`, `storeTotals`). Bố trí kệ: `constants/shelfLayout.ts`. Trang: `components/shelf-map/ShelfMapPage.tsx` (tab `shelf-map`).

**Nguồn dữ liệu**: bảng `pos_products` — cột `stock` (tồn kho, nhập từ KiotViet hoặc cập nhật qua POS) và `location` (cột "Vị trí" của KiotViet, cột 24 khi import; hoặc sửa ở form Hàng hoá). Chỉ tính mã `status = 'Active'`, không phải hàng cha (`is_parent`/`__PARENT__`), không phải Dịch vụ. Biến thể trống vị trí → lấy `location` của hàng cha.

**Vị trí → kệ** (`parseShelfLocation`, bỏ dấu, không phân biệt hoa thường, lấy vị trí đầu nếu có nhiều):
- `K5-A` / `K05A` / `Kệ 5 mặt A` / `5A` → kệ đôi 5, mặt A (bên trái bản vẽ); `-B` → mặt B (bên phải); không ghi mặt → nhóm "Chưa ghi mặt"
- `KT5` / `Kệ tường 5` → kệ tường; `T1` / `Kệ treo 1` → kệ treo; `K30` / `Kệ 30` → kệ 30 (giày đi làm nam, 1 mặt); `TU3` / `Tủ 3` → tủ
- `DD1-A` / `Đổ đống 1 A` → **đổ đống dép nam** = nửa ngoài Khu đổ đống 1 **+ mặt ngoài Kệ 30** (2 chỗ sát nhau, gộp chung 1 danh sách); `DD1-B` → **đổ đống dép nữ** = nửa trong Khu đổ đống 1; `DD1` không ghi mặt → "Chưa ghi mặt"; `DD2` → Khu đổ đống 2
- Không khớp kệ nào trong `STORE_SHELVES` → đếm vào "Vị trí không khớp"

**Gom mẫu / màu**:
- Hàng cùng loại KiotViet (`parentId`) → 1 mẫu; màu = thuộc tính có tên chứa "Màu"/"Color"; size = thuộc tính "Size"/"Số"/"Cỡ"
- Mã độc lập → tách theo dấu gạch: `PS123-DEN` → mẫu PS123, màu DEN; `PS123-DEN-38` → thêm size 38; mã không có gạch (vd `SP012439`) → mỗi mã là 1 mẫu
- Số lượng của 1 màu = Σ max(0, stock) các mã cùng màu (cộng dồn các size)

**Tình trạng 1 màu** (mỗi mã nhập 5 đôi = 1 dãy size):
```
qty ≥ 4  → Đủ size
qty = 3  → Cảnh báo
qty 1–2  → Lẻ size (cần nhập)
qty ≤ 0  → Hết
```

**Tình trạng 1 mặt kệ**:
```
Tỷ lệ đủ size = số màu Đủ size / tổng số màu trên mặt kệ
≥ 60%  → xanh · 35–60% → vàng · < 35% → đỏ
Mã cần nhập = số màu Lẻ size + số màu Hết
```
Kệ có `qtyOnly` (kệ treo vớ, kệ 29 lót giày, khu đổ đống, tủ 3) chỉ cộng số lượng, không xét đủ size, không tính vào tổng "Mã còn đủ size" toàn cửa hàng.

**Lưu ý**: ngưỡng 4/3/1–2 và 60%/35% nằm ở `SHELF_STOCK_RULES`. Ngưỡng "3 đôi = cảnh báo" đang chờ chủ cửa hàng xác nhận.


### 22b. Sơ đồ cửa hàng ở trang Tổng quan (xếp hàng theo nhóm gán kệ)

- Nguồn dữ liệu: Cài đặt › Kệ hàng (`shelfAssignments`) + hàng đang bán (`pos_products`, nhóm lấy từ `categoryPath`, biến thể lấy nhóm của hàng cha).
- Quy tắc: nhóm gán vào kệ n (nhóm con thừa hưởng nhóm cha) → hàng nằm ở kệ `K{n}` trên bản vẽ (K1–K30). Gán "mặt trước" → mặt A, "mặt sau" → mặt B, "cả hai" → không chia mặt.
- Màu mỗi kệ = tỷ lệ mã (màu) đủ size / tổng mã trên kệ, theo ngưỡng mục 22: ≥ 60% xanh, ≥ 35% vàng, thấp hơn đỏ; kệ chưa gán / không có hàng = xám.
- Hình trong popup: chỉ vẽ riêng kệ đó, 5 tầng; màu chia theo chiều DỌC từ trên xuống: 5 tầng gộp thành thanh 100%, thứ tự xanh (đủ size) → vàng (còn 3 đôi) → xám (hết) → đỏ (lẻ size) theo tỷ lệ mã của mặt đang xem; tầng nằm giữa hai màu thì dải mép khay chia trái / phải theo phần dư (`segmentsOf`, `tierSegments` trong `components/shelf-map/ShelfPicture.tsx`). Vị trí tầng chỉ là minh họa. 2D = SVG nhìn thẳng, 3D = three.js góc cố định.
- Popup khi bấm kệ: danh sách đủ mẫu → màu → số đôi theo từng size (cùng cách gom với trang Sơ đồ kệ riêng).
- Số kệ riêng trong bảng gán: 41–49 = kệ tường 1–9, 51–55 = kệ treo 1–5, 61 / 62 = đổ đống nam / nữ, 63 = tủ 3 (Source: `constants/shelfLayout.ts` `SPECIAL_SHELF_NUMBERS`). Kệ chưa gán nhóm nào = xám.
- Khu chỉ đếm số lượng (kệ treo, đổ đống, tủ, kệ 29) tô màu xanh dương nhạt theo số lượng, không xét đủ size.
- Source: `src/lib/shelfMap.ts` (`buildShelfInventoryByAssignments`), `components/shelf-map/ShelfMapOverviewCard.tsx`.

### 24.x Hàng 2 trang Tổng quan — 6 ô lấy từ các trang con (OVERVIEW-EXTRA-TILES-01, bản xem thử)
Cùng số, cùng dòng phụ với trang gốc (các trang con giữ nguyên ô của chúng); mỗi ô chỉ VẼ ở một nơi: `components/dashboard-ui/metricTiles.tsx`.
| Ô | Trang gốc | Theo kỳ? | Source |
|---|---|---|---|
| Hòa vốn | Kinh doanh | Có (chỉ tháng/quý/năm) | `buildBusinessSummary().breakEven` |
| Tiền nhập trong kỳ | Mua hàng & NCC | Có | `computePurchaseSpend` (phiếu nhập nếu đủ; không thì cộng bảng tháng) |
| Còn nợ nhà cung cấp | Mua hàng & NCC | Không (số hiện tại) | `buildSupplierDebts` |
| Tiền nằm trong hàng | Tồn kho | Không | `buildInventorySnapshot().stockCost` |
| Size trên kệ | Tồn kho | Không | `buildInventorySnapshot().size` |
| Nhân viên bán được | Nhân viên | Có | `computeStaffSales` (Σ doanh số NV; % trên doanh thu cửa hàng khi số bán phủ hết kỳ) |

## 26. KIỂM TRA SỐ LIỆU — SO HAI NGUỒN DOANH THU + NIÊM PHONG THÁNG (DATA-CHECK-01) — thêm 2026-11-12 (bản xem thử, chờ duyệt)

Source: `src/lib/dataCheck.ts` (`buildMonthCheck`, `diffAgainstSeal`, `recordTotalsByMonth`, `summarizeYear`; test `tests/unit/dataCheck.test.ts`); máy chủ `routes/dataCheck.ts` (`buildYearCheck`; test `routes/dataCheck.test.ts`); trang `components/settings/tabs/DataCheckTab.tsx` (Cài đặt › Dữ liệu › Kiểm tra số liệu, chỉ chủ).

**Vì sao cần:** app giữ doanh thu ở hai nơi — từng hóa đơn (`pos_orders`; 6 ô trang Tổng quan tính từ đây) và bảng doanh thu theo ngày (`revenue_records`, nhập từ báo cáo KiotViet; trang Doanh thu cửa hàng và biểu đồ đọc từ đây). Hai nơi có thể lệch nhau; trang này chỉ ĐỌC và báo chỗ lệch, không sửa số.

**Số của từng tháng (doanh thu thuần, đơn vị đồng, làm tròn tới đồng):**
- Tính từ hóa đơn = `figuresFromOrders(đơn của tháng).net` — đúng hàm của trang Tổng quan (mục 24): Σ doanh thu đơn bán sau giảm giá − Σ giá trị phiếu trả; bỏ đơn hủy; ngày theo giờ Việt Nam. Kèm số hóa đơn bán.
- Bảng theo ngày = Σ cột `net_revenue` của các dòng trong tháng.
- Chênh lệch hai nguồn = (tính từ hóa đơn) − (bảng theo ngày). Bằng 0 = "Khớp"; khác 0 dù 1 đồng = "Lệch".
- So với KiotViet = (số của app) − (số doanh thu thuần KiotViet người dùng gõ), tính riêng cho từng nguồn.

**Hai kiểm tra phụ:**
- Trong chính bảng theo ngày: Σ (tổng tiền hàng − giảm giá − giá trị trả) − Σ `net_revenue`. Khác 0 → trang Doanh thu cửa hàng (đọc cột doanh thu thuần) và biểu đồ Tổng quan (`figuresFromRecords`, cộng theo công thức) có thể hiện hai số khác nhau cho tháng đó.
- Bảng tổng theo ngày `sales_day_summary` (ô Tổng quan đọc cho kỳ dài, mục 24): Σ `net` của tháng − (tính từ hóa đơn). Chỉ so với tháng đã kết thúc (tháng đang chạy bảng chưa có hôm qua/hôm nay).

**Niêm phong:**
- Chỉ tháng đã kết thúc (trước tháng hiện tại theo giờ Việt Nam) và có ít nhất một nguồn có số.
- Lúc niêm phong máy chủ TỰ TÍNH LẠI rồi lưu vào bảng `data_check_seals`: doanh thu thuần từ hóa đơn, số hóa đơn, doanh thu thuần bảng theo ngày, số KiotViet (nếu có nhập), người chốt, lúc chốt. Không dùng số trình duyệt gửi lên.
- "Số đã thay đổi" khi một trong ba số (doanh thu thuần từ hóa đơn, số hóa đơn, doanh thu thuần bảng theo ngày) hiện tại khác số đã lưu — kể cả từ "chưa có" thành "có" hoặc ngược lại. Số KiotViet đã nhập không tham gia so sánh này.
- Niêm phong / bỏ niêm phong ghi vào `audit_logs` (table_name = `data_check_seals`).

**Quy tắc đặc biệt:** tháng không có đơn → "—" (không phải 0); tháng đang chạy không niêm phong được; kết quả nhớ tạm 60 giây ở máy chủ (nút "Tính lại" bỏ qua); chưa có bảng `data_check_seals` (chưa chạy migration 049) → phần so sánh vẫn chạy, chỉ chưa niêm phong được.

**Nguồn dữ liệu đầu vào:** `pos_orders` (bỏ `status = cancelled`), `revenue_records` (cột `date`, `total_gross_revenue`, `discount`, `returns_value`, `net_revenue`), `sales_day_summary` (`net`), `data_check_seals`.
