# CareerPilot — plugin DSH đọc CV (Phần 1 Job Hunter)

Repo này **chính là** bundle DeepSeek Harness: `package.json` ở gốc khai `dsh.bundle.patch`, nên
**Plugins → Add plugin** cài được trực tiếp từ URL GitHub của repo.

```text
CV (.pdf / .docx / .md / .txt)  →  parse_cv  →  Master CV JSON  →  save_profile  →  data/profiles/<id>.json
```

Plugin làm **Phần 1** của quy trình job hunting: biến CV thành dữ liệu sạch, thống nhất và lưu lại để
các bước sau đọc. Không tìm việc, không chấm điểm, không viết thư, không nộp hồ sơ; không server, không
UI, không phụ thuộc gói ngoài nào.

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

1. **Plugins → Add plugin** → dán URL repo GitHub này, hoặc trỏ tới thư mục đã clone.
2. Bật bundle `@local/careerpilot` trong profile, rồi **mở phiên mới** — ba tool mới xuất hiện.
3. Kiểm tra nhanh: `node --check index.js`.

Bundle khai trong [package.json](package.json) (`dsh.bundle.patch` → [cordis.patch.yml](cordis.patch.yml)),
entry [index.js](index.js) export `name`, `inject: ['tools']`, `apply(ctx)`. Tiêu đề/mô tả hiển thị lấy từ
[locale/vi.json](locale/vi.json) và [locale/en.json](locale/en.json); icon ở [icon.svg](icon.svg).
Không cần mạng lúc chạy, không cần API key, không cần service nào khác.

Chỉ ghi trong `data/profiles/` của workspace hiện tại (đã có trong `.gitignore`). Mọi đường dẫn đi qua
`assertInside`, mọi `id` đi qua bộ lọc ký tự — `id: "../../etc/passwd"` không thể thoát ra ngoài.
Chi tiết quyền: [docs/permissions.md](docs/permissions.md).

## Test

```bash
node tests/cv-part1.test.mjs
```

[tests/cv-part1.test.mjs](tests/cv-part1.test.mjs) — **18/18 đạt**: fixture PDF và DOCX sinh tại chỗ
(không kèm CV thật của ai), schema 8 khoá, `parse_cv` trên PDF/DOCX/MD/`cvText`, bất biến giữ nguyên
văn, roundtrip `save_profile`/`get_profile`, chống path traversal, các ca từ chối.

Bằng chứng chạy thật trên một CV PDF 3 trang (TopCV): [docs/evidence.md](docs/evidence.md).

## Cấu trúc repo

| Đường dẫn | Nội dung |
|---|---|
| [package.json](package.json) | Manifest bundle: `dsh.bundle.patch`, exports, `files` |
| [cordis.patch.yml](cordis.patch.yml) | Chèn dòng plugin `careerpilot` |
| [index.js](index.js) | Entry: `name`, `inject: ['tools']`, `apply(ctx)` |
| [src/](src/) | Chín tệp mã (bảng dưới) |
| [tests/](tests/) | `cv-part1.test.mjs` |
| [locale/](locale/) | Tiêu đề + mô tả hiển thị trong Plugin Manager (en, vi) |
| [icon.svg](icon.svg) | Icon 36×36 |
| [docs/CONTRACT.md](docs/CONTRACT.md) | Hợp đồng Phần 1: tool, schema, nơi lưu, xử lý lỗi |
| [docs/evidence.md](docs/evidence.md) | Bằng chứng chạy thật |
| [docs/permissions.md](docs/permissions.md) | Đọc/ghi gì, không làm gì |
| [.gitignore](.gitignore) | Chặn `data/profiles/` (CV cá nhân), `data/tmp/`, `.env` |

| Tệp trong `src/` | Vai trò |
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

- OCR cho CV dạng ảnh scan; đọc `.doc` cũ; PDF có mật khẩu.
- Các phần 2–7 của Job Hunter (khớp việc, chấm điểm, điều chỉnh CV, viết thư, nộp hồ sơ).

## Giấy phép

[package.json](package.json) khai `MIT`; repo chưa có tệp `LICENSE`.
