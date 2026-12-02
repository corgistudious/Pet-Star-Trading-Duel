# 08 · Trạng thái (trung thực)

## Đã làm và đã kiểm chứng
- Config + rules + battle engine: 16 test (tỷ lệ trứng 200k lượt trong 4σ, giới hạn thiên phú, pity, chỉ số, ô đội hình, tinh luyện có pity, sinh màn, idle, tất định, kết thúc, hiệu năng < 5 ms/trận, đội khởi đầu thắng màn 1 ≥ 95%).
- Game server: 13 test API trên PostgreSQL + Redis thật (tài khoản, nhân vật, mở trứng + đồng thời, nâng cấp, đội hình, mạo hiểm/tháp + đồng thời, idle, cộng đồng, config, rate limit). **Tổng 29/29.**
- Client Godot: 13 màn (đăng nhập, tạo nhân vật, nhà, Pet, chi tiết Pet, đội hình, Tiệm Kì Thú, Mạo Hiểm, Tháp Kì Ảo, trận đấu, Khác/BXH/theo dõi/tài khoản). Chế độ `--autotest` đăng ký tài khoản thật, mở trứng, xếp đội, đi qua mọi màn, đánh Màn 1 và xác nhận phần thưởng được server cộng (Đậu Xanh 30.000 → 30.340). Lỗi phát hiện nhờ ảnh chụp và đã sửa: nhãn co về 0 px, nội dung trang cao 0 px (anchor), emoji không có glyph, tràn ngang ở Tiệm, đội khởi đầu thua màn 1.

## Chưa làm (không được coi là hoàn thành)
Trang bị + tinh luyện (mới có luật + test, chưa có endpoint/màn), Boss thế giới, Đấu trường bất đồng bộ, Thám hiểm, Vườn, Học viện, Trang trí nhà / tham quan, nhiệm vụ / thư / giftcode / sự kiện, Admin Panel (RBAC/MFA), âm thanh, tên tiếng Việt cho 200 dạng Pet, tài nguyên cuối (đang dùng tạm 19 file `interim`), load test k6 (chưa có số CCU nào được công bố), build Android/iOS, triển khai VPS.
