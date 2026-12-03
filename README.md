# CareerPilot — plugin DSH cho Phần 1 (đọc CV)

Repo này chứa **plugin DeepSeek Harness** làm **Phần 1** của quy trình Job Hunter: đưa CV vào, nhận
**Master CV JSON** (dữ liệu sạch, thống nhất) và lưu lại để các phần sau đọc.

```text
CV (.pdf / .docx / .md / .txt)  →  parse_cv  →  Master CV JSON  →  save_profile  →  data/profiles/<id>.json
```

Repo **chỉ có Phần 1**. Không tìm việc, không chấm điểm, không viết thư, không nộp hồ sơ, không có
server, không có UI, không phụ thuộc gói ngoài nào.

Hợp đồng nguồn: [docs/CONTRACT.md](docs/CONTRACT.md).

## Ba tool

| Tool | Việc | Tham số |
|---|---|---|
| `parse_cv` | Đọc CV → Master CV JSON đúng 8 khoá | `cvPath` **hoặc** `cvText` |
| `save_profile` | Lưu Master CV xuống `data/profiles/` | `masterCv` (bắt buộc), `id`, `label`, `sourceFile`, `overwrite` |
| `get_profile` | Đọc lại Master CV đã lưu | `id` (bỏ trống = mới nhất) |

Câu người dùng thật sự gõ trong phiên DSH:

```text
CV của tôi ở ./Quoc-TopCV.vn.pdf, đọc giúp tôi rồi lưu lại thành profile.
```

Agent sẽ gọi `parse_cv` với `cvPath` đó, đọc `masterCv` + `warnings[]`, rồi gọi `save_profile`.
Tệp PDF/DOCX được đọc **ngay trong máy**, không upload đi đâu.

## Master CV JSON

```json
{
  "name": "…",
  "contact": { "email": "…", "phone": "…", "location": "…", "links": ["…"] },
  "summary": "…",
  "skills": ["…"],
  "experience": [{ "name": "Công ty", "title": "Vị trí", "period": "2022 - 2025",
                   "bullets": [{ "text": "…", "sourceLine": 27 }] }],
  "education": [{ "school": "…", "degree": "…", "period": "2017 - 2021", "details": ["…"] }],
  "projects": [{ "name": "…", "period": "…", "bullets": [{ "text": "…", "sourceLine": 69 }] }]
}
```

Đúng tám khoá, không thêm không bớt. `sourceLine` là số dòng trong CV gốc, để mọi câu đều truy
nguyên được về đúng chỗ nó nằm.

## Bất biến trung thực

1. **Không sinh chữ mới.** Mọi dòng trong Master CV là chữ có trong CV gốc; plugin chỉ gán vào mục.
2. **Không nuốt im lặng.** Mục chưa có trong schema (SỞ THÍCH, NGƯỜI GIỚI THIỆU, …) hoặc đoạn không
   đọc được đều nêu trong `warnings[]`.
3. **Không đoán.** PDF là ảnh scan (không có lớp chữ) thì báo lỗi rõ ràng — bản này **chưa có OCR**.

## Đọc CV kiểu gì

- **PDF**: tự giải nén luồng nội dung, đọc `/ToUnicode` của **từng font** (nên tiếng Việt có dấu vẫn
  đúng), dựng lại dòng và khoảng trắng từ toạ độ glyph. Chỉ dùng `node:zlib`, **không thư viện ngoài**.
- **DOCX**: đọc mục lục ZIP + `word/document.xml`, nhận `w:pStyle` (tiêu đề) và `w:numPr` (bullet).
- **MD/TXT**: đọc UTF-8; tiêu đề mục nhận cả bản có dấu và không dấu (`KINH NGHIEM LAM VIEC`).

## Cài vào DSH

1. Clone repo này.
2. DSH → **Plugins → Add plugin** → trỏ tới thư mục `plugins/careerpilot` (không phải thư mục gốc).
3. Bật plugin trong profile, rồi **mở phiên mới** — ba tool mới xuất hiện.
4. Kiểm tra nhanh: `node --check plugins/careerpilot/index.js`.

