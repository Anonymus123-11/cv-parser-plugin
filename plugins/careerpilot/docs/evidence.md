# Evidence — Phần 1

Bằng chứng chạy thật cho plugin `@local/careerpilot` (Phần 1: `parse_cv`, `save_profile`,
`get_profile`). Ngày: 2026-12-03. Máy: Windows, Node 24 (toolchain đi kèm), không dùng thư viện ngoài.

## 1. Kiểm thử tự động — 55/55 đạt

| Bộ | Tệp | Kết quả | Nội dung |
|---|---|---|---|
| Phần 1 | `tests/cv-part1.test.mjs` | **18 pass / 0 fail** | đăng ký đúng 3 tool, schema Master CV 8 khoá, đọc PDF/DOCX/MD, `cvText`, ca từ chối (cả hai nguồn / không nguồn / khoá lạ / tệp thiếu / tệp rỗng / PDF không có lớp chữ), roundtrip `save_profile`→`get_profile`, trùng id → hậu tố, `overwrite`, chống path traversal, `index.json` hỏng thì dựng lại |
| Lõi Phần 5 (còn trên đĩa) | `tests/core.test.mjs` | **17 pass / 0 fail** | tách CV/JD, chấm điểm, bất biến trung thực, song ngữ, ghi `.md`/`.docx` thật |
| Tool Phần 5 (chưa đăng ký) | `tests/tools.test.mjs` | **15 pass / 0 fail** | contract, đọc nguồn, ghi tệp, từ chối tham số sai, abort trước khi đọc tệp |
| HTML (Phần 5) | `tests/html.test.mjs` | **5 pass / 0 fail** | escape `<script>`, thẻ heading/bullet, `@page A4` |

Chạy lại:

```powershell
node plugins/careerpilot/tests/cv-part1.test.mjs
node plugins/careerpilot/tests/core.test.mjs
node plugins/careerpilot/tests/tools.test.mjs
node plugins/careerpilot/tests/html.test.mjs
```

Fixture trong `cv-part1.test.mjs` được **sinh tại chỗ**: PDF dựng tay bằng cú pháp tối giản
(1 trang, font Helvetica), DOCX dựng bằng `markdownToDocx` của chính plugin. Không có CV thật của ai
trong repo. Ca "mọi dòng giữ nguyên văn bản CV" khẳng định từng bullet truy nguyên được về một dòng
của nguồn — đây là test cho bất biến trung thực của Phần 1.

## 2. Ca đại diện — CV PDF 3 trang do TopCV xuất

CV mẫu của người dùng: PDF 3 trang, 105 761 B, font nhúng `BeVietnamPro` (subset). Đây là ca khó nhất
vì chữ tiếng Việt nằm trong glyph id, không phải mã Unicode.

Kết quả `parse_cv`:

| Chỉ số | Giá trị |
|---|---|
| định dạng / số trang | `pdf` / **3** |
| chuỗi glyph đã giải mã | 3 901, **0 glyph không ánh xạ** |
| ký tự trích ra / số dòng | 4 051 / 95 |
| khoá trả về | đúng `name, contact, summary, skills, experience, education, projects` |
| `name` | 4 ký tự, có dấu, đúng họ tên trong CV |
| `contact` | email ✓, phone ✓, `location` = "Hồ Chí Minh", 1 link (bỏ domain email khỏi `links`) |
| `summary` | 529 ký tự (nguyên văn mục MỤC TIÊU NGHỀ NGHIỆP) |
| `skills` | 6 mục, tách đúng cả "Kỹ năng tin học"/"Kỹ năng ngoại ngữ" |
| `experience` | 2 mục, 13 bullet, period `2024 - Nay` và `2022 - 2023` |
| `education` | 1 mục, period `2017 - 2021` |
| `projects` | 1 mục, 5 bullet, period `T8-2026 - T12-2026` |
| `stats` | `lines 83, bullets 18, sections 12` |
| `warnings` | 3 mục chưa ánh xạ: `HOẠT ĐỘNG` (6 khối), `THÔNG TIN THÊM` (1 khối), `SỞ THÍCH` (3 khối) |

Ba cảnh báo trên là **hành vi đúng**: ba mục đó không có trong schema Master CV, nên plugin nói rõ
chúng chưa được ánh xạ thay vì nhét bừa vào `experience` hay nuốt im lặng.

Lỗi đã tìm và sửa trong quá trình làm (mỗi lỗi đều có test hoặc phép đếm chứng minh):

1. **Chữ bị chèn khoảng trắng giữa cụm** ("NGH Ề NGHI Ệ P", "KỸ N Ă NG") — `gap` cộng dồn cả bước
   nhảy `Td` không liên quan. Sửa: tính khoảng trắng từ toạ độ `x` tuyệt đối của fragment trước.
2. **`pages: 0`** — `/Type /Page` nằm trong luồng `/ObjStm` đã nén. Sửa: đếm qua `indexObjects()`.
3. **Một mục kinh nghiệm phình thành 14 bullet với "tên công ty" dài 72 ký tự** — dòng nối tiếp do PDF
   tự xuống dòng bị nhận nhầm là tiêu đề mục. Sửa: chỉ nhận tiêu đề khi có `|`, gạch ngang, hoặc mốc
   thời gian; dòng nối tiếp được gộp vào bullet trước.
4. **`period` rỗng với "T8-2026 - T12-2026"** — regex chỉ bắt khoảng năm. Sửa: thêm nhánh tháng-năm.
5. **Mất 2 mục kỹ năng + dòng chỉ có `●`** — sửa ở bước làm sạch văn bản và tách theo `●`.

## 3. Lưu và đọc lại profile

`save_profile({ masterCv })` rồi `get_profile({})` trong workspace tạm: ghi `data/profiles/<id>.json`
+ `index.json`, đọc lại `deepEqual` đúng Master CV ban đầu. Các trường hợp đã kiểm:

- trùng id → tệp thứ hai thành `<id>-2.json`;
- `overwrite: true` → ghi đè, `replaced: true`;
- `id: "../../thoat-ra-ngoai"` → tệp **vẫn** nằm trong `data/profiles/` (không có tệp nào xuất hiện ở
  thư mục cha — test khẳng định bằng `readFile` phải ném lỗi);
- `index.json` bị ghi rác → `get_profile` tự dựng lại index từ các tệp profile.

## 4. Điều **chưa** kiểm chứng

- **Chưa cài bundle vào profile DSH đang chạy.** Việc này cần thao tác Plugins → Add plugin rồi mở
  phiên mới; agent không tự làm. Đây là bước kiểm tra cuối của người dùng.
- **Chưa thử với CV scan ảnh.** Plugin báo lỗi rõ ràng thay vì trả rỗng, nhưng không OCR.
- **Chưa thử DOCX do Word thật xuất** (chỉ thử DOCX do chính plugin sinh và DOCX chuẩn OOXML).
  Bộ đọc nhận `w:pStyle` + `w:numPr` nên kỳ vọng chạy được, nhưng chưa có bằng chứng.
- **Chưa thử CV tiếng Anh** hoặc CV nhiều cột (layout 2 cột có thể làm thứ tự dòng sai).
