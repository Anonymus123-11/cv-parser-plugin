# Permissions — Phần 1

Plugin đọc CV và ghi Master CV đã tách. Đây là những tác động thật, nói chính xác.

## Đọc gì

- `cvPath`: **một** tệp thường, tối đa 8 MB, đọc đúng một lần. Hoặc `cvText` (tối đa 200 000 ký tự).
  Hai tham số loại trừ nhau, truyền cả hai bị từ chối.
- tệp `.pdf` → trích chữ bằng `node:zlib` (không OCR, không thư viện ngoài).
- tệp `.docx` → đọc mục lục ZIP và giải nén `word/document.xml` (`node:zlib`).
- tệp `.md`, `.txt` → đọc UTF-8.
- `get_profile` chỉ đọc `data/profiles/*.json`.
- Không đọc biến môi trường, không đọc tệp ngoài đường dẫn được yêu cầu, không đọc ổ khoá.

## Ghi gì

- Chỉ trong `data/profiles/` của workspace: `<id>.json` và `index.json`.
- Mọi đường dẫn đích được `assertInside` kiểm tra thuộc `data/profiles/`; `id` được lọc ký tự
  (`profileId`), nên `../..` không thoát ra ngoài được — có test riêng cho việc này.
- Huỷ tác vụ (`exec.signal`) được kiểm tra trước khi đọc, trước khi tách CV và trước khi ghi.

## Không làm gì

- Không gọi mạng, không gọi LLM, không gửi CV đi đâu.
- Không chạy tiến trình con (không Chromium, không LibreOffice, không Word COM).
- Không xoá tệp, không sửa tệp khác ngoài hai tệp profile ở trên.
- Không vượt qua hay làm mềm chính sách phê duyệt của host.

## Dữ liệu cá nhân

- CV là dữ liệu cá nhân. Nội dung CV không được ghi log, không được đưa ra ngoài workspace.
- `data/profiles/` nằm trong `.gitignore` để CV không vào git.
- Master CV chỉ chứa chữ **có trong CV gốc**; phần không đọc được nêu trong `warnings[]`, không đoán bừa.
