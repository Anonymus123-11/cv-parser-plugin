# careerpilot-profile

Host plugin (P2) của **CareerPilot AI**: tiếp nhận CV và tài liệu, rút ra các **fact có nguồn**, rồi dựng và xác nhận **profile** mà các plugin khác (jobs, cv, review) dùng. Đúng đặc tả §6.2 + §11.1 của tài liệu CareerPilot.

Package `@careerpilot/profile` · plugin id `careerpilot-profile` · `inject: ['tools', 'skills']` · không gọi LLM, không gọi tool của plugin khác.

## Plugin này thêm gì

10 tool (đều deterministic, chỉ đọc/ghi trong `careerpilot/`):

| Tool | Việc |
| --- | --- |
| `profile_ingest({ paths })` | Copy file gốc vào `uploads/<tên>`, trích text, ghi `uploads/<tên>.txt`, trả `[{ file, chars, text, error }]`. PDF qua `pdf-parse`, DOCX qua `mammoth`, TXT/MD/TEX đọc thẳng. File > 10 MB hoặc sai loại → `error` cho riêng file đó, không làm hỏng cả lô. |
| `facts_add({ facts, source })` | Thêm fact kèm id mới. `source === "user"` → `confirmed`, còn lại `pending`. |
| `facts_list({ type?, status? })` | Liệt kê fact đã sắp theo loại. |
| `facts_update({ id, patch })` | Sửa một fact. |
| `facts_delete({ id })` | Xoá một fact, đồng thời gỡ con trỏ trùng lặp trỏ vào nó. |
| `facts_merge({ keepId, dropId })` | Gộp 2 fact trùng: xoá `dropId`, chuyển mọi `possibleDuplicateOf` (và `factIds` trong profile) sang `keepId`. |
| `profile_get()` | Đọc `profile.json` (`null` nếu chưa có). |
| `profile_save({ data })` | Lưu profile. Chưa xác nhận → ghi đè cùng version; đã xác nhận → `version + 1`, chưa xác nhận. Fact id lạ → `UNKNOWN_FACT`. |
| `profile_confirm()` | Đóng dấu `confirmedAt` và chuyển mọi fact `pending` → `confirmed`. |
| `profile_status()` | `{ hasProfile, confirmed, version, factCount, pendingFactCount, uploads }`. |

2 skill (`skills/<name>/SKILL.md`, front matter `name` + `description`):

- `cp-fact-extractor` — §7.1: đọc **một** tài liệu đã ingest, trả fact nhỏ có nguồn, kết thúc bằng `facts_add`.
- `cp-profile-builder` — §7.2: dựng ProfileData từ fact, kết thúc bằng `profile_save`.

## Dữ liệu plugin sở hữu

```
<workspaceRoot>/careerpilot/
  uploads/            # file gốc + <tên>.txt đã trích
  facts.json          # Fact[]
  profile.json        # { version, confirmedAt, data }
```

Mọi đường dẫn đều đi qua `store.abs()` nên không thể ghi ra ngoài `careerpilot/`. Mọi lần ghi là atomic: ghi file tạm cạnh đích rồi `rename` đè lên.

## Cấu hình

`cordis.patch.yml` chèn row `careerpilot-profile` với:

| Khoá | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `workspaceRoot` | `null` | `null` = thư mục làm việc của phiên chat (`exec.agent.session.header.cwd`), fallback `process.cwd()`. |
| `maxFileMb` | `10` | File lớn hơn bị từ chối với `error: "too large"`. |
| `maxReturnChars` | `60000` | `text` trả về bị cắt, thêm `…[truncated]`; `chars` vẫn là độ dài thật. |

Đặt `workspaceRoot` tuyệt đối khi muốn mọi phiên dùng chung một thư mục dữ liệu.

## Cách test

**1. Unit test** (không cần mạng, mỗi test dùng một thư mục tạm riêng):

```powershell
npm install
node --test test
```

20 test: đăng ký đủ 10 tool + 2 skill, contract `render()` trả mảng content block, **mọi schema (parameters + output) nằm trong tập JSON Schema mà runtime chấp nhận** (không `type` dạng mảng, `additionalProperties` chỉ boolean), `profile_get` nhận cả profile lẫn `null`, ingest TXT/MD, file lạc/thiếu/quá lớn, trùng tên → `name-2.txt`, `facts_add` (user → confirmed / file → pending), `facts_list`, `facts_update`, `facts_delete`, `facts_merge` (trỏ lại duplicate + `factIds` trong profile), `profile_save` chặn fact id lạ (`UNKNOWN_FACT`) và không ghi file, chuỗi save → confirm → save ra version 2, `profile_confirm` khi chưa có profile (`NOT_FOUND`), `profile_status`, `INVALID_ARGS`, tham số lồng nhau dạng JSON string, và guard chống ghi ra ngoài `careerpilot/`.

PDF/DOCX không nằm trong suite vì cần fixture nhị phân; đã thử tay với một CV PDF thật (3 trang → 4107 ký tự) và một DOCX có text (83 ký tự), cả hai `error: null`.

**2. Test trong DSH** (theo §9.4): thêm bundle vào profile `careerpilot`, mở chat, rồi:

- Gọi từng tool bằng lời: "gọi `profile_status`", "gọi `facts_list`".
- Chạy `cp-fact-extractor` trên ít nhất 2 tài liệu thật, `cp-profile-builder` một lần, kiểm tra không có fact bịa.
- Luồng đầy đủ của màn S1: ingest 2 CV + 1 tài liệu dự án → gộp 1 cặp trùng → Build → Confirm.

## Ghi chú kỹ thuật (khác biệt so với §11.0)

- `@deepseek-ai/dsh-tools` và `@deepseek-ai/dsh-error` **không resolve được** từ một bundle đã cài trong profile của DSH 0.2.2-rc.5 (package nằm trong `app.asar`; bản trên npm registry chỉ có `0.0.1-rc.1`). Vì vậy tool được khai báo bằng object thuần mà `ctx.tools.register` nhận — đúng cách mọi plugin đang chạy trong profile này làm — và `lib/errors.js` thử `import('@deepseek-ai/dsh-error')` trước, fallback về class cùng contract (`message` + `code`).
- `parameters` và `output.schema` phải nằm trong **tập JSON Schema con** của runtime (`type/oneOf/properties/required/additionalProperties/items/enum/const` + `description/title/default/examples`; `type` là **một** chuỗi, không có mảng type; `additionalProperties` chỉ boolean; `oneOf` ≥ 2 nhánh và không đứng cạnh các keyword ràng buộc). Bản `0.1.1` sửa lỗi `schema.type must be a single type string (type arrays are not supported)`: `profile_get` khai báo `oneOf: [{ type: 'object' }, { type: 'null' }]` thay cho `type: ['object', 'null']`. Có test chặn tái phát.
- Tham số lồng nhau phức tạp (`facts`, `data`, `patch`) được zod validate lại trong `execute`, và chấp nhận cả dạng JSON string để phòng runtime từ chối schema lồng.
- `defineTool` của runtime chỉ bọc lại một registry-ready definition, nên bỏ qua nó không đổi hành vi.
