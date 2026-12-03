# CareerPilot

CareerPilot nhận một CV và một JD rồi trả lại CV đã điều chỉnh cho đúng vị trí đó cùng một
application letter, mỗi thứ bằng cả tiếng Anh và tiếng Việt. Nó chỉ chọn, bỏ và sắp xếp lại những gì
đã có trong CV gốc — không thêm kinh nghiệm, không thêm kỹ năng mà CV chưa nêu; kỹ năng JD đòi hỏi
mà CV thiếu được báo thành "gap" để chính bạn quyết định. Cùng một bộ máy đó chạy ở ba nơi: tool
trong phiên DSH, REST API Express và giao diện React/Vite của project này.

Hợp đồng nguồn: [docs/CONTRACT.md](docs/CONTRACT.md) (plugin) và [docs/API.md](docs/API.md) (REST).

Mã nguồn đang được viết song song, nên mọi mô tả về "hiện có gì" dưới đây là ảnh chụp ngày
2026-12-03; chỗ nào chưa có bằng chứng đều ghi rõ **chưa kiểm chứng**.

## Plugin DSH

Bundle `@local/careerpilot`, khai báo trong [plugins/careerpilot/package.json](plugins/careerpilot/package.json)
(`dsh.bundle.patch` → [cordis.patch.yml](plugins/careerpilot/cordis.patch.yml)), entry
[index.js](plugins/careerpilot/index.js) export `name`, `inject: ['tools']`, `apply(ctx)`.

Ba tool của bundle, đăng ký vào profile khi plugin được bật:

| Tool | Việc |
|---|---|
| `tailor_cv` | CV điều chỉnh theo JD: điểm khớp trước/sau, kỹ năng khớp/thiếu, `changes[]` giải thích lý do |
| `write_application_letter` | Application letter theo JD, có `tone`, `recipientName`, `companyName`, `senderName` |
| `prepare_application` | Chạy một lần cả hai, gom về `files` của từng ngôn ngữ |

Tham số đầy đủ ở [plugins/careerpilot/README.md](plugins/careerpilot/README.md). Không tool nào gọi
mạng, gửi email hay nộp hồ sơ; tệp chỉ ghi trong `outputDir` (mặc định `./careerpilot-out`).

Câu người dùng thật sự gõ trong phiên DSH:

```text
CV của tôi ở ./cv.md, JD ở ./jd.txt. Điều chỉnh CV cho vị trí này và viết thư ứng tuyển, bản tiếng
Anh và tiếng Việt, đừng thêm kinh nghiệm nào tôi không có.
```

Agent sẽ gọi `prepare_application` (hoặc `tailor_cv` rồi `write_application_letter`) với
`cvPath`/`jdPath` đó, rồi đọc `changes[]` để giải thích nó đã đổi gì và vì sao.

## Ghép với plugin `job-cv-match`

CareerPilot **không** tìm việc và **không** chứa lại mã tìm kiếm của plugin khác. Hai bundle nằm
cùng một profile DSH và bổ sung cho nhau:

1. `match_jobs` của `@local/job-cv-match` tìm tin tuyển dụng theo CV (tool này có mặt trong phiên DSH
   đang chạy).
2. Người dùng chọn một tin.
3. `tailor_cv` + `write_application_letter` xử lý JD của đúng tin đó.

Nếu chưa cài `job-cv-match`, plugin này vẫn dùng được: chỉ cần dán JD (hoặc trỏ tệp JD) trực tiếp.

## Cài vào DSH

Có hai đường, chọn một:

**A. Từ thư mục đã clone trên máy** — DSH → **Plugins → Add plugin** → trỏ tới thư mục
`plugins/careerpilot` (không phải thư mục gốc repo). Bật plugin trong profile, rồi kiểm tra bằng
`node --check plugins/careerpilot/index.js`.

**B. Clone rồi thêm**

```bash
git clone <DÁN-URL-REPO-CỦA-BẠN-VÀO-ĐÂY> careerpilot-plugin
```

```text
<URL-REPO-CỦA-BẠN>  ← placeholder, bạn điền sau khi đẩy repo lên GitHub
                     (hướng dẫn đẩy repo: docs/GITHUB.md)
```

Sau khi clone, làm như đường A: **Plugins → Add plugin** → `careerpilot-plugin\plugins\careerpilot`.
Cài đặt không kèm bước nào gọi mạng, không cần provider; chỉ cần profile có `tools`.

