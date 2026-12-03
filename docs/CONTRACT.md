# Contract — `@local/careerpilot`

Chốt ngày 2026-12-03 cho DSH `0.2.2-rc.5` (Desktop profile), Node 24.

## 1. Vấn đề và người gọi

Người tìm việc IT ở Việt Nam có 2 việc tốn thời gian sau khi đã tìm được tin tuyển dụng:

1. **Sửa lại CV cho khớp JD** — đẩy dự án/kinh nghiệm liên quan lên trước, dùng đúng từ khoá
   của JD để qua ATS, nhưng **không được bịa** thêm kinh nghiệm.
2. **Viết application letter** để gửi email cho nhà tuyển dụng.

Người gọi là agent trong phiên DSH: người dùng dán CV + JD (hoặc trỏ file) và yêu cầu
"điều chỉnh CV cho vị trí này và viết thư ứng tuyển". Agent gọi 1 tool thay vì tự soạn.

- Đầu vào đại diện: CV (`.md`/`.txt` hoặc text dán) + JD (text dán, file, hoặc URL do agent tự đọc).
- Đầu ra bắt buộc: (a) CV đã điều chỉnh, (b) application letter — mỗi thứ ở dạng Markdown và
  tệp `.docx`, kèm `.pdf` khi máy có bộ chuyển đổi.
- Bước đang bị chặn: `web_search`/`match_jobs` tìm ra tin, nhưng không có gì biến "CV + JD" thành
  bản CV đã sắp xếp lại và một lá thư, nên người dùng vẫn phải sửa tay từng lần, không nhất quán.

## 2. Phạm vi đã xác nhận (trả lời của người dùng, 2026-12-03)

| Quyết định | Lựa chọn |
|---|---|
| Bề mặt | Tool cho agent (Host). Không có UI trong DSH ở phiên bản này; UI nằm ở project FE/BE |
| Nguồn CV | Cả file trong workspace (`.md`/`.txt`) và text dán |
| Nguồn JD | Text dán hoặc file; nếu là URL thì agent đọc rồi truyền text |
| Ngôn ngữ đầu ra | Song ngữ: **Anh + Việt** |
| Định dạng | Markdown + DOCX + PDF (PDF cần bộ chuyển đổi có trên máy, xem §6) |
| Định vị thị trường | IT/software Việt Nam |
| Ghép với plugin có sẵn | Dùng chung profile với `@local/job-cv-match`: `match_jobs` tìm tin → `tailor_cv` + `write_application_letter` xử lý tin đã chọn. Không vendor lại mã tìm kiếm |
| Stack project | React + Vite (FE) + Node/Express TS (BE) |
| Tích hợp project | BE gọi DeepSeek API với **tool schema của plugin**; logic lõi dùng chung package |

## 3. Hành vi

### Danh tính công khai
- Package: `@local/careerpilot`; row: `careerpilot`; bundle `dsh.bundle.patch`.
- Tools: `tailor_cv`, `write_application_letter`, `prepare_application`.

### Inputs

| Tool | Bắt buộc | Tuỳ chọn |
|---|---|---|
| `tailor_cv` | `cvText` xor `cvPath`; `jdText` xor `jdPath` | `targetRole`, `language` (`en`,`vi`,`both`; default `both`), `outputDir`, `format` (`markdown`,`docx`,`pdf`,`all`; default `all`), `maxBulletsPerRole` (2–8, default 5) |
| `write_application_letter` | như trên | `language`, `tone` (`concise`,`warm`,`formal`; default `concise`), `recipientName`, `companyName`, `senderName`, `outputDir`, `format` |
| `prepare_application` | như trên | hợp của hai tool trên, chạy một lần |

- Khoá lạ bị từ chối. `language: 'both'` trả cả hai bản.
- CV: tệp phải tồn tại, là file thường, UTF-8, ≤ 200.000 ký tự. JD: text ≤ 40.000 ký tự.

### Output
Giá trị JSON chuẩn (được khai báo bằng `output.schema`) + bản render tiếng Việt cho model đọc.
Mỗi kết quả mang: hồ sơ JD đã tách, điểm khớp trước/sau, kỹ năng khớp/thiếu, danh sách
`changes[]` giải thích **vì sao** đổi thứ tự ("đẩy project .NET lên trước vì JD nhắc .NET 6 lần"),
và đường dẫn tệp đã ghi.

