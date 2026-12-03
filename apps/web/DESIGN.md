# DESIGN.md — hệ hình ảnh CareerPilot

Mọi token dưới đây nằm trong `src/styles.css` (`:root`) và là nguồn duy nhất cho màu, chữ, khoảng cách. Không có mã màu hex trong CSS; chỉ OKLCH.

## Hướng thị giác

Công cụ làm việc buổi sáng trong nhà: nền trung tính lạnh rất nhạt (một chút hue xanh của thương hiệu, không phải xám chết), panel trắng như tờ giấy, mực gần đen. Nhấn duy nhất bằng indigo đậm dùng cho hành động chính, tab đang chọn và thanh điểm. Xanh lá chỉ để nói “khớp”, hổ phách chỉ để nói “thiếu / mock”, đỏ chỉ để nói “lỗi”. Không gradient, không kính mờ, không bóng dày.

Bố cục là split-view của công cụ chứ không phải landing page: rail nhập liệu bên trái dính khi cuộn, kết quả chảy dọc bên phải.

## Màu

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--bg` | `oklch(0.973 0.008 258)` | nền ứng dụng |
| `--panel` | `oklch(1 0 0)` | panel, ô nhập, tài liệu |
| `--panel-soft` | `oklch(0.984 0.006 258)` | khối phụ, thanh tab, chip |
| `--line` / `--line-strong` | `oklch(0.905 0.012 258)` / `oklch(0.845 0.018 258)` | viền thường / viền cần rõ |
| `--ink` | `oklch(0.235 0.022 262)` | chữ chính |
| `--ink-2` | `oklch(0.36 0.022 262)` | chữ phụ |
| `--muted` | `oklch(0.46 0.018 260)` | chú thích, placeholder, metadata |
| `--primary` | `oklch(0.44 0.115 262)` | nút chính, tab chọn, thanh “trước” |
| `--primary-strong` | `oklch(0.375 0.11 262)` | hover nút chính, chữ trên nền nhấn nhạt |
| `--primary-soft` / `--primary-line` | `oklch(0.958 0.022 262)` / `oklch(0.86 0.055 262)` | nền nhấn nhạt / viền nhấn |
| `--good` + `--good-bg`/`--good-line` | `oklch(0.42 0.095 158)` … | kỹ năng khớp, delta tăng |
| `--warn-ink` + `--warn-bg`/`--warn-line` | `oklch(0.395 0.085 62)` … | chế độ mock, gap, kỹ năng thiếu |
| `--danger-ink` + `--danger-bg`/`--danger-line` | `oklch(0.44 0.17 27)` … | lỗi API, vượt giới hạn ký tự |
| `--info-ink` + `--info-bg`/`--info-line` | `oklch(0.4 0.07 245)` … | ghi chú trung tính |

Hue thương hiệu 262 nằm trong ±10° của hạt giống `oklch(0.450 0.086 230)`, chroma nút chính 0.115 (≤ 0.23), mọi tổ hợp chữ trên nền nhạt giữ tương phản ≥ 4.5:1; chữ chính trên panel trắng vượt 7:1; chữ trắng trên nền primary đạt ~5.2:1.

Màu không bao giờ là dấu hiệu duy nhất: chip khớp/thiếu còn có tiêu đề nhóm (“Kỹ năng JD bắt buộc”, “Bạn đã có”, “Còn thiếu”), banner mock còn có câu chữ, delta điểm còn có dấu `+`/`−` và nhãn “Trước/Sau”.

## Chữ

- `--font-ui`: Segoe UI Variable / system-ui — nhãn, nút, số liệu.
- `--font-doc`: serif (Iowan Old Style → Palatino → Georgia) cho **nội dung CV và thư** trong pane xem trước: đọc dài dễ hơn, và trông giống tài liệu sẽ in ra.
- `--font-mono`: số liệu (điểm, dung lượng tệp), tên tệp, dẫn chứng trích từ CV gốc, ô nhập CV/JD.

Cấp bậc: 17px tiêu đề panel → 14px nhãn/khoảng giá trị → 13px chú thích → 11.5px metadata. Thân bài trong panel 15px/1.55, trong tài liệu 15.5px/1.62. Không dùng chữ hoa giãn cách làm nhãn mục (trừ hai chỗ thật sự là nhãn nhỏ: `meta__label`, `changes__evidence-label`), không dùng eyebrow trên tiêu đề.

## Bố cục

- Khung tối đa 1360px, gutter `clamp(16px, 3vw, 32px)`.
- `> 1120px`: grid `minmax(360px,420px) minmax(0,1fr)`, rail nhập liệu `position: sticky; top: 84px`, panel nhập tự cuộn trong `calc(100vh - 104px)` để không bị cắt đáy.
- `≤ 1120px`: một cột, rail lên trên, panel nhập bỏ giới hạn chiều cao.
- `≤ 760px`: field-grid và lưới radio về một cột, nút chiếm hết bề ngang, doc `max-height: 460px`.
- Mọi panel là một bề mặt phẳng 1px viền, bán kính 14px (10px ở màn nhỏ); bóng chỉ dùng cho rail dính và tab đang chọn. Không lồng card trong card: khối con dùng nền `panel-soft` + viền mảnh, không bóng.

## Thành phần

- **Panel**: tiêu đề + phụ đề 68ch, thân flex, `gap: 16px`.
- **Chip**: tròn 999px, 3 màu ngữ nghĩa (must-have indigo nhạt, khớp xanh, thiếu hổ phách), kèm `×n` khi JD nhắc nhiều lần.
- **Thanh điểm**: một rãnh 10px; thanh đậm = điểm trước (vẽ trên), phần nhạt = phần tăng thêm (vẽ dưới). Chú thích ngay dưới thanh để không ai phải đoán. Có `role="img"` + `aria-label` đọc đủ ba số.
- **Tabs**: hai kiểu — gạch chân cho CV/Thư, viên thuốc cho EN/VI. Điều hướng bằng ←/→/Home/End, `aria-selected`, roving tabindex, tabpanel có `tabIndex={0}` để cuộn bằng bàn phím.
- **Banner**: icon + tiêu đề + thân, viền cùng màu nền nhạt. Banner mock nằm ngay dưới thanh trạng thái, trước mọi nội dung kết quả.
- **Danh sách tệp**: tên tệp mono + dung lượng + nút tải thật (`<a download>` trỏ `/api/export/:id/:name`).
- **Trạng thái rỗng**: panel “Ba bước” thay vì hộp trống; mỗi bước một câu nói rõ nhận được gì.

## Chuyển động

Chỉ 120ms/220ms với `cubic-bezier(0.22, 1, 0.36, 1)`, và chỉ trên màu/viền/độ mờ; không animate `width/height/padding` (tránh layout thrash — đã bị linter bắt và sửa). Spinner dùng cho nút đang chạy. `prefers-reduced-motion: reduce` tắt animation và ép transition về 1ms. Nội dung kết quả không nằm sau animation nào.

## Khả năng truy cập

- Mọi ô nhập có `<label for>`; nhóm radio dùng `fieldset/legend`; textarea có `aria-describedby` cho gợi ý và bộ đếm.
- `:focus-visible` 2px `--primary`, offset 2px, áp cho cả `input/select/textarea/button/a` và tabpanel.
- Vùng `role="status" aria-live="polite"` cho trạng thái chạy; lỗi là `role="alert"` có nút đóng.
- Nút đều có nhãn chữ hoặc `aria-label`; icon `aria-hidden`, `focusable="false"`. Không có nút chỉ có emoji.
- Không có thông tin nào chỉ truyền đạt bằng màu.
- Kiểm tra tự động: `fk_detect` không còn phát hiện anti-pattern nào trong `src/`.

## Điều đã tránh

Hex màu, gradient, khung kính mờ, chữ hoa giãn cách làm eyebrow, viền trái màu dày làm “accent”, card lồng card, animation bố cục, số thứ tự khi không phải trình tự thật, icon một mình thay cho nhãn.
