/**
 * Ghép hai việc thành một lần chạy: điều chỉnh CV + viết thư ứng tuyển.
 *
 * Hàm này **thuần** — không đọc/ghi tệp, không gọi mạng. `files` luôn rỗng ở đây; lớp tool
 * (hoặc BE) mới là nơi ghi tệp và điền đường dẫn vào kết quả.
 */

import { tailorCv } from './tailor.js'
import { writeApplicationLetter } from './letter.js'

/**
 * @typedef {{
 *   cv: import('./tailor.js').TailorResult,
 *   letter: import('./letter.js').LetterResult,
 *   files: { en: string[], vi: string[] },
 *   summary: string,
 *   warnings: string[]
 * }} PrepareResult
 */

/**
 * @param {{ cvText: string, jdText: string, options?: Record<string, unknown> }} input
 * @returns {PrepareResult}
 */
export function prepareApplication({ cvText, jdText, options = {} }) {
  assertText(cvText, 'cvText')
  assertText(jdText, 'jdText')

  const shared = {
    targetRole: options.targetRole,
    maxBulletsPerRole: options.maxBulletsPerRole,
  }

  const cv = tailorCv({ cvText, jdText, options: shared })
  const letter = writeApplicationLetter({
    cvText,
    jdText,
    options: {
      targetRole: options.targetRole,
      tone: options.tone,
      recipientName: options.recipientName,
      companyName: options.companyName,
      senderName: options.senderName,
    },
  })

  const delta = cv.score.after - cv.score.before
  const deltaText = delta === 0 ? 'không đổi' : delta > 0 ? `+${delta}` : `${delta}`
  const summary = [
    `Vị trí: ${cv.jd.role === '' ? '(JD không nêu rõ)' : cv.jd.role}`,
    `Điểm khớp: ${cv.score.before} → ${cv.score.after} (${deltaText})`,
    `Kỹ năng khớp: ${cv.matchedSkills.length === 0 ? 'không có' : cv.matchedSkills.join(', ')}`,
    `Kỹ năng thiếu: ${cv.missingSkills.length === 0 ? 'không có' : cv.missingSkills.join(', ')}`,
    `Thay đổi: ${cv.changes.length}`,
  ].join('\n')

  return {
    cv,
    letter,
    files: { en: [], vi: [] },
    summary,
    warnings: [...new Set([...cv.warnings, ...letter.warnings])],
  }
}

/** Kiểm tra đầu vào tối thiểu, lỗi nêu rõ tham số. */
function assertText(value, name) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`\`${name}\` phải là chuỗi không rỗng.`)
  }
}
