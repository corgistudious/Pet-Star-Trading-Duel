# Đại Chiến Thú Cưng

Game sưu tầm / chiến thuật / idle RPG, chibi 2D, màn hình dọc 9:16, tiếng Việt, một người chơi trực tuyến (server quyết định mọi kết quả).

```
apps/game-client      Godot 4.4 (GDScript)
apps/game-server      Node 22 + TypeScript + Fastify + PostgreSQL + Redis
packages/game-config  dữ liệu cân bằng có phiên bản, loài, kỹ năng
packages/game-rules   RNG, trứng, chỉ số, tiến độ, idle, tinh luyện
packages/battle-engine mô phỏng 6v6 tất định + log phát lại
database/migrations   SQL
infrastructure        Docker Compose riêng (project dctc), Nginx site, backup/restore/preflight
tools                 nhập tài nguyên, pipeline ảnh có trần ngân sách, icon tạm, đồng bộ client
assets                tài nguyên + manifest nguồn gốc
docs                  01–08 (kiểm kê, engine, kiến trúc, quyết định, ngân sách, API, triển khai, trạng thái)
```

Bắt đầu: `docs/07-trien-khai.md`. Trạng thái thật: `docs/08-trang-thai.md`.
