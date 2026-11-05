# Canh app từ bên ngoài (khi iMac tắt)

> Làm xong 2026-11-05 (SYSTEM-MAP-01). File workflow: `.github/workflows/watchdog.yml`.

## Vì sao cần
Script canh sức khỏe (`scripts/health-alert.sh`) và cảnh báo Zalo của app đều chạy **ngay trên iMac**. iMac tắt, mất điện hoặc mất mạng thì cả hai cùng im — không ai báo. Workflow này chạy trên máy chủ của GitHub nên vẫn báo được.

## Cách hoạt động
- 15 phút gọi `https://app.phucsang.com.vn/health` một lần, thử 3 lần cách nhau 20 giây (tránh báo nhầm do rớt mạng thoáng qua).
- Không trả 200 → workflow báo lỗi → GitHub gửi **email** cho bạn, tab Actions hiện dấu đỏ.
- Nếu khai báo thêm 2 secret Zalo (bên dưới) → nhắn **Zalo** luôn.
- Đổi địa chỉ canh: repo → Settings → Secrets and variables → Actions → tab **Variables** → thêm `CFOBRAIN_HEALTH_URL`.

## Việc cần làm (một lần)
1. **Gộp nhánh vào `main`.** GitHub chỉ chạy lịch cho workflow nằm ở nhánh `main`.
2. **Bật email báo lỗi workflow:** GitHub → ảnh đại diện → Settings → Notifications → mục *System* → *Actions* → chọn gửi email cho "Only notify for failed workflows".
3. **Chạy thử:** repo → Actions → "Canh app từ bên ngoài" → Run workflow. Phải ra dấu ✅. Nếu ra ❌ dù app đang chạy, có thể Cloudflare đang chặn máy GitHub — báo lại để chỉnh.
4. **(Tuỳ chọn) Nhắn Zalo:** repo → Settings → Secrets and variables → Actions → New repository secret: `ZALO_OA_ACCESS_TOKEN` và `ZALO_FOLLOWER_ID` (cùng giá trị với `.env.local` trên iMac). Lưu ý mã Zalo là mã cố định, hết hạn thì tin sẽ không tới — vẫn còn email.

## Giới hạn
- GitHub có thể chạy lịch trễ vài phút; nghĩa là phát hiện tối đa ~15–25 phút sau khi iMac tắt.
- Đang mất điện thì email vẫn tới (GitHub gửi, không phải iMac).
- Mỗi lần chạy lỗi gửi một email → sự cố kéo dài sẽ nhiều email (cứ 15 phút một). Muốn thưa hơn, sửa dòng `cron` trong file workflow.
- Repo công khai không có hoạt động 60 ngày thì GitHub tạm dừng workflow lịch.
- Chỉ canh được "app có trả lời không". Không biết số liệu đúng hay sai.
