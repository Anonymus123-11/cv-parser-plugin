/**
 * API lõi dùng chung — nguồn sự thật duy nhất cho plugin DSH, BE (Express) và FE (React).
 *
 * Ba bề mặt, một lõi: plugin, API và UI đều gọi đúng những hàm dưới đây, nên kết quả ở
 * agent và trên web không bao giờ lệch nhau.
 *
 * Nhóm thuần (không I/O, không mạng): parseJd, parseCv, scoreCvAgainstJd,
 * tailorCv, writeApplicationLetter, prepareApplication.
 * Nhóm ghi tệp: writeApplicationFiles, markdownToDocx, convertDocxToPdf.
 *
 * @see ../../docs/CONTRACT.md
 */

export { parseJd } from './jd-parse.js'
export { parseCv, cvFullText, flattenBullets, sectionKind } from './cv-parse.js'
export { scoreCvAgainstJd, scoreMarkdownAgainstJd, scoreDocument, PRIORITY_LINES } from './score.js'
export { tailorCv, detectCvYears, KNOWN_SKILLS, DEFAULT_MAX_BULLETS } from './tailor.js'
export { writeApplicationLetter, detectCvLanguage } from './letter.js'
export { prepareApplication } from './prepare.js'

export {
  writeApplicationFiles,
  safeFileName,
  assertInside,
  defaultOutputDir,
  resolveOutputDir,
  SUPPORTED_FORMATS,
} from './files.js'
export { markdownToDocx, markdownToDocumentXml, buildStoredZip } from './docx.js'
export { convertDocxToPdf, detectConverter } from './pdf.js'

export { SKILLS, ROLE_FAMILIES, normalize, skillPresent } from './skills.js'
export { LANGS, SECTION_LABELS, joinList, displaySkill } from './labels.js'
export { definitions, TOOL_NAMES } from './tools.js'

/** Phiên bản lõi, hiển thị trong `/api/health`. */
export const VERSION = '0.1.0'
