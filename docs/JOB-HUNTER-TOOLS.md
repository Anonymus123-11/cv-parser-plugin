# Danh sách tool của Job Hunter Agent — và repo này là phần nào

Nguồn: `Danh sách plugin cần build cho Job Hunter Agent.pdf` (3 trang, người dùng cung cấp 2026-12-03).
Đây là bản ghi lại **đầy đủ** nội dung để mọi bước sau đối chiếu, kèm cột "repo này" cho biết đã có
bao nhiêu phần trăm.

## Bảy phần trong danh sách

### Phần 1 — Xử lý CV

| Tool | Chức năng | Input → Output |
|---|---|---|
| `parse_cv` | Đọc file PDF/DOCX, chuyển thành JSON có cấu trúc | file path → `{ name, contact, summary, skills[], experience[], education[], projects[] }` |
| `save_profile` / `get_profile` | Lưu hồ sơ gốc ("master CV") và tuỳ chọn tìm việc (vị trí, mức lương, địa điểm, remote/onsite, blacklist công ty) | JSON → `profile_id` |

Ghi chú của tài liệu: **Master CV dạng JSON là nguồn dữ liệu duy nhất**; các bước sau đều đọc từ đây.

### Phần 2 — Tìm kiếm job

| Tool | Chức năng |
|---|---|
| `search_jobs` | Tìm theo keyword, địa điểm, level, lương; trả `title, company, url, source, ngày đăng` |
| `fetch_job_detail` | Mở URL, lấy nội dung JD, làm sạch HTML, trả text gọn |
| `parse_jd` | JD → JSON: `required_skills, nice_to_have, years_exp, salary, benefits, apply_method` |
| `dedupe_jobs` | Loại job trùng giữa các nguồn (hash theo company + title + location) |

Nguồn tham khảo — Việt Nam: TopCV, VietnamWorks, ITviec, CareerViet, LinkedIn. Quốc tế: Indeed,
Google Jobs (SerpAPI hoặc tương tự), RemoteOK, WeWorkRemotely, Remotive.
Kiến trúc: **mỗi nguồn một adapter riêng, cùng một interface**, để `search_jobs` gọi song song và dễ thêm nguồn.

### Phần 3 — Đánh giá độ phù hợp

| Tool | Chức năng |
|---|---|
| `score_match` | So CV với JD → điểm 0–100, kỹ năng khớp, kỹ năng thiếu, **red flags** (lương, level, visa…) |
| `rank_jobs` | Sắp danh sách theo điểm và preference của user |

Gợi ý: embedding để lọc thô (rẻ) + LLM chấm chi tiết cho top N.

### Phần 4 — Tương tác với user (human-in-the-loop)

| Tool | Chức năng |
|---|---|
| `present_jobs` | Hiện shortlist (điểm, lý do phù hợp, link) để user chọn |
| `request_approval` | Dừng agent, chờ user duyệt CV mới hoặc duyệt lệnh apply |

### Phần 5 — Tạo CV theo JD

| Tool | Chức năng |
|---|---|
| `tailor_cv` | Tạo CV JSON mới từ master CV + JD: sắp xếp lại, nhấn mạnh kinh nghiệm liên quan, chèn keyword ATS |
| `validate_cv` | Kiểm tra CV mới **không bịa** kinh nghiệm, số liệu, kỹ năng so với master CV |
| `render_cv` | Render JSON ra PDF/DOCX bằng template (HTML → PDF qua Playwright/WeasyPrint hoặc template DOCX) |
| `generate_cover_letter` | Tạo cover letter (tuỳ chọn, nhiều job yêu cầu) |
| `diff_cv` | Hiện phần thay đổi giữa CV gốc và CV mới để user review nhanh |

### Phần 6 — Apply job

| Tool | Chức năng |
|---|---|
| `apply_via_email` | Gửi mail kèm CV (SMTP/Gmail API) khi JD có email nhận hồ sơ |
| `apply_via_browser` | Playwright điền form, upload CV, submit; trả screenshot xác nhận |
| `apply_via_api` | Cho nền tảng có API hoặc ATS chuẩn (Greenhouse, Lever…) |
| `detect_apply_method` | Xác định job apply bằng cách nào (email, form nội bộ, ATS bên thứ ba, redirect) để chọn tool đúng |

### Phần 7 — Theo dõi và hạ tầng

| Tool | Chức năng |
|---|---|
| `track_application` | Lưu DB (SQLite/Postgres): job, CV version, thời gian apply, trạng thái, link |
| `list_applications` | Truy vấn lịch sử, tránh apply trùng |
| `browser` (nền tảng) | Mở trang, click, điền form, chụp màn hình — tool lõi cho các tool khác dùng chung |
| `read_file` / `write_file` | Quản lý file CV theo thư mục từng job |
| `schedule_search` (tuỳ chọn) | Chạy định kỳ hằng ngày, thông báo job mới (Telegram/Email/Zalo) |
| `credential_vault` | Lưu tài khoản/session job board an toàn, không đưa vào prompt |

