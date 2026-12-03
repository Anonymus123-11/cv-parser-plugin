# Contract — `@local/careerpilot` (Phần 1)

Hợp đồng này mô tả **đúng những gì plugin làm ở Phần 1**: đọc CV → Master CV JSON → lưu lại.
Phần 2–7 của Job Hunter (khớp việc, chấm điểm, điều chỉnh CV, viết thư, …) **ngoài phạm vi** bản này,
xem [JOB-HUNTER-TOOLS.md](JOB-HUNTER-TOOLS.md).

## 1. Vấn đề và người gọi

Agent trong phiên DSH nhận một tệp CV từ người dùng (thường là PDF do TopCV/VietCV xuất) và cần dữ
liệu CV **đã cấu trúc** để các bước sau dùng lại mà không phải đọc PDF lần nữa.

Người gọi là **model** trong phiên DSH, thông qua tool calling. Không có UI riêng, không có server.

## 2. Danh tính công khai

| Mục | Giá trị |
|---|---|
| Bundle | `@local/careerpilot` ([package.json](../plugins/careerpilot/package.json)) |
| Entry | `index.js` — export `name`, `inject: ['tools']`, `apply(ctx)` |
| Tool đăng ký | `parse_cv`, `save_profile`, `get_profile` — đúng ba, không hơn |
| Phụ thuộc runtime | **không** (chỉ Node builtin: `node:zlib`, `node:fs`, `node:path`) |
| Mạng / LLM | không |
| Tiến trình con | không |

## 3. Master CV JSON — nguồn dữ liệu duy nhất

Đúng tám khoá, `additionalProperties: false` ở cả gốc và trong `contact`:

```jsonc
{
  "name": "string",
  "contact": { "email": "string", "phone": "string", "location": "string", "links": ["string"] },
  "summary": "string",
  "skills": ["string"],
  "experience": [{ "name": "string", "title": "string", "period": "string",
                   "bullets": [{ "text": "string", "sourceLine": 27 }] }],
  "education": [{ "school": "string", "degree": "string", "period": "string", "details": ["string"] }],
  "projects": [{ "name": "string", "period": "string",
                 "bullets": [{ "text": "string", "sourceLine": 69 }] }]
}
```

Quy ước:

- `period` giữ **nguyên dạng chữ trong CV** (`2022 - 2025`, `2024 - Nay`, `T8-2026 - T12-2026`).
- `sourceLine` là số dòng 1-based trong văn bản CV đã trích — dùng để truy nguyên.
- Mục không tìm thấy thì là chuỗi rỗng / mảng rỗng, **không** bịa giá trị.
- Mục CV không có chỗ trong schema (SỞ THÍCH, NGƯỜI GIỚI THIỆU, HOẠT ĐỘNG, …) → `warnings[]`, không nhét bừa.

## 4. `parse_cv`

Tham số (`additionalProperties: false`), đúng **một** trong hai:

| Tham số | Kiểu | Ràng buộc |
|---|---|---|
| `cvPath` | string | tệp thường tồn tại, ≤ 8 MiB, đuôi `.pdf`/`.docx`/`.md`/`.markdown`/`.txt` |
| `cvText` | string | ≤ 200 000 ký tự |

Trả về:

| Khoá | Kiểu | Nghĩa |
|---|---|---|
| `ok` | boolean | luôn `true` khi thành công (lỗi thì ném `Error`) |
| `tool` | string | `"parse_cv"` |
| `source` | string | đường dẫn tệp, hoặc `(cvText)` |
| `format` | string | `pdf` / `docx` / `md` / `text` |
| `pages` | integer | số trang PDF; 0 với nguồn khác |
| `masterCv` | object | Master CV như §3 |
| `warnings` | string[] | mục chưa ánh xạ, PDF thiếu bảng mã, đuôi tệp lạ, … |
| `stats` | object | `{ lines, bullets, sections, glyphStrings?, unmapped? }` |

Lỗi (ném `Error`, message tiếng Việt, một dòng):

