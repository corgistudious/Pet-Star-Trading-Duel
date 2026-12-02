# 01 · Kiểm kê tài nguyên (Phase 1)

Nguồn: dự án Pet Star (cùng chủ sở hữu), **chỉ đọc**. Công cụ: `tools/import_petstar.py` (sao chép, không sửa Pet Star). Mọi file có dòng trong `assets/manifest.json` (đường dẫn nguồn, sha256, kích thước, giấy phép, chi phí, trạng thái).

| Nhóm | Số lượng | Định dạng | Trạng thái | Ghi chú |
|---|---|---|---|---|
| Sprite Pet (95 họ, 215 dạng tiến hóa) | 215 | WebP 512 px, nền trong suốt | `ok` | Là hình Pet độc lập, không dính khung thẻ → dùng trực tiếp cho lưới Pet, đội hình, trận đấu |
| Pet Thần (15) | (nằm trong 215) | như trên | `ok` | Chỉ ra ở phẩm chất Đỏ / Ngũ Sắc |
| Nhân vật Nam/Nữ (idle, blink, happy) | 6 | WebP | `ok` | Dùng cho tạo nhân vật, nhà, thanh trên |
| Tiền tệ Đậu Xanh Mini / Sao Ngũ Sắc (+ túi, rương) | 6 | WebP | `ok` | |
| Nguyên liệu (đá cường hóa, mảnh Pet, …) | 6 | WebP | `ok` | |
| Nền sảnh / mở trứng / bàn đấu / bục | 5 | WebP | `interim` | Mượn tạm từ Pet Star, sẽ thay bằng nền riêng (bg_home_loft, bg_egg_shop, bg_tower, bg_adventure, bg_arena) |
| Bộ icon điều hướng + icon chỉ số + trứng | 14 | PNG 128 px | `interim` | Vẽ thủ tục bằng `tools/icon_gen/make_icons.py` (nguyên bản, 0 USD). Thay bằng bộ icon cuối từ pipeline |
| Font Be Vietnam Pro (SemiBold, ExtraBold) + OFL | 2 | TTF | `ok` | Giấy phép SIL OFL 1.1 |

**Còn thiếu (chưa tạo, đã có spec trong `tools/asset-pipeline/ui_assets.json`, 22 mục):** nhà isometric hiện đại, tiệm + NPC chủ tiệm, 3 trứng chính thức, tháp, bản đồ mạo hiểm, đấu trường, 6 icon điều hướng, 7 icon thuộc tính. Đang tạm dừng vì chưa xác minh được giá API ảnh (xem `05-ngan-sach.md`).

**Không dùng** bất kỳ tài nguyên nào của DeckGym, Pokémon hay trò chơi khác. Không dùng emoji thay icon: font không có glyph emoji và client đã bỏ hết emoji (kiểm tra bằng script quét glyph).

Tên tiếng Việt: hiện chỉ 15 Pet Thần có tên Việt; 200 dạng còn lại dùng tên gốc tiếng Anh — cần một lượt đặt tên tiếng Việt (việc còn lại).
