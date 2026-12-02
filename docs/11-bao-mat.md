# 11 · Báo cáo bảo mật (đã làm, có kiểm thử)
- Server quyết định mọi kết quả (trứng, chiến đấu, tinh luyện, phần thưởng, BXH); client chỉ phát animation.
- Mật khẩu scrypt; access token 15 phút + refresh xoay vòng, phát hiện dùng lại; thu hồi phiên (cache 60 s); tài khoản bị khóa mất phiên ngay.
- Idempotency key được **giữ chỗ trước khi xử lý** (sửa lỗi 2 request song song cùng key cùng chạy); ví điều kiện `balance >= x`, sổ cái UNIQUE(account, asset, ref); test đồng thời: mở trứng, vượt ải, nhận thư, giftcode, boss, nhiệm vụ.
- Rate limit Redis theo IP/tài khoản; giới hạn like/ngày tuần tự hóa; Nginx ghi đè X-Forwarded-For.
- Admin: tài khoản riêng, RBAC 5 cấp, MFA TOTP bắt buộc cho thao tác nhạy cảm, Owner không thể bị hạ/khóa, audit log mọi thao tác, host quản trị riêng + allowlist IP.
- Không có secret trong repo/client; API key ảnh chỉ qua biến môi trường/proxy.
Chưa làm: quét dependency tự động (npm audit trong CI), pentest bên ngoài. Không tuyên bố bảo mật tuyệt đối.