### Thứ tự nên build (MVP) — nguyên văn

1. `parse_cv` → `search_jobs` (1–2 nguồn) → `fetch_job_detail` → `parse_jd`
2. `score_match` → `present_jobs`
3. `tailor_cv` → `validate_cv` → `render_cv`
4. `apply_via_email` rồi `apply_via_browser`
5. `track_application`

### Lưu ý quan trọng — nguyên văn

- **Luôn có bước duyệt của user** trước khi apply. Apply sai CV hoặc sai job rất khó rút lại.
- **Điều khoản dịch vụ:** LinkedIn, Indeed… cấm scraping và auto-apply bằng bot, có thể bị khoá tài
  khoản. Ưu tiên API chính thức, nguồn cho phép, hoặc apply qua email/ATS công khai.
- **CAPTCHA, đăng nhập, form nhiều bước** sẽ là phần tốn công nhất của `apply_via_browser`. Thiết kế
  để agent **chuyển cho user xử lý thủ công** khi gặp.
- **Với DeepSeek:** giữ schema tool đơn giản, output tool gọn (đừng trả nguyên HTML dài vào context),
  và để các bước tạo CV dùng **structured JSON output** để dễ validate.

## Repo này = Phần 1 (+ một phần Phần 5)

Repo `CareerPilot-plugin` hiện có nền của **Phần 1** và **Phần 5**, không có Phần 2, 3, 4, 6, 7.

| Tool trong danh sách | Trạng thái trong repo | Ghi chú |
|---|---|---|
| `parse_cv` | **có ~70%** | `parseCv()` tách CV văn bản thành mục/bullet; `extractPdfText()` vừa viết xong đọc được PDF thật (TopCV 105 KB: 3901 glyph, 0 unmapped). Còn thiếu: DOCX, và output JSON đúng schema `{name, contact, summary, skills[], experience[], education[], projects[]}` |
| `save_profile` / `get_profile` | **chưa có** | cần store + `profile_id` |
| `tailor_cv` | **có, khác dạng** | hiện trả Markdown, không trả JSON; logic chọn/giữ/di chuyển dòng thì đã có và có test |
| `validate_cv` | **có một nửa** | bất biến trung thực đã cài trong `tailor.js` (chỉ chọn/bỏ/đổi thứ tự dòng gốc) + test; chưa là tool riêng kiểm tra chéo hai JSON |
| `render_cv` | **có** | Markdown → DOCX (tự viết) → PDF (Chromium headless/LibreOffice); đã sinh PDF thật 78 KB |
| `generate_cover_letter` | **có** | `write_application_letter`, song ngữ, có subject email |
| `diff_cv` | **chưa có** | `changes[]` đã là dữ liệu nền cho diff |
| `parse_jd`, `score_match` | **có, khác dạng** | `parseJd()`, `scoreCvAgainstJd()` đã có; chưa đúng tên/schema của danh sách |
| `search_jobs`, `fetch_job_detail`, `dedupe_jobs`, `rank_jobs`, `present_jobs`, `request_approval`, 3 tool apply, `track_application`, `list_applications`, `read_file`/`write_file`, `schedule_search`, `credential_vault` | **chưa có** | `match_jobs` của `@local/job-cv-match` phủ một phần Phần 2 (tìm + đọc tin) |

## Định hướng chỉnh repo (đề xuất, chờ chốt)

1. **Đổi trục dữ liệu từ Markdown sang Master CV JSON.** `parse_cv` trả JSON đúng schema; `tailor_cv`
   nhận `profile_id` + JD, trả CV JSON mới (Markdown chỉ còn là bản render để người đọc).
2. **Giữ nguyên những gì đã kiểm chứng**: bộ chấm điểm, bất biến trung thực, DOCX/PDF renderer,
   letter, và 37 test. Không viết lại từ đầu.
3. **Thêm `validate_cv` thành tool riêng**: so CV JSON với master CV JSON, liệt kê mọi dòng không
   truy nguyên được → chặn trước khi render.
4. **Thêm `diff_cv`** dựa trên `changes[]` sẵn có.
5. **Thêm `save_profile`/`get_profile`** với store JSON cục bộ (một tệp một profile, không DB).
6. Phần 2/3/6/7 để repo khác; `match_jobs` hiện có phủ một phần Phần 2.

## Việc kỹ thuật đang dở (phải xong trước khi coi `parse_cv` là đạt)

- `extractPdfText()` đọc đúng nhưng **chèn khoảng trắng giữa từng ký tự** ("D a n h s á c h") vì PDF
  đặt từng glyph bằng `Td`. Cần dùng vị trí + cỡ chữ để chỉ chèn space khi khoảng cách thật sự là
  khoảng trắng của từ.
- DOCX input (đọc `word/document.xml` bằng zlib, không thư viện ngoài).
- Test cho `parse_cv` với PDF tổng hợp (không dùng CV cá nhân làm fixture).
