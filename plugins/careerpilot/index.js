import { cvToolDefinitions } from './src/tools-cv.js'

export const name = 'careerpilot'
export const inject = ['tools']

/**
 * Plugin CareerPilot — **Phần 1: xử lý CV** của quy trình Job Hunter.
 *
 * Đăng ký đúng ba tool: `parse_cv` (đọc CV → Master CV JSON), `save_profile` (lưu vào
 * `data/profiles/`), `get_profile` (đọc lại). Các phần 2-7 (tìm việc, chấm điểm, viết thư, nộp hồ sơ)
 * chưa được bật — xem `docs/JOB-HUNTER-TOOLS.md`.
 */
export function apply(ctx) {
  for (const definition of cvToolDefinitions) ctx.tools.register(definition)
}
