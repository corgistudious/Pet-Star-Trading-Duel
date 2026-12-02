# 08 · Trạng thái (02/12/2026)

## Đã hoàn thành và kiểm thử (41/41 test tự động + chạy client thật trong Godot + trình duyệt cho Admin)
Repo: Pet Star sao lưu ở `backup/pet-star-original`; ĐCTC là nội dung chính. 215 Pet tên Việt + nội tại hoạt động trong trận; trứng + bảo hiểm; nâng cấp/tiến hóa/thức tỉnh/khóa/phân giải; đội 6 ô; Mạo Hiểm & Tháp vô tận; trang bị 6 ô × 8 phẩm chất + tinh luyện (may mắn, bảo đảm); Boss thế giới; Đấu trường bất đồng bộ; Thám hiểm; Vườn + cho ăn (thân mật); Học viện; Bảo Điển + danh hiệu; treo máy; nhiệm vụ ngày/tuần/chính/thành tựu; điểm danh; hộp thư hệ thống; giftcode; túi đồ; thông báo; nhà isometric (mua/đặt nội thất, nâng cấp nhà), thời trang, tham quan, nhật ký tương tác, chặn; 8 bảng xếp hạng; Admin API + Admin Panel; nhạc + hiệu ứng âm thanh nguyên bản; load test tới 3.000 CCU cục bộ.

## Giao diện theo concept
Đã dựng lại theo ảnh concept: Nhà (nền loft isometric thật), Pet, Tiệm Kì Thú (NPC, trứng trên bệ, thẻ giá, thanh tích lũy), Mạo Hiểm (bản đồ, nút màn, chương), Tháp Kì Ảo (tháp, danh sách tầng, tiến độ), chuẩn bị tầng (Thông Tin Ải, 6 ô đội), Thưởng Theo Mốc, màn Vượt Tầng Thành Công. Ảnh do OpenAI tạo (0,78 USD).

## Đã triển khai nhưng chưa hoàn thiện / chưa kiểm thử đủ
- Một số màn phụ vẫn dùng nền cũ Pet Star và icon thủ tục làm dự phòng (26 file `interim`).
- Animation: tween (lắc, nhún, bay số sát thương); chưa có sprite sheet/skeleton cho tấn công/kỹ năng/tiến hóa.
- Thời trang Pet, trứng sự kiện/giới hạn, cửa hàng giới hạn, sự kiện theo lịch, IAP (chỉ có kiến trúc tài liệu).
- Build Android/iOS: preset sẵn sàng, chưa build thử. Chưa triển khai VPS (theo yêu cầu).
- 10.000 CCU: chưa kiểm chứng trên VPS.
