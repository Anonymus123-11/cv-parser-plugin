# PRODUCT.md — CareerPilot (frontend)

Bối cảnh sản phẩm rút ra từ `docs/CONTRACT.md` và `docs/API.md`, dùng để giữ các quyết định UI bám mục tiêu.

## Người dùng

Người đang tìm việc ở Việt Nam, thường nộp hồ sơ bằng cả tiếng Việt và tiếng Anh cho cùng một vị trí, không rành cách viết CV qua hệ thống ATS. Họ có CV trong tay và một JD cụ thể; việc họ cần không phải “viết CV mới” mà là **làm cho CV hiện tại khớp JD, và giải thích vì sao**.

## Vấn đề

- CV hiện tại có thể đã đúng năng lực nhưng chưa nói đúng từ khoá mà JD và ATS tìm.
- Người dùng không tin công cụ tự động vì không thấy nó đã sửa gì; nội dung bịa ra thì không dùng được.
- Hồ sơ phải nộp bằng hai ngôn ngữ nên nội dung thường lệch nhau.

## Giá trị cốt lõi

1. **Một nút, hai tài liệu**: CV tối ưu + thư ứng tuyển, mỗi thứ bằng EN và VI.
2. **Minh bạch**: điểm ATS trước → sau, kỹ năng khớp (xanh) / thiếu (hổ phách), và `changes[]` nói rõ *cái gì đã dời, vì sao, dẫn chứng nào trong CV gốc*.
3. **Trung thực**: nếu không có lệnh gọi AI thật (chế độ mock), phải nói thẳng; không bao giờ trình bày kết quả mock như do AI tạo.
4. **Tải về được**: Markdown, DOCX, PDF.

## Luồng chính

1. Dán CV và JD (giới hạn 200.000 / 40.000 ký tự), chọn ngôn ngữ `both | en | vi`, giọng văn `concise | warm | formal`, có thể thêm vị trí mục tiêu, công ty, người nhận.
2. “Phân tích nhanh” (tuỳ chọn) → xem JD được bóc thành gì, điểm ATS hiện tại, kỹ năng thiếu, gap phải tự bổ sung.
3. “Tạo CV + thư” → đọc CV và thư ở cả hai ngôn ngữ, đối chiếu danh sách “vì sao”.
4. “Xuất và tải tệp” → chọn định dạng, tải từng tệp.

## Không thuộc phạm vi

- Không gửi email, không nộp hồ sơ, không gọi mạng ngoài API cục bộ.
- Không bịa kinh nghiệm: nội dung thiếu thì hiện thành *gap* để người dùng tự quyết định.
- Không tài khoản, không lịch sử nhiều hồ sơ, không theme tối.

## Tiêu chí thành công của giao diện

- Người dùng hiểu trong 5 giây máy đang ở chế độ nào (chip header + banner mock) và đang chờ gì (vùng `aria-live`).
- Mọi con số (điểm, delta, số kỹ năng) đọc được không cần mở tài liệu.
- Danh sách “vì sao” đủ cụ thể để người dùng kiểm chứng lại từng thay đổi trong CV gốc.
- Không đường chết: API tắt, kết quả rỗng, tệp lỗi, CV rất dài — tất cả đều có trạng thái hiển thị rõ, không treo, không mất layout.

## Giọng văn

Tiếng Việt, câu ngắn, nói thẳng việc máy làm và không làm. Thuật ngữ giữ tiếng Anh: CV, JD, ATS, Markdown, DOCX, PDF. Không dùng từ thổi phồng (“tuyệt đỉnh”, “AI thần kỳ”).
