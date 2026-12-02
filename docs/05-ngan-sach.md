# 05 · Ngân sách tạo tài nguyên

| Hạng mục | Trần | Đã chi (theo usage thực tế của API) |
|---|---|---|
| Tổng | 60 USD | **0,7826 USD** (21 lần gọi) |
| Tài nguyên còn thiếu | 50 USD | 0,7826 |
| Dự phòng | 10 USD | 0 |

- Bảng giá do chủ dự án xác nhận ngày 02/12/2026 (gpt-image-2.5/2.6 flare/sunburst, Standard): text input 5 USD/1M token, image input 8 USD/1M, image output 30 USD/1M. Môi trường này không truy cập được trang giá OpenAI (proxy chặn) nên không tự kiểm chứng lại.
- Mỗi lần gọi: giữ chỗ theo mức trần bảo thủ → gọi API → quyết toán theo `usage` thật (`assets/provenance/cost-ledger.jsonl`). Job trùng không gọi lại. Model đã ngừng (gpt-image-1.5) và model chưa xác nhận giá bị chặn ở code (`assert_live_allowed`).
- Ảnh thử (n=1, medium, `gpt-image-2.5-flare`, nền trong suốt): 100 token text vào, 439 token ảnh ra → 0,0137 USD; PNG RGBA, alpha thật (0–254).
- Đã tạo: 7 nền (2.6-flare, high) ~0,04 USD/ảnh; NPC, 3 trứng, bệ, băng-rôn chiến thắng; 8 sprite sheet (vật phẩm, rương, 16 icon menu, 6 icon điều hướng, 7 nguyên tố, 6 trang bị, 14 nội thất) → cắt thành 67 icon riêng.
- Ảnh concept của chủ dự án chỉ có trong khung chat, không có trên đĩa → chưa dùng làm ảnh tham chiếu trực tiếp cho `/images/edits`; prompt mô tả chi tiết từng concept. Nếu chủ dự án đưa file concept vào repo, có thể dùng edits để bám sát hơn.
