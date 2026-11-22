#!/bin/bash
# Deploy bản DEV (dev.phucsang.com.vn) lên iMac — chạy NGAY TRÊN iMac (do GitHub self-hosted runner gọi).
#
# Khác scripts/deploy-imac.sh (chạy từ MacBook, qua SSH + IP + khóa):
#   script này lấy code từ bản checkout mà runner vừa tải về, nên KHÔNG cần
#   MacBook, SSH, hay địa chỉ IP. Bấm "Run workflow" trên GitHub từ điện thoại là chạy.
#
# Cách dùng (thường do GitHub Actions gọi, không cần gõ tay):
#   ./scripts/deploy-local.sh
#
# Biến môi trường (tùy chọn):
#   RUN_MIGRATIONS=false   → bỏ qua migration SQL (mặc định: true, chỉ áp vào DB dev)
#   CFOBRAIN_DIR=/đường/dẫn → thư mục app trên iMac (mặc định: ~/cfobrain-dev)

set -euo pipefail

# Runner chạy không qua shell đăng nhập → PATH thường thiếu node/npm/docker.
# Chỉ BỔ SUNG vào cuối, không ghi đè PATH có sẵn.
export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"

APP_LABEL="com.cfobrain.app.dev"
APP_DIR="${CFOBRAIN_DIR:-$HOME/cfobrain-dev}"
APP_PORT="3010"
APP_LOG="/tmp/cfobrain-app-dev.log"
RUN_MIGRATIONS="${RUN_MIGRATIONS:-true}"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# ── Kiểm tra an toàn trước khi làm bất cứ thứ gì ──────────────────────────
if [ "$(uname)" != "Darwin" ]; then
  echo "❌ Script này chỉ chạy trên iMac (macOS). Máy hiện tại: $(uname)"
  exit 1
fi

if [ ! -d "$APP_DIR" ]; then
  echo "❌ Không thấy thư mục app: $APP_DIR"
  echo "   Dừng lại để không tạo bản cài mới sai chỗ. Kiểm tra CFOBRAIN_DIR."
  exit 1
fi

if [ ! -f "$APP_DIR/.env.local" ]; then
  echo "❌ Thiếu $APP_DIR/.env.local (chứa khóa Supabase/Claude) — dừng deploy."
  echo "   File này chỉ nằm trên iMac, không có trên GitHub."
  exit 1
fi

VERSION="$(git -C "$SRC_DIR" rev-parse --short HEAD 2>/dev/null || echo 'không-rõ')"
echo "🚀 Bắt đầu deploy lên iMac — phiên bản $VERSION"

# Bước 1: Đồng bộ code từ bản checkout vào thư mục chạy thật
# Không dùng --delete: tránh xóa nhầm file chỉ có trên iMac (dữ liệu, tệp tải lên...)
echo "📦 Đang copy code vào $APP_DIR ..."
rsync -a \
  --exclude='.git' \
  --exclude='.github' \
  --exclude='node_modules' \
  --exclude='dist' \
  --exclude='dist.prev' \
  --exclude='supabase' \
  --exclude='.env' \
  --exclude='.env.*' \
  "$SRC_DIR/" "$APP_DIR/"
echo "✅ Copy xong"

# Bước 2: Chạy migration SQL còn thiếu trên DB dev (lỗi = DỪNG, code mới không lên)
if [ "$RUN_MIGRATIONS" = "true" ]; then
  echo "🗃  Kiểm tra & chạy migration trên DB dev..."
  "$SRC_DIR/scripts/apply-migrations.sh" --staging-local
else
  echo "⏭  Bỏ qua migration (RUN_MIGRATIONS=$RUN_MIGRATIONS)"
fi

# Bước 3: Đổi số phiên bản Service Worker để trình duyệt nhận ra bản mới
BUILD_TIME=$(date +%Y%m%d%H%M%S)
echo "🔖 SW version: $BUILD_TIME"
if [ -f "$APP_DIR/public/service-worker.js" ]; then
  sed -i '' "s/cfo-brain-v[0-9a-zA-Z.]*/cfo-brain-v$BUILD_TIME/g" "$APP_DIR/public/service-worker.js"
fi

# Bước 4: Build (giữ bản cũ để khôi phục nếu build lỗi)
cd "$APP_DIR"
if [ -d dist ]; then
  rm -rf dist.prev
  cp -R dist dist.prev
fi

echo "🔨 Đang cài thư viện và build..."
npm install --silent
if ! npm run build; then
  echo "❌ Build lỗi."
  if [ -d dist.prev ]; then
    rm -rf dist
    mv dist.prev dist
    echo "↩  Đã khôi phục bản build cũ — app đang chạy vẫn dùng bản cũ, không bị gián đoạn."
  fi
  exit 1
fi
echo "✅ Build xong"

# Bước 5: Restart app (launchd)
echo "🔄 Đang restart app..."
if ! launchctl kickstart -k "gui/$(id -u)/$APP_LABEL" 2>/dev/null; then
  launchctl start "$APP_LABEL" || {
    echo "❌ Không restart được $APP_LABEL. Kiểm tra iMac đã đăng nhập tài khoản người dùng chưa."
    exit 1
  }
fi
echo "✅ Restart xong"

# Bước 6: Kiểm tra app sống lại (chờ tối đa ~45 giây)
echo "🩺 Kiểm tra /health ..."
OK=0
for i in $(seq 1 15); do
  sleep 3
  if [ "$(curl -fsS --max-time 5 "http://localhost:$APP_PORT/health" 2>/dev/null || true)" = "OK" ]; then
    OK=1
    break
  fi
done

if [ "$OK" -ne 1 ]; then
  echo "❌ App chưa phản hồi sau khi restart. 50 dòng log gần nhất:"
  tail -50 "$APP_LOG" 2>/dev/null || echo "(không đọc được $APP_LOG)"
  [ -d "$APP_DIR/dist.prev" ] && echo "ℹ️  Bản build trước vẫn còn ở $APP_DIR/dist.prev"
  exit 1
fi

# Ghi lại phiên bản đang chạy để biết app đang ở bản nào
echo "$VERSION $(date '+%Y-%m-%d %H:%M:%S')" > "$APP_DIR/.deployed-version"

echo ""
echo "✅ Deploy thành công! Phiên bản $VERSION đang chạy."
echo "   🌐 https://dev.phucsang.com.vn"
