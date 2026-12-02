# 10 · Báo cáo hiệu năng (đo thật, KHÔNG phải VPS Production)

Môi trường: container 4 vCPU / 15 GB, k6 0.54 chạy **cùng máy** với API (1 tiến trình Node, 2 battle worker), PostgreSQL 16, Redis 7. Kịch bản `load-tests/k6/player.js`: đăng ký, mở trứng, xếp đội, vượt ải, nâng cấp, nhiệm vụ, treo máy, BXH, tham quan, boss, đấu trường, hộp thư, trang bị, tháp — có thời gian suy nghĩ/xem animation (~5 request/phút/người).

| Người chơi đồng thời | Request/giây | p95 đọc | p95 giao dịch | p95 chiến đấu | Lỗi ngoài dự kiến | CPU API | CPU PostgreSQL |
|---|---|---|---|---|---|---|---|
| 1.000 | 92 | 3,6 ms | 36,6 ms | 12,6 ms | 0 | 21% | 15% |
| 2.000 | 184 | 4,3 ms | 37,2 ms | 14,0 ms | 0 | 30% | 31% |
| 3.000 | 275 | 6,4 ms | 37,7 ms | 19,9 ms | 0 | 40% | 54% |

Mỗi mức: tăng 2 phút + giữ 5 phút. p95 giao dịch chủ yếu do đăng ký (scrypt). Ngoại suy tuyến tính 10.000 CCU ≈ 920 req/s → **chưa kiểm chứng**: cần chạy trên VPS thật (6 vCPU, k6 ở máy khác), 60 phút mỗi mức và soak 24 giờ. Không tuyên bố đạt 10.000 CCU.
Lỗi phát hiện nhờ load test và đã sửa: body JSON rỗng trả 500 → nay 400.
Bài stress giảm think time bị gián đoạn do container khởi động lại (dịch vụ dừng) — cần chạy lại.
