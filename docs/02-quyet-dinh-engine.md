# 02 · Quyết định engine client: Godot 4.4

| Tiêu chí | Godot 4.4 | Unity 6 |
|---|---|---|
| Phí / giấy phép | MIT, 0 USD, không runtime fee | Miễn phí đến ngưỡng doanh thu, điều khoản thay đổi nhiều lần |
| Kích thước bản build Android | ~25–35 MB | ~45–70 MB |
| Tài nguyên có sẵn | WebP/PNG/TTF thuần → nhập trực tiếp | Như nhau |
| Chạy headless trong CI/sandbox | Có (`--headless --import`, chụp màn hình bằng Xvfb) | Cần license/Editor nặng |
| UI 2D dọc 9:16, Control/Container | Tốt | Tốt |
| Rủi ro | Hệ sinh thái plugin quảng cáo/IAP nhỏ hơn | — |

**Chọn Godot 4.4.1** (đúng ưu tiên trong Master Prompt). Client chỉ hiển thị: mọi RNG, phần thưởng, trận đấu đều do server quyết định; client phát lại `battle log` (x1/x2/x3, bỏ qua).

Kiểm chứng: `godot --headless --import` + chế độ tự kiểm `-- --autotest=<thư mục>` chạy toàn bộ màn hình trên server thật và lưu ảnh chụp (xem `08-trang-thai.md`).
