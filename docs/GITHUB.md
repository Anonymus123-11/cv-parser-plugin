# Đưa CareerPilot lên GitHub bằng GitHub Desktop

Hướng dẫn cho repo local `D:\CareerPilot-plugin`. Không cần dùng dòng lệnh; mọi bước dưới đây là
thao tác trong GitHub Desktop (nhãn nút giữ nguyên tiếng Anh như giao diện).

## 0. Thông tin repo trên GitHub

| Mục | Giá trị |
|---|---|
| Owner | Tài khoản GitHub của bạn |
| Repository name | `careerpilot-plugin` |
| Description gợi ý | `DSH plugin + FE/BE: CV + JD -> CV điều chỉnh theo JD và application letter song ngữ, không bịa kinh nghiệm` |
| Private/Public | Bạn chọn; xem mục 3 về hệ quả giấy phép MIT |
| Khởi tạo README trên GitHub | **Không** — repo đã có [README.md](../README.md) ở máy |

## 1. Trước khi làm: có `.git` sẵn hay chưa

Mở `D:\CareerPilot-plugin` trong File Explorer, bật **View → Show → Hidden items** và tìm thư mục
`.git`.

- **Chưa có `.git`** (trạng thái của repo lúc viết tài liệu này): làm mục 2, GitHub Desktop sẽ tự
  tạo repository.
- **Đã có `.git`** (một agent có thể đã `git init`): bỏ qua phần "create a repository" trong mục 2,
  chỉ cần *Add local repository*. Sau đó kiểm tra:
  - `Current Branch` có phải `main` không; nếu là `master`, xem mục 7.
  - `Repository → Repository settings → Remote`: nếu đã trỏ tới một repo GitHub khác thì sửa URL
    hoặc bấm *Remove remote* rồi publish lại.
  - `History`: nếu đã có commit chứa dữ liệu CV thật, xử lý theo mục 7 trước khi push.

### 1b. Dọn thư mục rác do công cụ tạo ra (quan trọng)

Trong root hiện có các thư mục **không nằm trong `.gitignore`** và không thuộc về dự án:

| Thư mục | Dung lượng đo được |
|---|---|
| `.npm-cache/` | ~139 MB |
| `.corepack/` | ~56 MB |
| `.appdata/`, `.locallow/` | rỗng, nhưng vẫn sẽ vào git |

Chúng là cache của npm/corepack khi chạy `pnpm` trên máy này. Nếu commit, repo phình gần 200 MB, push
rất chậm và có nguy cơ bị từ chối. Trước khi commit, tự thêm vào `.gitignore`:

```gitignore
.npm-cache/
.corepack/
.appdata/
.locallow/
```

(Tài liệu này không sửa `.gitignore` thay bạn.) Nếu đã lỡ commit, xử lý theo mục 7.

## 2. Add local repository và tạo repository

1. GitHub Desktop → **File → Add local repository…**
2. **Choose…** → chọn `D:\CareerPilot-plugin` → **Add repository**.
3. Nếu hiện "This directory does not appear to be a Git repository", bấm liên kết
   **create a repository** ngay dưới thông báo đó.