Bundle khai trong [plugins/careerpilot/package.json](plugins/careerpilot/package.json)
(`dsh.bundle.patch` → [cordis.patch.yml](plugins/careerpilot/cordis.patch.yml)), entry
[plugins/careerpilot/index.js](plugins/careerpilot/index.js) export `name`, `inject: ['tools']`,
`apply(ctx)`. Không cần mạng, không cần API key, không cần service nào khác.

## Test

```bash
node plugins/careerpilot/tests/cv-part1.test.mjs
```

[cv-part1.test.mjs](plugins/careerpilot/tests/cv-part1.test.mjs) — **18/18 đạt**: fixture PDF và DOCX
sinh tại chỗ (không kèm CV thật của ai), schema 8 khoá, `parse_cv` trên PDF/DOCX/MD/`cvText`, bất biến
giữ nguyên văn, roundtrip `save_profile`/`get_profile`, chống path traversal, các ca từ chối.

Bằng chứng chạy thật trên một CV PDF 3 trang (TopCV): [plugins/careerpilot/docs/evidence.md](plugins/careerpilot/docs/evidence.md).

## Cấu trúc repo

| Đường dẫn | Nội dung |
|---|---|
| [README.md](README.md) | Tài liệu này |
| [docs/CONTRACT.md](docs/CONTRACT.md) | Hợp đồng Phần 1: tool, schema, nơi lưu, xử lý lỗi |
| [package.json](package.json) | Script `test`, `test:plugin`, `check:plugin` — không có dependency |
| [.gitignore](.gitignore) | Chặn `data/profiles/` (CV cá nhân), `data/tmp/`, `.env` |
| [plugins/careerpilot/](plugins/careerpilot/) | Bundle DSH — xem [README riêng](plugins/careerpilot/README.md) |
| [plugins/careerpilot/src/](plugins/careerpilot/src/) | `tools-cv.js`, `master-cv.js`, `cv-parse.js`, `pdf-structure.js`, `pdf-text.js`, `docx-text.js`, `profile-store.js`, `text.js`, `files.js` |
| [plugins/careerpilot/tests/](plugins/careerpilot/tests/) | `cv-part1.test.mjs` |
| [plugins/careerpilot/acceptance.json](plugins/careerpilot/acceptance.json) | Tiêu chí chấp nhận |

Chín tệp trong `src/` là **toàn bộ** mã của plugin:

| Tệp | Vai trò |
|---|---|
| `tools-cv.js` | Ba tool + schema Master CV + bộ đọc nguồn (chọn định dạng, giới hạn 8 MiB) |
| `master-cv.js` | Văn bản CV → Master CV JSON, gom `warnings` cho mục không ánh xạ |
| `cv-parse.js` | Nhận diện mục (MỤC TIÊU, KINH NGHIỆM, …), tách bullet, tách mốc thời gian |
| `pdf-structure.js` | Đọc cấu trúc PDF: giải nén luồng, mục lục object, `/ToUnicode`, `/W` |
| `pdf-text.js` | Ghép chữ từ toán tử vẽ chữ, dựng lại dòng và khoảng trắng |
| `docx-text.js` | Đọc ZIP + `word/document.xml` → văn bản có tiêu đề và bullet |
| `profile-store.js` | `data/profiles/<id>.json` + `index.json`, chặn đường dẫn thoát thư mục |
| `text.js` | Tiện ích chuỗi thuần (bỏ HTML, tách dòng, slug, tidy) |
| `files.js` | `safeFileName`, `assertInside` |

## Chưa làm

- OCR cho CV dạng ảnh scan.
- Các phần 2–7 của Job Hunter (khớp việc, chấm điểm, điều chỉnh CV, viết thư, nộp hồ sơ).

## Giấy phép

Root [package.json](package.json) khai `MIT`; repo chưa có tệp `LICENSE`.
