# API contract — CareerPilot (apps/api ← apps/web)

> **Tài liệu di sản của phạm vi cũ (Phần 5).** Repo hiện chỉ làm **Phần 1**: `parse_cv`, `save_profile`,
> `get_profile` — xem [CONTRACT.md](CONTRACT.md). `apps/api` và `apps/web` không thuộc Phần 1 và sẽ được
> gỡ; tệp này giữ lại để tham khảo, không phải đặc tả đang có hiệu lực.

Base URL: `http://localhost:4000/api`. JSON in/out. Không xác thực ở MVP (chạy local).
Mọi lỗi trả `{ "error": { "code": string, "message": string, "details"?: unknown } }`.

Code lỗi: `BAD_REQUEST` (400), `NOT_FOUND` (404), `AI_UNAVAILABLE` (503), `INTERNAL` (500).

## Kiểu dữ liệu dùng chung (khớp `docs/CONTRACT.md` §5)

```ts
type JdProfile = {
  role: string; seniority: string; yearsRequired: number;
  mustHave: { skill: string; canonical: string; mentions: number }[];
  niceToHave: { skill: string; canonical: string; mentions: number }[];
  keywords: string[]; languages: string[]; locations: string[];
  company: string; contactEmail: string;
};
type Document = { markdown: string; title: string; slug: string };
type TailorResult = {
  jd: JdProfile;
  score: { before: number; after: number };
  matchedSkills: string[]; missingSkills: string[];
  changes: { kind: string; where: string; why: string; evidence: string }[];
  gaps: { skill: string; where: string }[];
  documents: { en: Document; vi: Document };
  warnings: string[];
};
type LetterResult = {
  jd: JdProfile;
  subject: { en: string; vi: string };
  body: { en: string; vi: string };
  highlights: string[]; gaps: string[];
  documents: { en: Document; vi: Document };
  warnings: string[];
};
```

## `GET /api/health`
→ `200 { "ok": true, "ai": { "configured": boolean, "mock": boolean }, "version": string }`
`ai.configured` = có `DEEPSEEK_API_KEY`; `ai.mock` = đang chạy chế độ mock (không gọi mạng).

## `POST /api/analyze`
Chạy bộ máy **tất định** (không gọi LLM) để tách JD và chấm CV. Dùng cho preview nhanh.
```json
{ "cvText": "...", "jdText": "...", "language": "en|vi|both", "targetRole": "Backend Developer" }
```
→ `200 { "jd": JdProfile, "score": { "before": number, "after": number },
        "matchedSkills": string[], "missingSkills": string[], "gaps": [{ "skill": string, "where": string }],
        "warnings": string[] }`

## `POST /api/agent`
Vòng **tool calling** thật: BE gọi DeepSeek API và cho model tự chọn tool của plugin.
```json
{
  "cvText": "...", "jdText": "...",
  "language": "en|vi|both",
  "goal": "prepare_application",
  "tone": "concise|warm|formal",
  "companyName": "string?", "recipientName": "string?"
}
```
→ `200`
```json
{
  "mode": "live" | "mock",
  "toolCalls": [{ "name": string, "arguments": unknown, "resultSummary": string }],
  "message": { "en": string, "vi": string },
  "cv": TailorResult,
  "letter": LetterResult,
  "warnings": string[]
}
```
- Tool mà model được đăng ký: `tailor_cv`, `write_application_letter`, `prepare_application`
  (đúng tên tool của plugin DSH). Schema lấy từ chính plugin, không viết lại tay.
- `mode: "mock"` khi không có API key: KHÔNG gọi mạng, chạy bộ máy tất định và trả `toolCalls`
  được ghi rõ là `mock` để FE hiển thị đúng sự thật.
- Model bị giới hạn tối đa 6 vòng tool call; quá hạn → `warnings` nêu rõ.

## `POST /api/export`
Nhận kết quả đã có và ghi tệp ra `data/runtime/exports/<applicationId>/`.
```json
{ "applicationId": "string", "format": "markdown|docx|pdf|all",
  "documents": [{ "name": "cv-en", "markdown": "..." }, { "name": "letter-vi", "markdown": "..." }] }
```
→ `200 { "dir": string, "files": [{ "name": string, "path": string, "bytes": number }], "warnings": string[] }`

## `GET /api/export/:applicationId/:filename`
Tải một tệp đã ghi. Tên tệp phải khớp `^[a-z0-9._-]+$` (chặn mọi đường dẫn thoát thư mục).

## Ghi chú triển khai
- BE phải kiểm `content-type: application/json`, giới hạn body 2 MB.
- Không log nội dung CV/JD ra console (luật cứng của dự án).
- `apps/api` import logic lõi từ package `@local/careerpilot` (cùng mã nguồn với plugin DSH).