4. Điền form *Create a new repository*:
   - **Name**: `careerpilot-plugin`
   - **Description**: dùng câu ở mục 0
   - **Local path**: `D:\` (đường dẫn hiển thị phải là `D:\CareerPilot-plugin`; nếu không, sửa
     `Local path` để đúng thư mục hiện có)
   - **Initialize with a README**: **bỏ tick** (đã có README)
   - **Git ignore**: `None` (đã có `.gitignore`)
   - **License**: `None` (thêm LICENSE sau, xem mục 7)
5. **Create repository**. GitHub Desktop chuyển sang tab **Changes** với toàn bộ tệp đang chờ.

## 3. Commit đầu tiên và Publish

1. Tab **Changes**: rà danh sách theo checklist mục 5 trước.
2. **Summary**: `Initial commit: DSH plugin careerpilot + FE/BE scaffold`
3. **Commit to main**.
4. **Publish repository** (thanh trên cùng):
   - **Name**: `careerpilot-plugin`
   - **Description**: như mục 0
   - **Keep this code private**: tick = repo private; bỏ tick = repo public.
   - **Publish repository**.

Hệ quả giấy phép MIT: root [package.json](../package.json) khai `"license": "MIT"`. Nếu để
**public**, người khác được dùng, sửa, dùng thương mại mã này, chỉ cần giữ dòng ghi công — nghĩa là
bạn không còn kiểm soát việc tái sử dụng. Nếu để **private**, chỉ bạn và người được mời thấy.
Lưu ý: hiện repo **chưa có tệp LICENSE**, nên "MIT" mới là khai báo trong `package.json`, chưa
phải văn bản giấy phép đầy đủ.

## 4. Những gì bị bỏ qua và vì sao

Nguồn: [.gitignore](../.gitignore).

| Mục bị ignore | Lý do |
|---|---|
| `node_modules/`, `.pnpm-store/` | Hàng trăm MB, cài lại bằng `pnpm install` |
| `data/runtime/` | Nơi `apps/api` ghi bản export — chứa CV thật của người dùng |
| `careerpilot-out/` | Nơi plugin ghi CV/thư đã điều chỉnh — cũng là dữ liệu cá nhân |
| `.env`, `.env.local`, `.env.*.local` | Khoá API và cấu hình máy; `!.env.example` giữ lại tệp mẫu |
| `examples/output/*.pdf`, `examples/output/*.docx` | Tài liệu sinh ra, không phải nguồn |
| `dist/`, `build/`, `*.tsbuildinfo` | Kết quả build |
| `*.log`, `.vscode/`, `.idea/`, `.DS_Store`, `Thumbs.db` | Nhiễu môi trường |

Nguyên tắc cứng: **dữ liệu CV cá nhân không bao giờ vào git**, kể cả repo private. Repo private vẫn
có thể bị chia sẻ, fork, hoặc vô tình public sau này.

Ba điều `.gitignore` **không** lo giúp bạn, phải tự kiểm:

1. `.npm-cache/`, `.corepack/`, `.appdata/`, `.locallow/` — xem mục 1b.
2. `.pdf`/`.docx` chỉ bị chặn trong `examples/output/`. Một tệp `CV-NguyenVanA.docx` đặt ở chỗ khác
   vẫn **có thể** bị commit.
3. `.env` bị chặn, nhưng bản mẫu `.env.example` (root) và `apps/api/.env.example` **phải** được
   commit — đừng chặn nhầm cả hai.

## 5. Checklist trước khi bấm Push

Mở tab **Changes**, xem từng tệp (bấm vào tên để xem diff):

Được phép có:
- `plugins/careerpilot/**` — mã bundle, `package.json`, `cordis.patch.yml`, `docs/`, `tests/`
- `apps/api/**`, `apps/web/**`, `packages/**` — trừ các tệp bị chặn dưới đây
- `docs/**` — tài liệu
- `README.md`, `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `tsconfig.base.json`
- `.gitignore`, `.env.example` (root) và `apps/api/.env.example`

Tuyệt đối không được có:
- Tệp CV thật của bất kỳ ai (`.md`, `.txt`, `.pdf`, `.docx` chứa thông tin cá nhân)
- `.env` hoặc bất kỳ tệp chứa `DEEPSEEK_API_KEY`
- `node_modules/`, `.pnpm-store/`
- `.npm-cache/`, `.corepack/`, `.appdata/`, `.locallow/`
- `careerpilot-out/`, `data/runtime/`
- Ảnh chụp/PDF có số điện thoại, email, địa chỉ thật

Nếu thấy mục không được phép: bỏ tick tệp đó ở tab Changes (unstage), thêm mẫu vào `.gitignore`,
rồi commit phần `.gitignore` trước. Nếu đã lỡ commit (thấy trong tab **History**) thì xử lý theo
mục 7 trước khi push.

## 6. Sau khi push

**Cài plugin trên máy khác:**
1. `git clone https://github.com/<tài-khoản-của-bạn>/careerpilot-plugin.git`
2. Mở DSH → **Plugins → Add plugin** → trỏ tới thư mục `careerpilot-plugin\plugins\careerpilot`.
3. Bật plugin trong profile. Kiểm tra nhanh sau khi clone: `node --check plugins/careerpilot/index.js`.

**Cập nhật về sau:** trên máy đang sửa, commit rồi **Push origin**. Trên máy kia:
**Fetch origin** → **Pull origin**. Nếu DSH đang chạy, tắt/bật lại plugin (hoặc khởi động lại DSH)
để nạp mã mới — việc nạp lại mã bundle đang chạy **chưa kiểm chứng** trong repo này.

## 7. Xử lý sự cố

**Sai nhánh (đang ở `master` thay vì `main`)**
- Đổi tên nhánh local: menu **Branch → Rename…** (nếu bản GitHub Desktop có mục này), hoặc
  `git branch -m master main` rồi Fetch lại.
- Trên GitHub: **Settings → Branches → Default branch** đổi sang `main`.
- Chuyển nhánh trong Desktop: dropdown **Current Branch**.

**Bị từ chối vì tệp quá lớn**
- GitHub chặn tệp > 100 MB, cảnh báo từ 50 MB. Thủ phạm thường là `node_modules`, `.pnpm-store`,
  PDF/DOCX, tệp DB.
- Chưa push: `git rm --cached <tệp>`, thêm vào `.gitignore`, commit lại.
- Đã push: phải viết lại lịch sử (`git filter-repo` hoặc BFG) rồi force push; xoá tệp ở commit mới
  **không** làm push thành công, vì lịch sử vẫn còn tệp lớn.
- Nếu thật sự cần lưu tệp lớn hợp pháp: dùng Git LFS (cài rồi `git lfs track "<mẫu>"`).

**Lỡ commit một secret**
1. Coi như khoá đó **đã lộ**. Vào trang quản lý khoá của DeepSeek, thu hồi khoá cũ và tạo khoá mới.
2. Đưa giá trị mới vào `.env` local (không commit).
3. Xoá secret khỏi lịch sử bằng `git filter-repo` (hoặc BFG), rồi force push — chỉ làm khi chưa có
   ai clone/fork, vì force push viết lại lịch sử chung.
4. Nếu repo public, giả định bot đã quét được khoá trong vài phút; đổi khoá là bước bắt buộc, xoá
   tệp chỉ là dọn dẹp.

**Thêm LICENSE**
- Trên web GitHub: **Add file → Create new file**, tên `LICENSE`, dán nội dung MIT (năm + tên người
  giữ bản quyền), commit vào `main`. Local chỉ cần **Fetch origin**.
- Hoặc tạo tệp `LICENSE` ở máy rồi commit bằng GitHub Desktop. Nội dung MIT phải khớp với
  `"license": "MIT"` trong [package.json](../package.json).