Trạng thái bundle (cập nhật 2026-12-03): **đã nối xong và có test**.
[src/index.js](plugins/careerpilot/src/index.js) export `parseJd`, `parseCv`, `scoreCvAgainstJd`,
`tailorCv`, `writeApplicationLetter`, `prepareApplication` cùng nhóm ghi tệp
(`writeApplicationFiles`, `markdownToDocx`, `markdownToHtml`, `convertDocxToPdf`), khớp §5 của hợp đồng.
[index.js](plugins/careerpilot/index.js) của bundle đăng ký đúng ba tool `tailor_cv`,
`write_application_letter`, `prepare_application` (tool mẫu `careerpilot_inspect` đã xoá).
Test: 37/37 đạt (`core.test.mjs` 17, `tools.test.mjs` 15, `html.test.mjs` 5) — bằng chứng chạy thật ở
[plugins/careerpilot/docs/evidence.md](plugins/careerpilot/docs/evidence.md).
[acceptance.json](plugins/careerpilot/acceptance.json): `scopeConfirmed: true`, cả hai tiêu chí `passed`.
Việc còn lại là thao tác của bạn: cài bundle vào profile và mở phiên DSH mới để thấy tool.

## Project FE/BE

React + Vite (FE) và Node/Express TS (BE). Cả hai dùng đúng lõi `@local/careerpilot`, không chép
lại logic — xem [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Chạy

Yêu cầu: Node >= 22, `pnpm` (root khai `packageManager: pnpm@12.23.0`).

```bash
pnpm install
```

```powershell
Copy-Item .env.example .env             # biến cho lần chạy ở root
Copy-Item apps\api\.env.example apps\api\.env   # BE đọc mẫu đầy đủ ở đây
```

```bash
pnpm dev
```

Kết quả theo thiết kế: API ở `http://localhost:4000`, web ở `http://localhost:5173`. Vite dev server
proxy `/api` sang `http://localhost:4000` ([apps/web/vite.config.ts](apps/web/vite.config.ts)), nên
FE gọi đường dẫn tương đối `/api/...`.

Biến môi trường: root [.env.example](.env.example) có `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL`, `PORT`;
BE có mẫu đầy đủ hơn ở [apps/api/.env.example](apps/api/.env.example) (thêm `DEEPSEEK_BASE_URL`,
`AI_TIMEOUT_MS`, `CAREERPILOT_DATA_DIR`, `CORS_ORIGINS`). Bỏ trống khoá vẫn chạy được ở chế độ mock.
Tiến trình API chạy với cwd `apps/api`, nên biến cần nằm trong `apps/api/.env`.

Trạng thái đã kiểm chứng (2026-12-03): `apps/api` build và chạy thật — `GET /api/health`,
`POST /api/analyze` (điểm 74 → 75), `POST /api/agent` (mock, `toolCalls=[prepare_application]`),
`POST /api/export` ghi `cv-en.md` 1362 B + `cv-en.docx` 6332 B, 10 kiểu path traversal bị chặn `400`;
29 test API đạt. `apps/web` typecheck `strict` đạt và smoke render 22/22 (kể cả escape `<script>`).

**Chưa kiểm chứng:** `pnpm install` ở root và `vite build` chưa chạy được **trong sandbox của agent**
(bị chặn tiến trình con: `spawn EPERM`, khoá pnpm-store); `node_modules` hiện do `npm --ignore-scripts`
cài cho từng app. `concurrently` đã được khai trong root `package.json` nên `pnpm dev` sẽ hoạt động sau
`pnpm install` ở máy bình thường. `pnpm test` chạy
`node --test plugins/careerpilot/tests/*.test.mjs`.

### Ba màn hình (theo hợp đồng API)

Lớp gọi API đã có ở [apps/web/src/api/client.ts](apps/web/src/api/client.ts) (kèm
[types.ts](apps/web/src/api/types.ts)); các component UI **đang hoàn thiện**. Ba màn suy ra từ
[docs/API.md](docs/API.md):

| Màn | Làm gì | Gọi |
|---|---|---|
| Nhập liệu | Dán/chọn CV và JD, chọn ngôn ngữ, `targetRole`; xem trước điểm khớp và kỹ năng thiếu ngay khi gõ | `POST /api/analyze` (tất định, không gọi LLM) |
| Soạn hồ sơ | Bấm chạy: xem `toolCalls` model đã gọi, CV điều chỉnh và thư ở cả hai ngôn ngữ, kèm `changes[]`, `gaps[]`, `warnings[]` | `POST /api/agent` |
| Xuất tệp | Chọn Markdown/DOCX/PDF, ghi ra `data/runtime/exports/<applicationId>/`, tải từng tệp | `POST /api/export`, `GET /api/export/:applicationId/:filename` |

### Chế độ mock nghĩa là gì

Không có `DEEPSEEK_API_KEY` (hoặc gọi BE ở chế độ đó) thì **không có request nào ra Internet**:
BE chạy thẳng bộ máy tất định, trả `"mode": "mock"` và đánh dấu `toolCalls` là mock để UI hiển thị
đúng sự thật — không giả vờ đã gọi model. `GET /api/health` cho biết `ai.configured` và `ai.mock`.
Kết quả trong mock là bản tất định: đúng bất biến trung thực nhưng câu chữ thô hơn.

## Bất biến trung thực

Đây là luật cứng, không phải tuỳ chọn của model ([docs/CONTRACT.md](docs/CONTRACT.md) §4):

1. Mọi dòng trong CV điều chỉnh truy nguyên được về một dòng của CV gốc. Bộ máy chỉ được chọn, bỏ,
   sắp xếp lại, đổi nhãn mục và ghép lại câu mở đầu từ chính sự kiện có trong CV.
2. Không thêm kỹ năng CV chưa nêu. Kỹ năng JD yêu cầu mà CV thiếu vào `missingSkills[]` và mục "Gap"
   riêng — không bao giờ được nhét vào phần kỹ năng.
3. `changes[]` là bằng chứng kiểm toán: mỗi thay đổi có `kind`, `where`, `why`, `evidence`.
4. Test phải chứng minh không bullet nào xuất hiện mà không có trong CV gốc — xem
   [core.test.mjs](plugins/careerpilot/tests/core.test.mjs) (17 test) và
   [tools.test.mjs](plugins/careerpilot/tests/tools.test.mjs) (15 test).

## Giới hạn đã biết

- **PDF cần bộ chuyển đổi bên ngoài.** Thứ tự thử theo [pdf.js](plugins/careerpilot/src/pdf.js):
  Chromium headless (Edge/Chrome → Markdown → HTML → `--print-to-pdf`, ~1–3 s), rồi LibreOffice
  (`CAREERPILOT_SOFFICE`), rồi Microsoft Word qua COM — **tắt mặc định** (`CAREERPILOT_WORD=1` mới bật)
  vì Word bật GUI, mở hộp thoại lỗi "Word could not create the work file…" khi thư mục temp bị chặn và
  để lại tiến trình nền. Không có converter nào, hoặc đặt `CAREERPILOT_NO_PDF=1` → chỉ ghi Markdown +
  DOCX kèm `warnings[]` nêu rõ lý do. Đã chạy thật: hai tệp PDF hợp lệ (`%PDF-`, ~78 KB) cho CV EN/VI
  trên máy này qua Edge headless.
- **Bộ điều chỉnh là tất định, không tự viết lại văn.** Nó chọn lại dòng, đổi thứ tự, đổi nhãn mục;
  muốn câu chữ mượt hơn thì chính agent (hoặc model) phải trau lại — vẫn trong giới hạn chỉ dùng sự
  kiện có trong CV.
- **Chỉ tập trung IT/software, thị trường Việt Nam.** Từ vựng, mẫu CV và cách đọc JD tối ưu cho ngữ
  cảnh đó; ngành khác nằm ngoài phạm vi.
- **Khớp kỹ năng theo từ vựng (lexical).** Dựa trên tên kỹ năng/từ khoá xuất hiện trong JD và CV, có
  chuẩn hoá cách viết ([skills.js](plugins/careerpilot/src/skills.js)); không suy luận ngữ nghĩa kiểu
  "React" ≈ "frontend framework".
- **Không gửi email, không nộp hồ sơ, không thoả thuận lương.** Bạn tự gửi.
- **Điểm số là coverage từ khoá ATS**, không phải xác suất đỗ phỏng vấn.
- **Ngoài phạm vi phiên bản này:** UI trong DSH (UI nằm ở project FE/BE), và mọi thứ liên quan tới
  tạo ra kinh nghiệm không có thật.

## Cấu trúc repo

| Đường dẫn | Nội dung |
|---|---|
| [README.md](README.md) | Tài liệu này |
| [docs/CONTRACT.md](docs/CONTRACT.md) | Hợp đồng bundle + API lõi dùng chung (§5) |
| [docs/API.md](docs/API.md) | Hợp đồng REST của `apps/api` |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Luồng dữ liệu, một lõi ba bề mặt, vị trí vòng tool calling |
| [docs/GITHUB.md](docs/GITHUB.md) | Đưa repo lên GitHub, checklist trước khi push |
| [package.json](package.json) | Root workspace: `dev`, `test`, `check:plugin` |
| [pnpm-workspace.yaml](pnpm-workspace.yaml) | Workspace: `plugins/*`, `apps/*`, `packages/*` |
| [pnpm-lock.yaml](pnpm-lock.yaml) | Lockfile của workspace |
| [tsconfig.base.json](tsconfig.base.json) | Cấu hình TypeScript dùng chung |
| [.gitignore](.gitignore) | Chặn `data/runtime/`, `careerpilot-out/`, `.env`, PDF/DOCX sinh ra |
| [.env.example](.env.example) | Mẫu biến môi trường cho lần chạy ở root |
| [plugins/careerpilot/](plugins/careerpilot/) | Bundle DSH `@local/careerpilot` |
| [plugins/careerpilot/index.js](plugins/careerpilot/index.js) | Entry: đăng ký tool với `ctx.tools` (hiện là tool mẫu) |
| [plugins/careerpilot/cordis.patch.yml](plugins/careerpilot/cordis.patch.yml) | Bundle patch nhúng plugin vào profile |
| [plugins/careerpilot/src/](plugins/careerpilot/src/) | Lõi dùng chung: `index.js`, `cv-parse.js`, `jd-parse.js`, `score.js`, `skills.js`, `tailor.js`, `letter.js`, `prepare.js`, `labels.js`, `text.js`, `files.js`, `docx.js`, `html.js`, `pdf.js`, `tools.js`, `tools-render.js` |
| [plugins/careerpilot/tests/](plugins/careerpilot/tests/) | Test của khung (`node --test`); test cho lõi chưa có |
| [plugins/careerpilot/docs/](plugins/careerpilot/docs/) | [permissions.md](plugins/careerpilot/docs/permissions.md), [evidence.md](plugins/careerpilot/docs/evidence.md) |
| [plugins/careerpilot/acceptance.json](plugins/careerpilot/acceptance.json) | Tiêu chí chấp nhận: `scopeConfirmed: true`, cả hai `passed` |
| [apps/api/](apps/api/) | **Đang hoàn thiện** — Express TS, cổng 4000: có `package.json`, `tsconfig.json`, `.env.example`; `src/` đang mở rộng (`types.ts`, `errors.ts`, `log.ts`, `config.ts`, `tool-schema.ts`); `server.ts` và các route chưa có |
| [apps/web/](apps/web/) | **Đang hoàn thiện** — React + Vite, cổng 5173: có `index.html`, `vite.config.ts`, `src/api/`, `src/components/`, `src/lib/`; chưa có `main.tsx`/`App.tsx` |
| `packages/` | **Đang hoàn thiện** — đã khai trong workspace nhưng chưa có thư mục; lõi theo hợp đồng nằm ở `plugins/careerpilot/src` |

## Ví dụ nhanh

Prompt cho agent DSH (bản đầy đủ hơn ở mục Plugin):

```text
Dùng tailor_cv với cvPath "cv.md" và jdPath "jd.txt", language "both", targetRole "Backend Developer".
Sau đó tóm tắt cho tôi changes[] và missingSkills.
```

`curl` cho API (PowerShell dùng `curl.exe`, đừng dùng alias `curl`):

```bash
curl.exe -s http://localhost:4000/api/health
```

```bash
curl.exe -s -X POST http://localhost:4000/api/analyze ^
  -H "content-type: application/json" ^
  -d "{\"cvText\":\"Nguyen Van A - Backend Developer\n- Xay dung API .NET 6\n- SQL Server, Redis\",\"jdText\":\"Backend Developer: 3 nam .NET, SQL Server, Azure\",\"language\":\"both\"}"
```

Kỳ vọng: `{ jd, score: { before, after }, matchedSkills, missingSkills, gaps, warnings }`.
Hai lệnh này **chưa được chạy** vì `apps/api/src` chưa tồn tại; chúng bám theo [docs/API.md](docs/API.md).

## Giấy phép

Root [package.json](package.json) khai `MIT`. Repo hiện **chưa có tệp `LICENSE`** — xem cách thêm ở
[docs/GITHUB.md](docs/GITHUB.md) mục 7.
