# Evidence

Bằng chứng chạy thật cho plugin `@local/careerpilot`. Ngày: 2026-12-03. Máy: Windows, Node 24 (bundled toolchain).

## 1. Kiểm thử tự động — 37/37 đạt

| Bộ | Tệp | Kết quả | Nội dung |
|---|---|---|---|
| Lõi | `tests/core.test.mjs` | **17 pass / 0 fail** | tách CV/JD, chấm điểm, bất biến trung thực, song ngữ, JD lạc hướng, đường dẫn an toàn, ghi `.md`/`.docx` thật, huỷ giữa chừng, OOXML hợp lệ |
| Tool | `tests/tools.test.mjs` | **15 pass / 0 fail** | đăng ký 3 tool, contract, đọc nguồn từ text và từ tệp, ghi tệp, render khối text, từ chối tham số sai/thiếu/thừa, abort trước khi đọc tệp, payload đủ khoá schema |
| HTML/PDF | `tests/html.test.mjs` | **5 pass / 0 fail** | escape `<script>`/`<img onerror>`, thẻ heading/bullet/đậm, `@page A4`, DOCX và HTML không mất dòng |

Chạy lại:

```powershell
node plugins/careerpilot/tests/core.test.mjs
node plugins/careerpilot/tests/tools.test.mjs
node plugins/careerpilot/tests/html.test.mjs
```

## 2. Ca đại diện — CV backend .NET + JD backend .NET

`prepareApplication({ cvText, jdText, options: { language: 'both' } })`

- điểm: **60 → 70**
- khớp: `.NET, REST API, C#, CI/CD, Docker, English, SQL, SQL Server`
- thiếu (chỉ nằm ở `missingSkills`/`gaps`, không chèn vào CV): `Microservices, Japanese, AWS, Azure, Kubernetes, Message Queue, Redis`
- `changes[]`: `promote-skill@skills` ×3, `reorder@experience: Thực tập sinh Backend`, `reorder@projects`
- thứ tự dự án sau điều chỉnh: `Hệ thống quản lý kho — Dự án cá nhân (2023)` đứng trước `Website bán sách — Đồ án tốt nghiệp (2021)`
- 17 bullet mỗi ngôn ngữ; EN và VI khác nhau, đều có nội dung
- cảnh báo trung thực: thư bản EN chèn nguyên văn dòng thành tích tiếng Việt, có `warnings[]` nhắc dịch nếu cần

## 3. Ca chống tăng điểm ảo — JD marketing lạc ngành

JD `Chuyên viên Marketing Online` (SEO/Google Ads/Facebook Ads) với CV backend:

- `coverage = 0.25` (< ngưỡng `OFF_TARGET_COVERAGE = 0.4`)
- CV **giữ nguyên**: `changes: []`, không cắt bullet, không đổi thứ tự, không nâng kỹ năng, không sinh câu tóm tắt mới
- điểm **16 → 16** (test khẳng định `after <= before`), kèm cảnh báo nêu rõ chỉ khớp 25% yêu cầu

## 4. Tệp thật đã ghi

`writeApplicationFiles({ formats: ['md','docx','pdf'] })` trên CV fixture, chạy ngoài sandbox:

| Tệp | Byte |
|---|---|
| `cv-vi.md` | 1682 |
| `cv-vi.docx` | 8569 |
| `cv-vi.pdf` | 78873 (`%PDF-`) |
| `cv-en.md` | 1678 |
| `cv-en.docx` | 8565 |
| `cv-en.pdf` | 77979 (`%PDF-`) |

PDF sinh bằng **Chromium headless (Edge)** — Markdown → HTML → `--print-to-pdf`, ~2,9 s cho 2 tệp, không cảnh báo.
Trong sandbox của agent, Edge bị chặn `mojo`/`crashpad` nên bước PDF trả `warnings[]` thay vì tệp hỏng — đúng thiết kế "không im lặng bỏ PDF".

## 5. Bề mặt thứ hai — REST API dùng chung lõi

`apps/api` (29 test đạt) chạy trên đúng lõi này: log `core_resolution ready=true source=@local/careerpilot/core`;
`POST /api/analyze` trả `score 74 -> 75`, `POST /api/agent` (mock) trả `toolCalls=[prepare_application]`,
`POST /api/export` ghi `cv-en.md 1362B`, `cv-en.docx 6332B`; 10 kiểu path traversal bị chặn `400`.

## 6. Chưa kiểm chứng (nói thẳng)

- **Chưa cài bundle vào profile DSH đang chạy.** `apply()` đã được chứng minh đăng ký đúng 3 tool bằng ctx giả; để thấy tool trong phiên thật cần cài bundle và mở phiên mới (xem README).
- **PDF trong sandbox của agent** không chạy được (giới hạn tiến trình con); trên máy người dùng thì chạy (mục 4).
- **Microsoft Word COM** không dùng được trên máy này: Word mở hộp thoại "Word could not create the work file…" và để lại tiến trình nền, nên đường Word bị tắt mặc định (`CAREERPILOT_WORD=1` mới bật).
- **Chưa gọi DeepSeek API thật** ở BE (không có key); phủ bằng `fetch` giả.
- **`pnpm install` / `vite build`** bị sandbox chặn spawn; `node_modules` hiện do `npm --ignore-scripts` cài.
