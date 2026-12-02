# 05 · Ngân sách tạo tài nguyên

| Hạng mục | Trần | Đã chi |
|---|---|---|
| Tổng | 60 USD | **0 USD** |
| Tài nguyên còn thiếu (UI/nền/icon) | 50 USD | 0 |
| Dự phòng | 10 USD | 0 |

- Pipeline `tools/asset-pipeline/dctc_assets`: dry-run, trần cứng theo hạng mục (`budget.json`), giữ chỗ → xác nhận/hoàn trả trong `assets/provenance/cost-ledger.jsonl`, API key chỉ đọc từ biến môi trường, không bao giờ vào Git/client.
- Lần thử duy nhất: `gpt-image-1.5` trả HTTP 400 "model does not exist" → không tính phí, khoản giữ chỗ 0,07 USD đã hoàn trả.
- **Cần chủ dự án xác nhận** một trong hai: (a) giá gpt-image-2 hiện tại (hoặc cho phép dùng giá niêm yết khi gọi API), hoặc (b) model khác. Lưu ý gpt-image-2 không hỗ trợ nền trong suốt → icon cần bước tách nền.
