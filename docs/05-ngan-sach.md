# 05 · Ngân sách tạo tài nguyên

| Hạng mục | Trần | Đã chi (theo usage thực tế của API) |
|---|---|---|
| Tổng | 60 USD | **2.9536 USD** (67 lần gọi) |
| Tài nguyên còn thiếu | 50 USD | 2.0855 |
| Dự phòng | 10 USD | 0 |

- Bảng giá do chủ dự án xác nhận ngày 02/12/2026 (gpt-image-2.5/2.6 flare/sunburst, Standard): text input 5 USD/1M token, image input 8 USD/1M, image output 30 USD/1M. Môi trường này không truy cập được trang giá OpenAI (proxy chặn) nên không tự kiểm chứng lại.
- Mỗi lần gọi: giữ chỗ theo mức trần bảo thủ → gọi API → quyết toán theo `usage` thật (`assets/provenance/cost-ledger.jsonl`). Job trùng không gọi lại. Model đã ngừng (gpt-image-1.5) và model chưa xác nhận giá bị chặn ở code (`assert_live_allowed`).
- Ảnh thử (n=1, medium, `gpt-image-2.5-flare`, nền trong suốt): 100 token text vào, 439 token ảnh ra → 0,0137 USD; PNG RGBA, alpha thật (0–254).
- Đã tạo: 7 nền (2.6-flare, high) ~0,04 USD/ảnh; NPC, 3 trứng, bệ, băng-rôn chiến thắng; 8 sprite sheet (vật phẩm, rương, 16 icon menu, 6 icon điều hướng, 7 nguyên tố, 6 trang bị, 14 nội thất) → cắt thành 67 icon riêng.
- Ảnh concept của chủ dự án chỉ có trong khung chat, không có trên đĩa → chưa dùng làm ảnh tham chiếu trực tiếp cho `/images/edits`; prompt mô tả chi tiết từng concept. Nếu chủ dự án đưa file concept vào repo, có thể dùng edits để bám sát hơn.

## Đợt 2 (giao diện gọn + nhân vật mới + tính năng còn lại)
- Nhân vật HD nam/nữ (chibi, nền trong suốt) + 8 trang phục tạo bằng `/images/edits` từ ảnh gốc để giữ nguyên khuôn mặt (~0,054 USD/ảnh).
- `gpt-image-2.5-flare` không hỗ trợ tham số `input_fidelity` (HTTP 400 `invalid_input_fidelity_model`, không tính phí) → pipeline bỏ tham số này.
- 10 nền mới: đăng nhập, lò rèn trang bị, học viện, vườn, thám hiểm, đấu trường, boss, bảo điển, sảnh nhiệm vụ, phòng trang trí (3 nền được tạo lại không có nhân vật để giao diện gọn hơn).
- Sprite sheet: 8 hiệu ứng chiến đấu theo hệ, 6 hiệu ứng (hồi máu, khiên, lên cấp, nở trứng, tiến hóa, bạo kích), 8 cây trồng (mầm/chín), 8 huy hiệu hạng, 6 icon học viện, 4 điểm đến thám hiểm.

## Đợt 3 (bám concept từng chi tiết + animation)
- Ảnh concept của chủ dự án lưu ở `design/references/`, cắt từng màn ở `assets-source/concept/` và dùng làm ảnh tham chiếu cho `/images/edits`.
- Tạo lại nền Nhà, Tiệm, Mạo Hiểm, Tháp, Sảnh tầng, Chiến thắng, Pet bằng cách xóa UI khỏi ảnh concept (giữ nguyên bố cục, vật thể, màu); NPC, 3 trứng, bệ, băng-rôn, bộ UI (thanh tiêu đề, tab, nút vàng, pill, ô vật phẩm, panel, nút ?), nút màn/BOSS/sao/nút Chiến Đấu được tách từ concept.
- Animation nhân vật: chu kỳ đi bộ 6 khung + 4 tư thế (ngồi, ngủ, vui, vuốt ve Pet) cho nam và nữ, tạo bằng chỉnh sửa ảnh gốc.
- Tổng: 2.9536 USD / 60 USD.

## Đợt 4 (Premium UI & Animation, 03/12/2026)
- Nhân vật nam/nữ × 5 trang phục: đi bộ 8 khung hướng trước + 8 khung hướng sau, 4 khung đứng nghỉ (trang phục gốc), 4 tư thế (ngồi, ngủ, vui, vuốt ve Pet) cho từng trang phục mua thêm — 30 sheet, ~0,054 USD/sheet.
- Pet: 6 khung di chuyển + 4 khung tấn công cho toàn bộ 95 Pet cấp 1 (gồm 15 Pet Thần, Boss Thế Giới và Pet khởi đầu) — 190 sheet, ~0,05 USD/sheet. Pet cấp 2–3 dùng chuyển động theo dáng cơ thể (shader).
- NPC Tiệm Kì Thú: 4 biểu cảm (cười, chớp mắt, vẫy tay, reo vui).
- Sheet gốc PNG không đưa lên Git (quá nặng); bản WebP của từng sheet được lưu ở `assets/ui/sheets/anim_*.webp`.
- **Tổng đã chi: 14,0949 USD / 60 USD** (theo `usage` thật của API, `assets/provenance/cost-ledger.jsonl`). Còn lại ~45,9 USD.
