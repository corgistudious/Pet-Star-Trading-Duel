# 03 · Kiến trúc

```
Godot client ──HTTPS/REST (JSON, Idempotency-Key)──► Nginx ──► game-server (Fastify, Node 22, stateless, N bản)
                                                                │  ├─ worker_threads: battle pool (hàng đợi có giới hạn → 503 Retry-After)
                                                                │  ├─ PostgreSQL 16 (nguồn sự thật: ví + sổ cái, Pet, tiến độ)
                                                                │  └─ Redis 7 (rate limit, BXH sorted set, cache hồ sơ, presence)
```

- **Không WebSocket, không chat, không giao dịch trực tiếp, không realtime multiplayer** (đúng phạm vi).
- `packages/game-config`: dữ liệu cân bằng có phiên bản (`balance-1`), loài, kỹ năng. Validator chạy khi khởi động.
- `packages/game-rules`: RNG sfc32 có seed, tỷ lệ ppm (mỗi bảng tổng = 1.000.000), trứng + bảo hiểm, tư chất, thiên phú, chỉ số, chiến lực, sinh màn chơi theo (phiên bản, n), idle, tinh luyện có pity.
- `packages/battle-engine`: mô phỏng 6v6 tất định (cùng seed → cùng kết quả), log nén `[hiệp, loại, actor, target, giá trị, cờ]`, < 5 ms/trận.
- `apps/game-server`: xác thực (scrypt, access token HS256 15 phút, refresh xoay vòng + phát hiện dùng lại), ví dùng `UPDATE … WHERE balance >= x` + sổ cái `UNIQUE(account, asset, ref)` → không âm, không cộng đôi; idempotency table cho mọi thao tác tốn tài nguyên; trận đấu lưu seed + log để xem lại.
- **Mở rộng tới 10k CCU (thiết kế, chưa kiểm chứng tải):** API stateless → tăng bản; trận chạy trong worker; BXH đọc Redis; hồ sơ cache 60 s; PG pool có giới hạn; rate limit theo IP/tài khoản. Con số CCU chỉ được công bố sau khi chạy k6 theo `load-tests/` (chưa làm).

Thư mục: xem README.