### Sai và huỷ
- Thiếu/thừa nguồn CV, JD quá dài, tệp không đọc được → lỗi nêu rõ đường dẫn.
- Không có bộ chuyển PDF → vẫn ghi Markdown + DOCX, thêm `warnings[]`, không được im lặng.
- `exec.signal` được kiểm trước khi đọc tệp, trước khi soạn và trước khi ghi.

### Hiệu ứng
- Đọc tối đa 2 tệp (CV, JD) trong workspace.
- Ghi tệp **chỉ** trong `outputDir` (mặc định `./careerpilot-out`), tên tệp cố định theo
  `slug` của vị trí + hậu tố ngôn ngữ.
- Không gửi email, không nộp hồ sơ, không gọi mạng, không lưu nội dung CV ra ngoài thư mục đó.

### Ngoài phạm vi
Nộp hồ sơ, gửi email thật, thương lượng lương, UI trong DSH, ngành ngoài IT, bịa thêm kinh nghiệm.

## 4. Bất biến trung thực (hard invariant)

1. Mọi dòng trong CV điều chỉnh phải **truy nguyên** được về một dòng của CV gốc.
   Bộ máy chỉ được: chọn, bỏ, sắp xếp lại, đổi nhãn mục, và **ghép lại câu mở đầu** từ chính
   các sự kiện có trong CV.
2. Không thêm kỹ năng mà CV không nêu. Kỹ năng JD yêu cầu mà CV thiếu → vào `missingSkills[]`
   và một mục "Gap" riêng, **không** được nhét vào phần kỹ năng.
3. `changes[]` là bằng chứng kiểm toán: mỗi thay đổi có `kind`, `where`, `why`, `evidence`.
4. Test phải chứng minh: với CV fixture, **không** bullet nào xuất hiện mà không có trong CV gốc.
5. **Chống tăng điểm ảo:** nếu `coverage` của CV gốc với JD < 40% (JD khác chuyên môn), bộ máy
   giữ nguyên CV — không cắt dòng, không đổi thứ tự, không "nâng" kỹ năng, không sinh câu tóm tắt
   mới — và trả `changes: []` kèm cảnh báo. Cắt bớt một CV không khớp chỉ làm hồ sơ xấu đi.
   Ngưỡng nằm trong `tailor.js` (`OFF_TARGET_COVERAGE`) và có test riêng.

## 5. API lõi dùng chung (package `@local/careerpilot`, export từ `src/index.js`)

Đây là hợp đồng giữa plugin (Host) và BE của project. Logic thuần, không I/O, không phụ thuộc.

```js
parseJd(jdText)                    -> JdProfile
parseCv(cvText)                    -> CvDoc
scoreCvAgainstJd(cvDoc, jdProfile) -> { coverage, matched[], missing[] }
tailorCv({ cvText, jdText, options })            -> TailorResult   // thuần, không ghi tệp
writeApplicationLetter({ cvText, jdText, options }) -> LetterResult // thuần, không ghi tệp
prepareApplication({ cvText, jdText, options })  -> PrepareResult  // thuần, không ghi tệp
```

`JdProfile`
```js
{
  role: string,                 // '' khi không suy ra được
  seniority: string,            // '' | intern|fresher|junior|mid|senior|lead
  yearsRequired: number,        // 0 = không nêu
  mustHave: [{ skill, canonical, mentions }],
  niceToHave: [{ skill, canonical, mentions }],
  keywords: string[],           // canonical, sắp theo tần suất
  languages: string[],          // ['English','Vietnamese',...]
  locations: string[],
  company: string,              // '' nếu không có
  contactEmail: string          // '' nếu không có
}
```

`CvDoc`
```js
{
  contact: { name, email, phone, location, links: string[] },
  sections: [{
    kind,        // 'summary'|'skills'|'experience'|'projects'|'education'|'certifications'|'other'
    title,       // tiêu đề gốc
    items: [{   // chỉ với experience/projects
      heading, org, period,
      bullets: [{ text, index, relevance?: number, matched?: string[] }]
    }],
    lines: string[]   // dòng thô với các mục không có item
  }],
  skills: string[],
  bulletCount: number
}
```

