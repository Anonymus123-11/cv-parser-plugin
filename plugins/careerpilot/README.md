# careerpilot — bundle DSH `@local/careerpilot`

Bundle Host cho DSH: biến **CV + JD** thành (a) CV đã sắp xếp lại theo JD và (b) application letter,
mỗi thứ bằng tiếng Anh và tiếng Việt, kèm tệp Markdown + DOCX (+ PDF nếu máy có bộ chuyển đổi).
Không bịa thêm kinh nghiệm. Hợp đồng đầy đủ ở [../../docs/CONTRACT.md](../../docs/CONTRACT.md).

## Ba tool

| Tool | Việc | Tham số bắt buộc | Tham số tuỳ chọn |
|---|---|---|---|
| `tailor_cv` | Trả CV đã điều chỉnh theo JD | `cvText` **hoặc** `cvPath`; `jdText` **hoặc** `jdPath` | `targetRole`, `language` (`en`/`vi`/`both`, default `both`), `outputDir`, `format` (`markdown`/`docx`/`pdf`/`all`, default `all`), `maxBulletsPerRole` (2–8, default 5) |
| `write_application_letter` | Trả application letter theo JD | như trên | `language`, `tone` (`concise`/`warm`/`formal`, default `concise`), `recipientName`, `companyName`, `senderName`, `outputDir`, `format` |
| `prepare_application` | Chạy một lần cả hai việc trên | như trên | hợp của hai tool trên |

Khoá lạ bị từ chối. CV phải là tệp thường tồn tại, UTF-8, ≤ 200.000 ký tự; JD text ≤ 40.000 ký tự.
Mỗi tool trả JSON theo `output.schema`, kèm bản render tiếng Việt cho model đọc: hồ sơ JD đã tách,
điểm khớp trước/sau, kỹ năng khớp/thiếu, `changes[]` giải thích lý do đổi thứ tự, `gaps[]`,
`warnings[]` và đường dẫn tệp đã ghi.

## Tệp ghi ra

Chỉ ghi trong `outputDir`, mặc định `./careerpilot-out` (đã có trong `.gitignore`).
Tên tệp cố định theo `slug` của vị trí + hậu tố ngôn ngữ, ví dụ `cv-backend-developer-en.md`,
`letter-backend-developer-vi.docx`. Không có bộ chuyển PDF → vẫn ghi Markdown + DOCX và
`warnings[]` nêu rõ lý do.

## Biến môi trường (tuỳ chọn)

| Biến | Tác dụng |
|---|---|
| `CAREERPILOT_CHROMIUM` | Ép đường dẫn Chromium/Edge để in PDF |
| `CAREERPILOT_SOFFICE` | Ép đường dẫn LibreOffice (`soffice`) |
| `CAREERPILOT_WORD=1` | Bật chuyển PDF qua Word COM (mặc định **tắt**: Word bật GUI và mở hộp thoại lỗi) |
| `CAREERPILOT_PDF_TIMEOUT_MS` | Ngân sách thời gian cho một lần chuyển PDF (mặc định 60000, trần 300000) |
| `CAREERPILOT_NO_PDF=1` | Bỏ hẳn bước PDF (dùng cho test/CI) |

## Bất biến trung thực

Mọi dòng trong CV điều chỉnh truy nguyên được về một dòng của CV gốc; bộ máy chỉ chọn, bỏ,
sắp xếp lại, đổi nhãn mục và ghép lại câu mở đầu từ chính sự kiện có trong CV. Kỹ năng JD yêu cầu
mà CV thiếu vào `missingSkills[]` và mục "Gap" riêng, **không** được nhét vào phần kỹ năng.
Không gọi mạng, không gửi email, không nộp hồ sơ. Xem [docs/permissions.md](docs/permissions.md).

## Cài vào DSH

1. Trong DSH: **Plugins → Add plugin**, trỏ tới thư mục `plugins/careerpilot` của repo đã clone.
2. Hoặc clone repo rồi thêm đúng thư mục đó; bundle được khai báo trong `package.json`
   (`dsh.bundle.patch` → [cordis.patch.yml](cordis.patch.yml)) và đăng ký ở [index.js](index.js).
3. Kiểm tra: `node --check plugins/careerpilot/index.js` phải không lỗi.

Cài lại phải bật plugin trong profile thì tool mới xuất hiện. Không cần service `web`.

## Ghép với `job-cv-match`

Bundle này **không** tìm việc và **không** vendor mã tìm kiếm của plugin khác. Hai plugin nằm cùng
một profile DSH: `match_jobs` của `@local/job-cv-match` tìm tin tuyển dụng, người dùng chọn một tin,
rồi `tailor_cv` + `write_application_letter` xử lý JD của tin đó. Xem luồng ở
[../../docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md).

## Trạng thái hiện tại

Đã nối xong và có test:

- `apply(ctx)` trong [index.js](index.js) đăng ký đúng ba tool — `careerpilot_inspect` (tool mẫu của
  khung) đã được xoá.
- Lõi `src/`: `index.js`, `cv-parse.js`, `jd-parse.js`, `score.js`, `skills.js`, `tailor.js`,
  `letter.js`, `prepare.js`, `labels.js`, `text.js`, `files.js`, `docx.js`, `html.js`, `pdf.js`,
  `tools.js`, `tools-render.js`.
- Test: `core.test.mjs` 17, `tools.test.mjs` 15, `html.test.mjs` 5 — **37/37 đạt**. Bằng chứng chạy
  thật (điểm 60 → 70, tệp `.md/.docx/.pdf` thật) ở [docs/evidence.md](docs/evidence.md).
- [acceptance.json](acceptance.json): `scopeConfirmed: true`, cả hai tiêu chí `passed`.
- [creator.manifest.json](creator.manifest.json): sha256 của cả 29 tệp trong bundle, sinh lại sau mỗi
  lần sửa.

Chưa kiểm chứng: bundle **chưa được cài vào profile DSH đang chạy** (cần thao tác Plugins → Add plugin
rồi mở phiên mới); PDF chỉ chạy được khi tiến trình được phép spawn tiến trình con (Chromium).

