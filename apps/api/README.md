# `@careerpilot/api` — backend CareerPilot

Máy chủ HTTP (Express 4 + TypeScript ESM) bọc lõi dùng chung `@local/careerpilot/core`:

| Endpoint | Việc | Gọi AI? |
|---|---|---|
| `GET /api/health` | Trạng thái dịch vụ + đã cấu hình khoá AI chưa | không |
| `POST /api/analyze` | Xem trước kết quả tất định: hồ sơ JD, điểm ATS trước/sau, skill khớp/thiếu, khoảng trống | không |
| `POST /api/agent` | Vòng lặp tool-calling thật của DeepSeek, thực thi trên lõi thật | có (hoặc mock) |
| `POST /api/export` | Ghi Markdown (luôn) + DOCX/PDF (nếu có) vào `data/runtime/exports/<applicationId>/` | không |
| `GET /api/export/:applicationId/:filename` | Tải tệp đã ghi, có chặn path traversal | không |

Mọi hình dạng dữ liệu bám [../../docs/API.md](../../docs/API.md) và [../../docs/CONTRACT.md](../../docs/CONTRACT.md);
mã lỗi luôn là `{ "error": { "code", "message", "details?" } }` với `BAD_REQUEST` 400, `NOT_FOUND` 404,
`AI_UNAVAILABLE` 503, `INTERNAL` 500.

## Cài đặt

```powershell
# từ gốc monorepo
pnpm install
Copy-Item apps/api/.env.example apps/api/.env
```

`apps/api` phụ thuộc `"@local/careerpilot": "workspace:*"` và nạp lõi qua subpath
`@local/careerpilot/core`. Nếu gói lõi chưa có mặt, **máy chủ vẫn khởi động**; các route cần lõi trả
`500 INTERNAL` kèm thông điệp nêu rõ `@local/careerpilot`, không sập khi boot.

## Cấu hình (`.env`, không bao giờ commit)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `DEEPSEEK_API_KEY` | *(rỗng)* | Rỗng ⇒ **mock mode**: không gọi mạng, không gọi AI |
| `DEEPSEEK_MODEL` | `deepseek-chat` | Model gửi lên DeepSeek |
| `PORT` | `4000` | Cổng HTTP |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | Đổi sang endpoint tương thích nếu cần |
| `AI_TIMEOUT_MS` | `60000` | Hạn chờ mỗi lần gọi model |
| `CORS_ORIGINS` | `http://localhost:5173` | Danh sách origin được phép, phân tách bằng dấu phẩy |
| `CAREERPILOT_DATA_DIR` | `<repo>/data` | Gốc dữ liệu runtime (thư mục export nằm dưới đây) |
| `CAREERPILOT_CORE_MODULE` | *(rỗng)* | Ép nạp lõi từ specifier/đường dẫn khác (dùng cho demo/test) |
| `CAREERPILOT_NO_PDF` | *(rỗng)* | `1` ⇒ bỏ hẳn bước chuyển PDF, chỉ cảnh báo |
| `CAREERPILOT_SOFFICE` | *(rỗng)* | Đường dẫn LibreOffice/soffice thủ công |

## Chạy

```powershell
pnpm --filter @careerpilot/api dev        # tsx watch, tự nạp .env
pnpm --filter @careerpilot/api build      # tsc -> dist/
pnpm --filter @careerpilot/api start      # node dist/server.js
pnpm --filter @careerpilot/api typecheck
pnpm --filter @careerpilot/api test
node apps/api/scripts/smoke-live.mjs      # smoke test trên server thật (đã build), in báo cáo đã lược nội dung
```

`tests/ts-loader.mjs` là loader TypeScript nội bộ dùng `stripTypeScriptTypes` + `registerHooks` của Node 24.
Nhờ nó bộ test chạy **trực tiếp trên mã nguồn `.ts`** mà không cần `tsx`/esbuild — tức là không cần spawn
tiến trình con, điều mà sandbox của một số môi trường CI cục bộ chặn (`spawn EPERM`).

## `POST /api/analyze`

```json
{ "cvText": "...", "jdText": "...", "language": "en|vi|both", "targetRole": "Backend Developer" }
```

Trả về **chỉ** phần xem trước tất định, không sinh tài liệu, không gọi model:

```json
{ "jd": {...}, "score": { "before": 74, "after": 75, ... },
  "matchedSkills": [...], "missingSkills": [...], "gaps": [...], "warnings": [] }
```

## `POST /api/agent`

```json
{ "cvText": "...", "jdText": "...", "language": "both",
  "goal": "tailor_cv|write_application_letter|prepare_application",
  "tone": "concise|warm|formal", "companyName": "...", "recipientName": "..." }
```

Trả về `{ mode, toolCalls, message, cv, letter, warnings }`.

Luật của vòng lặp:

- Schema tool lấy từ **một nguồn duy nhất**: `definitions` do lõi export. Chỉ khi lõi không export
  (`apps/api/src/tool-schema.ts` giữ bản sao theo CONTRACT §3) mới dùng bản cục bộ và gắn cảnh báo
  `tool_schema_local_fallback`.
- `cvText`/`jdText` **không bao giờ** được đưa vào lược đồ gửi model: máy chủ tự tiêm chúng vào mọi lời gọi
  tool (`arguments.cvText = "<server-injected>"`). Model chỉ nhận bản tóm tắt tất định của JD/CV.
