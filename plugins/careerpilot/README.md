# careerpilot — bundle DSH `@local/careerpilot` (Phần 1)

Plugin cho **Phần 1** của quy trình Job Hunter: biến **CV của ứng viên** (.pdf, .docx, .md, .txt) thành
**Master CV JSON** và lưu lại để các phần sau dùng. Không tìm việc, không chấm điểm, không viết thư,
không nộp hồ sơ — những việc đó là Phần 2-7 của Job Hunter, không có trong repo này.

Hợp đồng đầy đủ: [../../docs/CONTRACT.md](../../docs/CONTRACT.md).

## Ba tool

| Tool | Việc | Tham số |
|---|---|---|
| `parse_cv` | Đọc CV → **Master CV JSON** (đúng 8 khoá) | `cvPath` **hoặc** `cvText` |
| `save_profile` | Lưu Master CV vào `data/profiles/<id>.json` + `index.json` | `masterCv` (bắt buộc), `id`, `label`, `sourceFile`, `overwrite` |
| `get_profile` | Đọc lại Master CV đã lưu (mặc định: mới nhất) | `id` |

Khoá lạ bị từ chối. Tệp CV phải là tệp thường tồn tại, ≤ 8 MB; `cvText` ≤ 200.000 ký tự.

## Master CV JSON — nguồn dữ liệu duy nhất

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

Đúng tám khoá này, không thêm không bớt. `sourceLine` là số dòng trong CV gốc để truy nguyên từng câu.

## Bất biến trung thực

Plugin **không sinh chữ mới**: mọi dòng trong Master CV đều là chữ có trong CV gốc, chỉ được gán vào
đúng mục. Phần không đọc được hoặc mục chưa có trong schema (ví dụ "SỞ THÍCH", "NGƯỜI GIỚI THIỆU")
được nêu trong `warnings[]` chứ không bị nuốt im lặng, và không bị đoán bừa.

## Đọc được gì từ PDF

PDF không có lớp chữ (bản scan ảnh) thì báo lỗi rõ ràng — plugin **chưa có OCR**. Với PDF có chữ,
plugin tự giải nén luồng nội dung, đọc bảng mã `/ToUnicode` của **từng font** (nên tiếng Việt có dấu
vẫn đúng), rồi dựng lại dòng và khoảng trắng từ toạ độ glyph.

## Ghi tệp

Chỉ ghi trong `data/profiles/` của workspace hiện tại (đã có trong `.gitignore`). Mọi đường dẫn đi
qua `assertInside`, mọi `id` đi qua bộ lọc ký tự — `id: "../../etc/passwd"` không thể thoát ra ngoài.
Không gọi mạng. Không chạy tiến trình con. Chi tiết: [docs/permissions.md](docs/permissions.md).

## Cài vào DSH

1. Clone repo, rồi trong DSH: **Plugins → Add plugin**, trỏ tới thư mục `plugins/careerpilot`.
2. Bật plugin trong profile và mở **phiên mới** thì ba tool mới xuất hiện.
3. Kiểm tra nhanh: `node --check plugins/careerpilot/index.js`.

## Trạng thái

- `apply(ctx)` đăng ký đúng ba tool của Phần 1 ([index.js](index.js)).
- Test: `tests/cv-part1.test.mjs` — **18/18 đạt**, không có bộ test nào khác. Bằng chứng chạy thật:
  [docs/evidence.md](docs/evidence.md).
- Mã nguồn chỉ còn chín tệp phục vụ Phần 1 (xem bảng dưới); mọi module của phạm vi cũ (tailor/letter/
  score/JD/HTML/PDF-writer) và `apps/` đã được xoá.

## Mã nguồn

| Tệp | Vai trò |
|---|---|
| [index.js](index.js) | Entry bundle: `name`, `inject: ['tools']`, `apply(ctx)` |
| [src/tools-cv.js](src/tools-cv.js) | Định nghĩa ba tool, schema Master CV, chọn định dạng và giới hạn dung lượng |
| [src/master-cv.js](src/master-cv.js) | Văn bản CV → Master CV JSON + `warnings` cho mục không ánh xạ |
| [src/cv-parse.js](src/cv-parse.js) | Nhận diện mục, tách bullet, tách mốc thời gian |
| [src/pdf-structure.js](src/pdf-structure.js) | Cấu trúc PDF: giải nén, mục lục object, `/ToUnicode`, `/W` |
| [src/pdf-text.js](src/pdf-text.js) | Ghép chữ, dựng lại dòng và khoảng trắng |
| [src/docx-text.js](src/docx-text.js) | ZIP + `word/document.xml` → văn bản |
| [src/profile-store.js](src/profile-store.js) | `data/profiles/<id>.json` + `index.json`, chặn thoát thư mục |
| [src/text.js](src/text.js), [src/files.js](src/files.js) | Tiện ích chuỗi và hệ tệp |
