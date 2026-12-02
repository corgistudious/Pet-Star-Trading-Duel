# 07 · Hướng dẫn chạy & triển khai

## Chạy cục bộ
```bash
npm ci && npm run build && npm test          # 29 test (rules, battle, API trên PG + Redis thật)
export DATABASE_URL=postgres://dctc:dctc_dev@127.0.0.1:5432/dctc_dev REDIS_URL=redis://127.0.0.1:6379/8 JWT_SECRET=<≥32 ký tự> PORT=8080
node apps/game-server/dist/migrate.js && node apps/game-server/dist/server.js
bash tools/sync_client_assets.sh             # chép assets + data vào client
godot --path apps/game-client                # hoặc --headless --import
godot --path apps/game-client -- --autotest=/tmp/shots   # tự đi qua mọi màn hình, lưu ảnh
```

## VPS (Contabo, Ubuntu 24.04) — chưa thực hiện, cần quyền truy cập
1. `bash infrastructure/scripts/preflight.sh` (chỉ đọc: RAM, đĩa, cổng, container hiện có — **không đụng Corgi-Bot / MongoDB / Nginx hiện tại**).
2. `cp infrastructure/.env.example infrastructure/.env` và điền secret **trên server** (không commit).
3. `docker compose -p dctc -f infrastructure/docker-compose.yml up -d` — mạng `dctc_net`, volume `dctc_pg`/`dctc_redis`, API chỉ bind `127.0.0.1:18080`, PG/Redis **không mở ra Internet**.
4. Thêm `infrastructure/nginx/dctc.conf` dưới dạng file site **mới** (không ghi đè cấu hình cũ), `nginx -t` rồi reload.
5. Sao lưu: `infrastructure/scripts/backup.sh` (pg_dump nén, xoay vòng); khôi phục thử vào DB `dctc_restore` bằng `restore.sh`.
Không triển khai Production khi chưa có xác nhận của chủ dự án; không chạy load test trên Production.
