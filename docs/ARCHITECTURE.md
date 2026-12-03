# Kiến trúc — CareerPilot

> **Tài liệu di sản của phạm vi cũ (Phần 5).** Kiến trúc đang có hiệu lực của repo là **Phần 1**:
> CV → `parse_cv` → Master CV JSON → `save_profile` → `data/profiles/`. Xem [CONTRACT.md](CONTRACT.md)
> và [JOB-HUNTER-TOOLS.md](JOB-HUNTER-TOOLS.md). Phần mô tả một-lõi-ba-bề-mặt dưới đây chỉ còn đúng với
> các module Phần 5 chưa gỡ.

Tài liệu ngắn. Hợp đồng chi tiết ở [CONTRACT.md](CONTRACT.md) và [API.md](API.md).

## Luồng dữ liệu

```
CV (text dán / .md / .txt)  +  JD (text / file / URL do agent tự đọc)
        │
        ├─ parseCv(cvText)      -> CvDoc      { contact, sections[], skills[], bulletCount }
        └─ parseJd(jdText)      -> JdProfile  { role, seniority, mustHave[], keywords[], ... }
        │
        ├─ scoreCvAgainstJd(cvDoc, jdProfile)
        │                       -> { coverage, matched[], missing[] }
        │
        ├─ tailorCv / writeApplicationLetter / prepareApplication
        │                       -> TailorResult / LetterResult / PrepareResult
        │                          { documents{en,vi}, changes[], gaps[], warnings[] }
        │
        └─ render Markdown -> DOCX -> PDF (nếu có converter)
                                -> careerpilot-out/*.md|.docx|.pdf
```

Toàn bộ phần trên `render` là **hàm thuần, không I/O, không phụ thuộc** — hợp đồng §5 của
[CONTRACT.md](CONTRACT.md). I/O nằm ngoài lõi: đọc tệp + ghi tệp do lớp tool (plugin) hoặc lớp
Express (BE) đảm nhiệm.

## Một lõi, ba bề mặt

Cùng một mã nguồn `@local/careerpilot/core` (export từ `plugins/careerpilot/src`) được dùng bởi:

| Bề mặt | Vị trí | Vai trò |
|---|---|---|
| Tool DSH | `plugins/careerpilot/` | Agent trong phiên DSH gọi `tailor_cv`, `write_application_letter`, `prepare_application` |
| REST API | `apps/api/` | Express TS, cổng 4000, expose `/api/analyze`, `/api/agent`, `/api/export` |
| UI | `apps/web/` | React + Vite, cổng 5173, gọi `/api/...` qua proxy của Vite sang cổng 4000 (`apps/web/vite.config.ts`) |

Không bề mặt nào chép lại logic tách JD/chấm điểm/sắp xếp. Sửa lõi là sửa cả ba.

Mã lõi hiện có, theo tên tệp trong `plugins/careerpilot/src/`:

| Tệp | Nội dung |
|---|---|
| `text.js` | Chuẩn hoá chữ, nhận diện bullet/heading, `slug`, đếm lần xuất hiện |
| `cv-parse.js` | `parseCv`, phân loại mục, làm phẳng bullet |
| `jd-parse.js` | `parseJd` |
| `skills.js` | Danh mục kỹ năng + alias, nhóm vai trò, bậc seniority, địa danh, yêu cầu ngôn ngữ |
| `score.js` | `scoreCvAgainstJd`, chấm theo vùng (structured/priority) |
| `tailor.js` | `tailorCv` + cổng chống tăng điểm ảo (`OFF_TARGET_COVERAGE = 0.4`) |
| `letter.js` | `writeApplicationLetter` |
| `labels.js` | Nhãn song ngữ, câu mở đầu/kết thư theo `tone` |
| `prepare.js` | `prepareApplication` — chạy cả hai việc trong một lần |
| `files.js` | Ghi tệp: `safeFileName`, `assertInside`, `writeApplicationFiles` (chỗ duy nhất chạm hệ tệp) |
| `docx.js` | Sinh DOCX từ Markdown, không cần thư viện ngoài |
| `html.js` | `markdownToHtml` — trang HTML in được, dùng cho đường PDF qua Chromium |
| `pdf.js` | `detectConverter`, `convertDocxToPdf`: Chromium headless → LibreOffice → Word (opt-in) |
| `tools.js` | Định nghĩa ba tool DSH: schema, đọc nguồn, ghi tệp, payload |
| `tools-render.js` | Biến payload thành khối `text` cho model đọc |
| `index.js` | Bề mặt export dùng chung cho cả ba bề mặt (`./core`) |

Trạng thái: lõi đã nối vào `index.js` của bundle (`apply()` đăng ký đúng ba tool) và có test
(`core.test.mjs` 17 test, `tools.test.mjs` 15 test, `html.test.mjs` 5 test — tất cả đạt).

## Vòng tool calling nằm ở đâu

- **Trong phiên DSH**: plugin chỉ *đăng ký* tool (`index.js` → `ctx.tools.register(definition)`).
  Vòng lặp model → tool → model do chính harness của agent chạy; plugin không tự gọi model.
- **Trong project FE/BE**: vòng đó nằm ở `POST /api/agent` của `apps/api` — BE gọi DeepSeek API,
  đăng ký đúng ba tool trên với schema lấy từ plugin, model tự chọn tool, tối đa 6 vòng
  ([API.md](API.md)). Không có API key → chạy mock: không gọi mạng, vẫn chạy lõi tất định và đánh
  dấu `toolCalls` là `mock`.

## Ranh giới ghi tệp

| Ai ghi | Ghi vào đâu |
|---|---|
| Plugin DSH | Chỉ `outputDir` (mặc định `./careerpilot-out`), không ghi ngoài |
| `apps/api` | `data/runtime/exports/<applicationId>/` rồi trả link tải |

Cả hai thư mục đều nằm trong `.gitignore`: dữ liệu CV cá nhân không vào git.

## Bề mặt dùng chung với plugin khác

`match_jobs` (`@local/job-cv-match`) tìm tin tuyển dụng; CareerPilot nhận JD của tin người dùng chọn.
Hai bundle ở cùng một profile DSH, không bundle nào gọi mã của bundle kia.