| Tình huống | Message |
|---|---|
| truyền cả `cvPath` và `cvText`, hoặc không truyền cái nào | `Cần đúng một trong cvText / cvPath (không phải cả hai, không phải không có gì).` |
| khoá lạ | `Tham số không hợp lệ: x. Cho phép: cvPath, cvText.` |
| tệp không tồn tại | `Không tìm thấy tệp CV: …` |
| đường dẫn là thư mục | `CV phải là một tệp thường: …` |
| tệp > 8 MiB | `Tệp CV quá lớn (… byte, tối đa 8388608).` |
| PDF scan (không có lớp chữ) | `Không trích được chữ nào từ CV (pdf). …` |
| đuôi tệp lạ và nội dung không phải UTF-8 đọc được | `Không nhận dạng được định dạng CV: …. Hỗ trợ .pdf, .docx, .md, .txt.` |

## 5. `save_profile`

| Tham số | Bắt buộc | Kiểu | Nghĩa |
|---|---|---|---|
| `masterCv` | **có** | object | phải đủ 8 khoá §3; thiếu khoá → lỗi |
| `id` | không | string | mặc định sinh từ `name` (`nguyen-van-test`) |
| `label` | không | string | nhãn người dùng tự đặt |
| `sourceFile` | không | string | đường dẫn CV gốc, để tra lại |
| `overwrite` | không | boolean | ghi đè profile cùng `id` (mặc định `false` → thêm `-2`, `-3`) |

Trả về `{ ok, tool, id, file, savedAt, replaced, summary, warnings }`. `summary` là một câu tiếng Việt
cho model đọc lại. `file` là đường dẫn tuyệt đối tới tệp profile vừa ghi.

## 6. `get_profile`

| Tham số | Bắt buộc | Nghĩa |
|---|---|---|
| `id` | không | bỏ trống → profile **mới nhất** |

Trả về `{ ok, tool, found, id, savedAt, label, sourceFile, masterCv, available, summary, warnings }`.
`found: false` không phải lỗi: `available[]` liệt kê profile đang có và `warnings[]` nói rõ cần làm gì.

## 7. Nơi lưu

```text
<workspace>/data/profiles/
├── index.json          # [{ id, label, name, headline, savedAt, sourceFile, file }]
├── nguyen-van-test.json
└── nguyen-van-test-2.json
```

Mỗi tệp profile là:

```json
{ "schemaVersion": 1, "id": "…", "savedAt": "…", "label": "…", "sourceFile": "…", "masterCv": { … } }
```

- `index.json` chỉ là **cache tra cứu**; hỏng hoặc thiếu thì `get_profile` dựng lại từ các tệp profile.
- Toàn bộ đường dẫn đi qua `assertInside`; `id` đi qua `profileId` (bỏ dấu, chỉ giữ `[a-z0-9-._]`,
  tối đa 80 ký tự) nên không thể thoát khỏi `data/profiles/`.
- `data/profiles/` nằm trong `.gitignore`: CV là dữ liệu cá nhân, không vào git.

## 8. Bất biến trung thực (hard invariant)

1. **Không sinh chữ.** Mọi `text` trong `bullets`, mọi phần tử `skills`/`details` phải là chuỗi con của
   văn bản CV đã trích. Test `cv-part1.test.mjs` kiểm điều này trên fixture PDF.
2. **Không nuốt dữ liệu.** Đoạn CV không ánh xạ được vào schema phải xuất hiện trong `warnings[]` kèm
   số khối.
3. **Không đoán khi thiếu.** Không OCR, không suy ra ngày tháng, không tự thêm kỹ năng.

## 9. Ngoài phạm vi bản này

OCR ảnh scan · đọc `.doc` cũ · đọc `.pdf` có mật khẩu · UI · REST API · mọi bước của Phần 2–7
(khớp job, chấm điểm ATS, điều chỉnh CV, viết application letter, nộp hồ sơ).

## 10. Tiêu chí chấp nhận

1. Cài bundle vào profile DSH, mở **phiên mới**, thả một tệp CV PDF (TopCV xuất) → agent gọi `parse_cv`
   và nhận Master CV đúng 8 khoá, điền được `name`, `contact`, `summary`, `skills`, `experience`.
2. `save_profile` ghi được `data/profiles/<id>.json`; `get_profile` đọc lại đúng dữ liệu đó.
3. `node plugins/careerpilot/tests/cv-part1.test.mjs` → 18/18 đạt.
4. PDF scan ảnh bị từ chối kèm lý do rõ ràng (không trả Master CV rỗng).
