# Deploy từ điện thoại (không cần MacBook)

> Mục tiêu: dù đang ở MacBook hay chỉ có điện thoại, vẫn bấm một nút là app trên iMac được cập nhật.

## Nguyên lý (đọc 30 giây)

Trên iMac có một "người nhận lệnh" (GitHub runner) luôn chờ. Khi anh/chị bấm **Run workflow** trên GitHub, người nhận lệnh này tải code mới nhất về iMac, build, restart app và kiểm tra app đã sống lại chưa. Không cần SSH, không cần MacBook, không cần mở cổng router.

- Deploy **chỉ chạy khi bấm tay**, không tự chạy khi merge code.
- Chỉ deploy được code ở nhánh **main**.
- File khóa bí mật `.env.local` **chỉ nằm trên iMac**, không bao giờ lên GitHub.

---

## Phần 1 — Cài đặt MỘT LẦN trên iMac (khoảng 10 phút)

Làm ngồi trước iMac, đăng nhập đúng tài khoản người dùng đang chạy app (tài khoản `mac`).

### Bước 1: Lấy lệnh cài từ GitHub

1. Vào repo trên github.com → **Settings** → **Actions** → **Runners**.
2. Bấm **New self-hosted runner**.
3. Chọn **macOS**. Chọn đúng loại chip của iMac: iMac đời Intel chọn **x64**, iMac chip Apple M chọn **ARM64**.
4. GitHub hiện sẵn các lệnh. Mở **Terminal** trên iMac, sao chép từng khối lệnh trên trang GitHub và dán vào, bấm Enter.
5. Đến bước `./config.sh ...` thì chỉ cần bấm **Enter** cho mọi câu hỏi (dùng giá trị mặc định). Nhãn (labels) mặc định đã có `self-hosted` và `macOS`, đúng với file workflow.

### Bước 2: Cho runner tự chạy mỗi khi iMac bật

Vẫn trong thư mục runner trên Terminal, chạy lần lượt:

```
./svc.sh install
./svc.sh start
./svc.sh status
```

Dòng cuối phải báo đang chạy (started / running).

### Bước 3: Cài đặt iMac để luôn sẵn sàng

Vào **Cài đặt hệ thống** (System Settings) trên iMac:

1. **Người dùng & Nhóm** (Users & Groups) → bật **Tự động đăng nhập** (Automatically log in) cho tài khoản `mac`. Runner cần tài khoản này đang đăng nhập để restart được app.
2. **Năng lượng** (Energy) → bật **Khởi động tự động sau khi mất điện** và tắt chế độ tự ngủ khi cắm điện.
3. Docker Desktop phải tự mở khi đăng nhập (vì database Supabase chạy trong Docker).

### Bước 4: Kiểm tra

Quay lại trang **Settings → Actions → Runners** trên GitHub. Runner của iMac phải hiện **Idle** (màu xanh).

---

## Phần 2 — Dùng hằng ngày từ điện thoại

1. Mở trình duyệt điện thoại, vào github.com, đăng nhập, mở repo.
2. Chọn tab **Actions** → bên trái chọn **Deploy lên iMac**.
3. Bấm **Run workflow**. Nhánh để **main**.
4. Ô "Chạy migration SQL" để mặc định (bật). Chỉ tắt nếu biết chắc không có thay đổi database.
5. Bấm **Run workflow** màu xanh.
6. Chờ khoảng 2-5 phút. Bấm vào lần chạy vừa tạo để xem tiến trình. Dấu ✅ xanh là deploy xong, dấu ❌ đỏ là có lỗi (xem Phần 4).

> Nếu trên điện thoại không thấy nút **Run workflow**, chọn menu của trình duyệt → **Yêu cầu trang web dành cho máy tính** (Desktop site).

### Sửa code từ điện thoại

1. Nhờ Claude sửa code trong chat. Claude tạo một nhánh và một **pull request**.
2. Trên app hoặc web GitHub, mở pull request, đọc tóm tắt, bấm **Merge**.
3. Làm Phần 2 ở trên để đưa bản đã merge lên iMac.

---

## Phần 3 — Từ MacBook

Cách cũ vẫn dùng được: `npm run deploy` (chạy `scripts/deploy-imac.sh`). Hai cách cùng ghi vào một thư mục `~/cfobrain` trên iMac nên có thể dùng xen kẽ.

---

## Phần 4 — Khi có sự cố

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Workflow đứng ở "Queued / Waiting for a runner" mãi | iMac đang tắt, ngủ hoặc mất mạng, hoặc runner chưa chạy | Bật iMac, kiểm tra mạng. Trên iMac chạy `./svc.sh status` trong thư mục runner, nếu dừng thì `./svc.sh start` |
| ❌ "Thiếu .env.local" | File khóa bị mất khỏi `~/cfobrain` | Khôi phục `.env.local` từ bản sao lưu. Script dừng sớm nên app cũ vẫn chạy bình thường |
| ❌ "MIGRATION LỖI" | File SQL mới bị lỗi | Script đã dừng, code mới chưa lên, app cũ vẫn chạy. Gửi log cho Claude để sửa file migration |
| ❌ "Build lỗi" | Code mới có lỗi biên dịch | Script tự khôi phục bản build cũ, app vẫn chạy bản cũ. Gửi log cho Claude để sửa |
| ❌ "App chưa phản hồi" sau restart | Server khởi động lỗi | Log 50 dòng cuối hiện ngay trong lần chạy. Bản build trước còn ở `~/cfobrain/dist.prev` để khôi phục khi cần |
| ❌ "Không restart được" | iMac chưa đăng nhập tài khoản người dùng | Đăng nhập iMac (hoặc bật Tự động đăng nhập ở Bước 3) rồi chạy lại |

### Biết app đang chạy phiên bản nào

Trên iMac, file `~/cfobrain/.deployed-version` ghi mã phiên bản và giờ deploy gần nhất.

---

## Quy tắc an toàn

- **Repo phải ở chế độ Private.** Runner chạy code từ repo trên chính iMac, nên người lạ không được phép gửi code vào repo.
- Không đưa khóa API, mật khẩu, file backup `.sql` có dữ liệu thật lên GitHub.
- Script `deploy-local.sh` **không dùng `--delete`**: file chỉ có trên iMac (dữ liệu, tệp tải lên) không bao giờ bị xóa khi deploy. Hệ quả: file đã xóa khỏi code có thể còn sót trên iMac, không ảnh hưởng việc chạy app.
- Mỗi lần deploy là một quyết định của chủ app: không bật tự deploy khi merge.

## File liên quan

| File | Vai trò |
|---|---|
| `.github/workflows/deploy.yml` | Nút "Run workflow" trên GitHub |
| `scripts/deploy-local.sh` | Các bước deploy, chạy ngay trên iMac |
| `scripts/apply-migrations.sh` | Chạy migration SQL (thêm tùy chọn `--prod-local`) |
| `scripts/deploy-imac.sh` | Cách deploy cũ từ MacBook (giữ nguyên) |