- Tối đa **6 vòng** tool call; chạm trần ⇒ cảnh báo `tool_round_cap`.
- Tool lỗi ⇒ ghi vào `warnings` (`tool_failure`), không biến câu trả lời thành 500.
- Luôn có `cv` và `letter`: nếu model không gọi được gì, máy chủ chạy `prepareApplication` tất định và gắn
  cảnh báo `deterministic_fallback`.
- `DEEPSEEK_API_KEY` rỗng ⇒ `mode: "mock"`, không có bất kỳ lệnh gọi mạng nào; `toolCalls` là dữ liệu tổng
  hợp có `mock: true` và cảnh báo `mock_mode` / `mock_tool_calls`, nên không ai nhầm là phản hồi của AI.
- Lỗi phía DeepSeek (401/403 khoá, 402 hết số dư, 429 quá hạn mức, timeout) ⇒ `503 AI_UNAVAILABLE` với
  thông điệp nêu đúng nguyên nhân.

## `POST /api/export`

```json
{ "applicationId": "smoke-app-1", "format": "markdown|docx|pdf|all",
  "documents": [{ "name": "cv-en", "markdown": "..." }] }
```

- Ghi vào `data/runtime/exports/<applicationId>/`; `applicationId` và `documents[].name` phải khớp
  `^[a-z0-9._-]+$`, không trùng nhau, tối đa 32 tài liệu, mỗi tài liệu ≤ 200.000 ký tự.
- Markdown **luôn** được ghi (đó là bản gốc để tải về). DOCX/PDF do lõi sinh; nếu lõi không sinh được thì
  trả cảnh báo `DOCX_NOT_PRODUCED` / `PDF_NOT_PRODUCED` / `*_FAILED` — không bao giờ bỏ im lặng.
- Chuyển PDF cần bộ chuyển đổi trên máy (LibreOffice → Word COM → Chromium). Không có thì chỉ cảnh báo.
  Trên máy có Word nhưng COM bị chặn, bước này có thể mất hàng chục giây trước khi cảnh báo
  (`CAREERPILOT_NO_PDF=1` để tắt hẳn).

`GET /api/export/:applicationId/:filename`: kiểm tra mẫu tên trước khi chạm hệ tệp, kiểm tra tệp có thật,
rồi `realpath` và xác nhận vẫn nằm trong thư mục export. Mọi nỗ lực thoát thư mục trả 400/404 và **không**
trả nội dung ngoài.

## Bảo mật & nhật ký

- Chỉ nhận `application/json`; thân yêu cầu tối đa **2 MB** (vượt ⇒ 400 `BAD_REQUEST`).
- Mọi trường lạ/không khai báo ⇒ 400 kèm `details.allowed`.
- Nhật ký là JSON Lines ra `stderr` và **không bao giờ** chứa CV, JD, thư, prompt hay payload: chỉ có
  trường đếm/định danh (`http_request`, `agent_run`, `export_written`, `deepseek_call`, mã lỗi).
- Không có bí mật nào trong mã nguồn; khoá chỉ đến từ biến môi trường.
- CORS chỉ mở cho origin trong `CORS_ORIGINS` (mặc định `http://localhost:5173`).

## Kiểm thử

29 test `node:test` (chạy thật, xem đầu ra trong báo cáo của agent):

- hình dạng `/api/health` ở cả hai chế độ, CORS, 404;
- `/api/analyze` trên fixture CV + JD, các nhánh 400 (trường lạ, thiếu, quá dài, enum sai, sai content-type);
- `/api/agent` mock end-to-end với **0 lệnh gọi mạng**, kiểm tra `mock`/`<server-injected>`/cảnh báo;
- `/api/agent` live với `fetch` giả: lược đồ tool không chứa `cvText`/`jdText`, tool lỗi ⇒ cảnh báo,
  tool lạ bị từ chối, dừng sau 6 vòng, 401 ⇒ 503 `AI_UNAVAILABLE`;
- export: ghi Markdown + tải về, 10 kiểu path traversal bị chặn, tên tài liệu không an toàn, cảnh báo khi
  thiếu định dạng, có DOCX khi lõi có exporter;
- chặn thân > 2 MB, JSON hỏng, và kiểm tra log không rò nội dung;
- tích hợp lõi thật: `/api/analyze`, `/api/agent` mock và `/api/export` (Markdown + DOCX zip) trên
  `@local/careerpilot/core` thật.

## Hạn chế đã biết

- Chưa kiểm chứng lệnh gọi DeepSeek **thật** (môi trường không có `DEEPSEEK_API_KEY`); phần này được phủ
  bằng `fetch` giả ở tầng client.
- `pnpm install` không chạy được trong sandbox của agent (khoá store đọc/ghi bị từ chối); `node_modules`
  của `apps/api` được cài bằng `npm --ignore-scripts` nên **không có** `pnpm-lock.yaml` cập nhật từ phía
  agent này. Trên máy bình thường, `pnpm install` ở gốc là đủ.
- `tsx`/esbuild cần spawn tiến trình phụ, sandbox hiện tại chặn; vì vậy `pnpm dev` và lệnh test cũ dùng
  `tsx` không chạy được ở đây. Bộ test đã chuyển sang loader nội bộ (ở trên) và vẫn chạy được ở mọi nơi.
