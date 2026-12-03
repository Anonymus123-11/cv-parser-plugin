# @careerpilot/web — giao diện CareerPilot

Frontend cho plugin `@local/careerpilot`: dán CV + JD, bấm một nút để nhận **CV đã tối ưu theo JD** và **thư ứng tuyển**, mỗi thứ bằng **tiếng Anh và tiếng Việt**, kèm bảng giải thích *vì sao* CV được sắp lại và nút tải Markdown / DOCX / PDF.

React 18 + Vite + TypeScript. Không Tailwind, không component library — CSS thuần trong một stylesheet duy nhất với token OKLCH.

## Chạy

Từ thư mục gốc monorepo:

```powershell
pnpm install                                   # cài dependency cho toàn workspace
pnpm --filter @careerpilot/web dev             # http://localhost:5173
pnpm --filter @careerpilot/web build           # typecheck + vite build → apps/web/dist
pnpm --filter @careerpilot/web typecheck       # chỉ tsc --noEmit
```

Cần API ở `http://localhost:4000` (`pnpm dev:api`). Dev server proxy mọi request `/api` sang đó (`vite.config.ts`, hằng `API_TARGET`). Nếu API chưa chạy, giao diện vẫn mở được và hiện banner “Chưa kết nối được API cục bộ”; mọi nút cần API sẽ báo lỗi rõ ràng thay vì treo.

## API mà giao diện dùng

Theo [docs/API.md](../../docs/API.md):

| Gọi | Khi nào | Dùng để |
| --- | --- | --- |
| `GET /api/health` | lúc mở trang | chip trạng thái + phát hiện `ai.mock` |
| `POST /api/analyze` | nút “Phân tích nhanh” | hồ sơ JD, điểm ATS trước → sau, kỹ năng khớp/thiếu, gap |
| `POST /api/agent` | nút “Tạo CV + thư” | `cv`, `letter`, `changes[]`, `warnings[]`, `mode` |
| `POST /api/export` | nút “Xuất và tải tệp” | ghi tệp ra đĩa, trả `dir` + `files[]` |
| `GET /api/export/:applicationId/:filename` | link trong danh sách tệp | tải từng tệp |

Mọi response đều được đọc theo kiểu “thiếu field thì chịu được”: type trong `src/api/types.ts` để optional, component tự có trạng thái rỗng. Lỗi API (`BAD_REQUEST`, `NOT_FOUND`, `AI_UNAVAILABLE`, `INTERNAL`) và lỗi mạng (`NETWORK`) được map sang thông điệp tiếng Việt trong `src/api/client.ts`.

## Sự thật về chế độ mock

Nếu `GET /api/health` trả `ai.mock = true` hoặc `POST /api/agent` trả `mode = "mock"`, giao diện hiện banner màu hổ phách: **“Chế độ mock — không có lệnh gọi AI nào được thực hiện”**, và chip trên header đổi sang “API trực tuyến · chế độ mock”. Kết quả mock không bao giờ được trình bày như do AI tạo.

## Cấu trúc

```
apps/web
├── index.html               # lang="vi", favicon SVG inline
├── vite.config.ts           # cổng 5173, proxy /api → :4000
├── tsconfig.json            # extends tsconfig.base.json, strict
├── src
│   ├── main.tsx             # mount React
│   ├── App.tsx              # state machine: health, analyze, generate, export
│   ├── styles.css           # toàn bộ token + component (OKLCH, không hex)
│   ├── api
│   │   ├── types.ts         # type của hợp đồng API
│   │   └── client.ts        # fetch wrapper + ApiError + thông điệp lỗi
│   ├── lib
│   │   ├── markdown.tsx     # parser Markdown → React element (không innerHTML)
│   │   ├── format.ts        # số liệu, tên tệp an toàn, applicationId
│   │   └── insight.ts       # gộp analyze/agent, gom warnings, dựng danh sách tài liệu
│   └── components
│       ├── InputPanel.tsx    # CV, JD, ngôn ngữ, vị trí, giọng văn, công ty, người nhận
│       ├── AnalysisPanel.tsx # hồ sơ JD, điểm ATS, khớp/thiếu, gap
│       ├── ResultsPanel.tsx  # tab CV / Thư, tab EN / VI, copy clipboard
│       ├── ChangesPanel.tsx  # changes[]: chỗ sửa, lý do, dẫn chứng
│       ├── ExportPanel.tsx   # chọn định dạng, gọi /api/export, link tải
│       ├── Notices.tsx       # banner mock, cảnh báo, lỗi
│       ├── TabList.tsx       # tablist có điều hướng bàn phím
│       └── Icons.tsx         # icon SVG inline
├── tests/smoke-render.mjs   # smoke render bằng react-dom/server
├── PRODUCT.md               # người dùng, mục tiêu, tiêu chí
└── DESIGN.md                # hệ hình ảnh rút ra từ code
```

## Kiểm chứng đã chạy

```powershell
# 1) Typecheck (tsc --noEmit, strict) → exit 0
node <toolchain>\node24\node.exe apps\web\node_modules\typescript\bin\tsc --noEmit -p apps\web\tsconfig.json

# 2) Smoke render (không cần esbuild, chạy trong tiến trình)
node <toolchain>\node24\node.exe apps\web\node_modules\typescript\bin\tsc -p apps\web\tsconfig.json `
  --noEmit false --outDir apps\web\.smoke-out --sourceMap false --declaration false
node apps\web\tests\smoke-render.mjs      # 22/22 checks passed
```

`vite build` **chưa chạy được trong sandbox của agent này**: esbuild cần spawn tiến trình con và bị chặn (`Error: spawn EPERM` tại `node_modules/esbuild/lib/main.js`). Trên máy có quyền bình thường, `pnpm --filter @careerpilot/web build` sẽ chạy `tsc --noEmit && vite build`; bước typecheck đã xác nhận đạt.

## Ghi chú

- Nháp CV/JD được lưu vào `localStorage` (`careerpilot.draft.v1`) để không mất khi refresh; nút “Xoá nháp” xoá cả nội dung lẫn bản lưu. Không có gì rời khỏi máy ngoài request tới API cục bộ.
- Chỉ có giao diện sáng (`color-scheme: light`); nền tối chưa làm.
- Ngôn ngữ giao diện là tiếng Việt; thuật ngữ giữ nguyên tiếng Anh: CV, JD, ATS, Markdown, DOCX, PDF.
- PDF phụ thuộc khả năng chuyển đổi của backend; thiếu bộ chuyển đổi thì API trả `warnings[]` và giao diện hiện cảnh báo thay vì im lặng.
