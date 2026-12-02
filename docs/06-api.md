# 06 · API (REST, tiền tố `/v1`)

Xác thực: `Authorization: Bearer <access>`. Thao tác tốn tài nguyên gửi `Idempotency-Key` (UUID). Lỗi: `{ "error": "<mã>" }` (client dịch sang tiếng Việt).

| Nhóm | Endpoint |
|---|---|
| Sức khỏe | `GET /health`, `GET /health/ready` |
| Tài khoản | `POST /auth/register` · `login` · `refresh` · `logout` · `logout-all` · `delete-request`, `GET /auth/sessions` |
| Nhân vật | `POST /character`, `GET /me`, `POST /idle/claim`, `POST /tutorial`, `GET /config` (tỷ lệ công khai) |
| Trứng | `POST /eggs/open {eggId,count}`, `GET /eggs/history` |
| Pet | `GET /pets` (lọc/sắp xếp), `GET /pets/:id`, `POST /pets/:id/lock` · `level-up` · `star-up` · `enhance` · `evolve`, `POST /pets/decompose` |
| Đội hình | `GET/PUT /teams/:mode` (adventure, tower, arena_attack, arena_defense, boss) |
| Mạo hiểm | `GET /adventure`, `GET /adventure/stages/:n`, `POST /adventure/battle {n}` |
| Tháp | `GET /tower`, `POST /tower/battle {n}` |
| Trận | `GET /battles/:id` (xem lại) |
| Cộng đồng (bất đồng bộ) | `GET /players/search`, `GET /players/:uid`, `POST/DELETE /follows/:uid`, `GET /follows`, `POST /likes/:uid` |
| BXH | `GET /leaderboards/:board` (stage, tower, power, charm, collection) |
| Sưu tập | `GET /codex` |

CSDL: `database/migrations/0001_init.sql` (accounts, sessions, characters, wallets CHECK ≥ 0, ledger UNIQUE, pets, codex, egg_opens, egg_pity, teams, battles, idempotency, follows, likes, audit_log).