`TailorResult`
```js
{
  jd: JdProfile,
  score: { before: number, after: number },   // 0..100, coverage từ khoá ATS
  matchedSkills: string[],
  missingSkills: string[],
  changes: [{ kind, where, why, evidence }],
  gaps: [{ skill, where }],                   // gợi ý người dùng tự bổ sung
  documents: {
    en: { markdown: string, title: string, slug: string },
    vi: { markdown: string, title: string, slug: string }
  },
  warnings: string[]
}
```

`LetterResult`
```js
{
  jd: JdProfile,
  subject: { en: string, vi: string },
  body:    { en: string, vi: string },
  highlights: string[],   // sự kiện lấy từ CV, dùng trong thư
  gaps: string[],
  documents: { en: { markdown, title, slug }, vi: { ... } },
  warnings: string[]
}
```

`PrepareResult` = `{ cv: TailorResult, letter: LetterResult, files: { en: string[], vi: string[] }, warnings }`
(khi gọi từ plugin, `files` chứa đường dẫn tuyệt đối đã ghi; khi gọi thuần thì `files` rỗng).

## 6. Tích hợp DSH

- Tool contract: Host bundle `name`, `inject: ['tools']`, `apply(ctx)`,
  `ctx.tools.register({ name, description, parameters, output: { schema, render }, execute })`,
  JSON Schema subset của Harness (một `type`, `properties`, `required`, `items`, `enum`,
  `additionalProperties`, `oneOf`).
- Không cần service `web` (không gọi mạng). Chỉ `tools`.
- Bộ chuyển PDF, thử theo thứ tự, dùng cái đầu tiên chạy được:
  1. Chromium headless (`msedge.exe`/`chrome.exe`/`chromium`): Markdown → HTML → `--print-to-pdf`.
     Nhanh (~1–3 s), không cần app GUI, có sẵn trên Windows. Đường dẫn có thể ép bằng
     `CAREERPILOT_CHROMIUM`.
  2. `soffice`/`libreoffice` nếu có trên máy (qua `CAREERPILOT_SOFFICE`);
  3. Microsoft Word qua COM — **tắt mặc định**, chỉ bật khi đặt `CAREERPILOT_WORD=1`, vì Word mở
     hộp thoại lỗi trên màn hình người dùng ("Word could not create the work file…") khi thư mục
     temp bị chặn và để lại tiến trình nền treo;
  4. không có → chỉ DOCX + Markdown và `warnings[]` nêu rõ lý do.
  `CAREERPILOT_NO_PDF=1` tắt hẳn bước PDF (dùng cho test/CI).
- Tiền đề: profile có `@local/careerpilot` đã bật. Không phụ thuộc provider mạng.

## 7. Tiêu chí chấp nhận

| Ca | Kỳ vọng |
|---|---|
| Ca đại diện | CV backend .NET + JD backend .NET → CV điều chỉnh có project .NET đứng trước, `score.after > score.before`, có 1 application letter |
| Trung thực | Không bullet nào trong CV mới không xuất hiện trong CV gốc; kỹ năng thiếu nằm ở `missingSkills` |
| Song ngữ | `language: 'both'` trả đủ `documents.en` và `documents.vi`, cả hai khác nhau và không rỗng |
| Tệp | `format: 'all'` ghi được `.md` + `.docx`; `.pdf` có hoặc có `warnings` giải thích |
| JD lạc hướng | Mức phủ kỹ năng < 40% → CV **giữ nguyên** (không cắt, không đổi thứ tự, không nâng kỹ năng), `changes` rỗng, `warnings` nói rõ; `score.after` ≤ `score.before` |
| Đầu vào hỏng | CV rỗng/không tồn tại → lỗi nêu đường dẫn; khoá lạ → lỗi |
| Huỷ | `AbortSignal` dừng trước khi ghi tệp |
| An toàn | Không ghi ra ngoài `outputDir`, không gọi mạng, không gửi email |

Bằng chứng thật nằm ở [plugins/careerpilot/docs/evidence.md](../plugins/careerpilot/docs/evidence.md).
Mục nào chưa làm được ghi rõ là chưa, không được ngầm coi là xong.
