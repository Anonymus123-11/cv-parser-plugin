/**
 * Ba tool của plugin. Mỗi tool là một lớp mỏng: kiểm tra đầu vào → gọi lõi thuần → ghi tệp nếu
 * được yêu cầu → trả JSON + bản render tiếng Việt cho model đọc.
 *
 * Không có logic nghiệp vụ nào ở đây; mọi tính toán nằm trong lõi dùng chung
 * (`src/index.js`) để agent và web không bao giờ lệch nhau.
 */

import { readFile, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { tailorCv } from './tailor.js'
import { writeApplicationLetter } from './letter.js'
import { prepareApplication } from './prepare.js'
import { writeApplicationFiles, resolveOutputDir } from './files.js'
import { finish } from './tools-render.js'

const MAX_CV_CHARS = 200000
const MAX_JD_CHARS = 40000
const MAX_FILE_BYTES = 2 * 1024 * 1024

/** Khoá chung cho cả ba tool. */
const SOURCE_PROPERTIES = {
  cvText: { type: 'string', description: 'Nội dung CV dạng text/Markdown. Dùng khi không có cvPath.' },
  cvPath: { type: 'string', description: 'Đường dẫn tệp CV (.md hoặc .txt) trong máy.' },
  jdText: { type: 'string', description: 'Nội dung tin tuyển dụng. Dùng khi không có jdPath.' },
  jdPath: { type: 'string', description: 'Đường dẫn tệp JD (.txt hoặc .md).' },
  targetRole: { type: 'string', description: 'Tên vị trí ứng tuyển. Bỏ trống để lấy từ JD.' },
  language: { type: 'string', enum: ['en', 'vi', 'both'], description: 'Ngôn ngữ tài liệu xuất ra. Mặc định both.' },
  outputDir: { type: 'string', description: 'Thư mục ghi kết quả. Mặc định ./careerpilot-out.' },
  format: { type: 'string', enum: ['markdown', 'docx', 'pdf', 'all'], description: 'Định dạng tệp. Mặc định all.' },
}

const LETTER_PROPERTIES = {
  tone: { type: 'string', enum: ['concise', 'warm', 'formal'], description: 'Giọng điệu thư. Mặc định concise.' },
  recipientName: { type: 'string', description: 'Tên người nhận nếu biết.' },
  companyName: { type: 'string', description: 'Tên công ty. Bỏ trống để lấy từ JD.' },
  senderName: { type: 'string', description: 'Tên người gửi. Bỏ trống để lấy từ CV.' },
}

/** Schema đầu ra: đủ để model biết chắc có trường gì, không thừa. */
const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    tool: { type: 'string' },
    summary: { type: 'string' },
    warnings: { type: 'array', items: { type: 'string' } },
    files: {
      type: 'object',
      properties: {
        en: { type: 'array', items: { type: 'string' } },
        vi: { type: 'array', items: { type: 'string' } },
      },
      required: ['en', 'vi'],
      additionalProperties: false,
    },
  },
  required: ['ok', 'tool', 'summary', 'warnings', 'files'],
  additionalProperties: true,
}

export const TOOL_NAMES = ['tailor_cv', 'write_application_letter', 'prepare_application']

const LANGUAGE_ALIASES = { en: ['en'], vi: ['vi'], both: ['en', 'vi'] }

/** Chuyển `format` của tool sang danh sách định dạng ghi tệp. */
function formatsOf(format) {
  switch (format) {
    case undefined:
    case null:
    case '':
    case 'all':
      return ['md', 'docx', 'pdf']
    case 'markdown': return ['md']
    case 'docx': return ['docx']
    case 'pdf': return ['pdf']
    default:
      throw new TypeError(`\`format\` phải là markdown, docx, pdf hoặc all (nhận: ${String(format)}).`)
  }
}

/** Chỉ chấp nhận khoá đã khai báo. */
function rejectUnknownKeys(args, allowed) {
  const unknown = Object.keys(args).filter((key) => !allowed.includes(key))
  if (unknown.length > 0) {
    throw new TypeError(`Tham số không hợp lệ: ${unknown.join(', ')}. Cho phép: ${allowed.join(', ')}.`)
  }
}

/**
 * Lấy CV và JD từ văn bản hoặc từ tệp, kiểm tra độ dài.
 * @param {Record<string, unknown>} args
 * @param {{ signal?: AbortSignal }} exec
 */
async function readSources(args, exec) {
  exec.signal?.throwIfAborted?.()

  const cvText = await resolveSource({
    text: args.cvText,
    path: args.cvPath,
    label: 'CV',
    maxChars: MAX_CV_CHARS,
    signal: exec.signal,
  })
  const jdText = await resolveSource({
    text: args.jdText,
    path: args.jdPath,
    label: 'JD',
    maxChars: MAX_JD_CHARS,
    signal: exec.signal,
  })
  return { cvText, jdText }
}

/**
 * Một nguồn văn bản: đúng một trong hai (text hoặc path).
 */
async function resolveSource({ text, path, label, maxChars, signal }) {
  const hasText = typeof text === 'string' && text.trim() !== ''
  const hasPath = typeof path === 'string' && path.trim() !== ''
  if (hasText === hasPath) {
    throw new TypeError(`Cần đúng một trong ${label === 'CV' ? 'cvText / cvPath' : 'jdText / jdPath'} (không phải cả hai, không phải không có gì).`)
  }

  let value
  if (hasText) {
    value = text
  } else {
    const target = resolve(String(path))
    let info
    try {
      info = await stat(target)
    } catch {
      throw new Error(`Không tìm thấy tệp ${label}: ${target}`)
    }
    if (!info.isFile()) throw new Error(`${label} phải là một tệp thường: ${target}`)
    if (info.size > MAX_FILE_BYTES) throw new Error(`Tệp ${label} quá lớn (${info.size} byte, tối đa ${MAX_FILE_BYTES}).`)
    signal?.throwIfAborted?.()
    value = await readFile(target, 'utf8')
  }

  if (value.trim() === '') throw new Error(`Nội dung ${label} rỗng.`)
  if (value.length > maxChars) throw new Error(`Nội dung ${label} quá dài: ${value.length} ký tự, tối đa ${maxChars}.`)
  return value
}

/** Chọn ngôn ngữ xuất theo `language`. */
function langsOf(language) {
  const key = typeof language === 'string' && language !== '' ? language : 'both'
  const langs = LANGUAGE_ALIASES[key]
  if (langs === undefined) throw new TypeError(`\`language\` phải là en, vi hoặc both (nhận: ${String(language)}).`)
  return langs
}

/**
 * Ghi tài liệu ra đĩa và gom đường dẫn theo ngôn ngữ.
 * @param {{ docs: {docKind: string, lang: string, markdown: string, name: string}[], outputDir: string, format: string, applicationId: string, signal?: AbortSignal }} input
 */
async function persist({ docs, outputDir, format, applicationId, signal }) {
  if (docs.length === 0) return { files: { en: [], vi: [] }, warnings: [], dir: '' }
  const written = await writeApplicationFiles({
    outputDir: resolveOutputDir(outputDir),
    applicationId,
    documents: docs,
    formats: formatsOf(format),
    signal,
  })
  /** @type {{ en: string[], vi: string[] }} */
  const files = { en: [], vi: [] }
  for (const file of written.files) {
    if (file.lang === 'en') files.en.push(file.path)
    else if (file.lang === 'vi') files.vi.push(file.path)
  }
  return { files, warnings: written.warnings, dir: written.dir }
}

/** Dựng danh sách tài liệu cần ghi từ kết quả lõi. */
function docsFrom(result, langs, kinds) {
  const docs = []
  for (const kind of kinds) {
    const group = kind === 'cv' ? result.cv?.documents : result.letter?.documents
    if (group === undefined) continue
    for (const lang of langs) {
      const doc = group[lang]
      if (doc === undefined) continue
      docs.push({ docKind: kind, lang, markdown: doc.markdown, name: `${doc.slug}-${lang}` })
    }
  }
  return docs
}

// ---------------------------------------------------------------------------
// tailor_cv
// ---------------------------------------------------------------------------

const TAILOR_KEYS = [...Object.keys(SOURCE_PROPERTIES), 'maxBulletsPerRole']

export const tailorCvTool = {
  name: 'tailor_cv',
  description:
    'Điều chỉnh CV theo một tin tuyển dụng (JD) mà không bịa thêm kinh nghiệm: đẩy dự án/kinh nghiệm liên quan lên trước, '
    + 'đưa kỹ năng JD cần (mà CV đã có) lên dòng kỹ năng, bỏ bớt dòng ít liên quan, và trả `changes[]` giải thích từng thay đổi. '
    + 'Xuất Markdown + DOCX (+ PDF nếu máy có bộ chuyển đổi), song ngữ Anh/Việt.',
  parameters: {
    type: 'object',
    properties: {
      ...SOURCE_PROPERTIES,
      maxBulletsPerRole: { type: 'integer', description: 'Số dòng mô tả tối đa giữ lại cho mỗi công ty/dự án (2-8, mặc định 5).' },
    },
    additionalProperties: false,
  },
  output: { schema: OUTPUT_SCHEMA, render: finish.renderTailor },
  async execute(args, exec) {
    const input = args ?? {}
    rejectUnknownKeys(input, TAILOR_KEYS)
    const langs = langsOf(input.language)
    formatsOf(input.format)
    const { cvText, jdText } = await readSources(input, exec)
    exec.signal?.throwIfAborted?.()

    const result = tailorCv({
      cvText,
      jdText,
      options: { targetRole: input.targetRole, maxBulletsPerRole: input.maxBulletsPerRole },
    })
    exec.signal?.throwIfAborted?.()

    const written = await persist({
      docs: docsFrom({ cv: result }, langs, ['cv']),
      outputDir: input.outputDir,
      format: input.format,
      applicationId: `cv-${result.documents.en.slug}`,
      signal: exec.signal,
    })

    return finish.tailorPayload({ result, langs, files: written.files, writeWarnings: written.warnings, dir: written.dir })
  },
}

// ---------------------------------------------------------------------------
// write_application_letter
// ---------------------------------------------------------------------------

const LETTER_KEYS = [...Object.keys(SOURCE_PROPERTIES), ...Object.keys(LETTER_PROPERTIES)]

export const writeApplicationLetterTool = {
  name: 'write_application_letter',
  description:
    'Soạn thư ứng tuyển (application letter) song ngữ Anh/Việt từ CV + JD: nêu kỹ năng khớp, '
    + 'dẫn 2-3 thành tích nguyên văn từ CV, nói thẳng khoảng trống còn thiếu, kèm tiêu đề email. '
    + 'Xuất Markdown + DOCX (+ PDF nếu có bộ chuyển đổi).',
  parameters: {
    type: 'object',
    properties: { ...SOURCE_PROPERTIES, ...LETTER_PROPERTIES },
    additionalProperties: false,
  },
  output: { schema: OUTPUT_SCHEMA, render: finish.renderLetter },
  async execute(args, exec) {
    const input = args ?? {}
    rejectUnknownKeys(input, LETTER_KEYS)
    const langs = langsOf(input.language)
    formatsOf(input.format)
    const { cvText, jdText } = await readSources(input, exec)
    exec.signal?.throwIfAborted?.()

    const result = writeApplicationLetter({
      cvText,
      jdText,
      options: {
        targetRole: input.targetRole,
        tone: input.tone,
        recipientName: input.recipientName,
        companyName: input.companyName,
        senderName: input.senderName,
      },
    })
    exec.signal?.throwIfAborted?.()

    const written = await persist({
      docs: docsFrom({ letter: result }, langs, ['letter']),
      outputDir: input.outputDir,
      format: input.format,
      applicationId: `letter-${result.documents.en.slug}`,
      signal: exec.signal,
    })

    return finish.letterPayload({ result, langs, files: written.files, writeWarnings: written.warnings, dir: written.dir })
  },
}

// ---------------------------------------------------------------------------
// prepare_application
// ---------------------------------------------------------------------------

const PREPARE_KEYS = [...Object.keys(SOURCE_PROPERTIES), ...Object.keys(LETTER_PROPERTIES), 'maxBulletsPerRole']

export const prepareApplicationTool = {
  name: 'prepare_application',
  description:
    'Một lần chạy làm cả hai việc: điều chỉnh CV theo JD **và** viết application letter, cùng bộ điểm khớp, '
    + 'cùng danh sách khoảng trống. Dùng khi người dùng muốn trọn bộ hồ sơ cho một tin tuyển dụng. '
    + 'Xuất Markdown + DOCX (+ PDF nếu máy có bộ chuyển đổi), song ngữ Anh/Việt.',
  parameters: {
    type: 'object',
    properties: {
      ...SOURCE_PROPERTIES,
      ...LETTER_PROPERTIES,
      maxBulletsPerRole: { type: 'integer', description: 'Số dòng mô tả tối đa giữ lại cho mỗi công ty/dự án (2-8, mặc định 5).' },
    },
    additionalProperties: false,
  },
  output: { schema: OUTPUT_SCHEMA, render: finish.renderPrepare },
  async execute(args, exec) {
    const input = args ?? {}
    rejectUnknownKeys(input, PREPARE_KEYS)
    const langs = langsOf(input.language)
    formatsOf(input.format)
    const { cvText, jdText } = await readSources(input, exec)
    exec.signal?.throwIfAborted?.()

    const result = prepareApplication({
      cvText,
      jdText,
      options: {
        targetRole: input.targetRole,
        maxBulletsPerRole: input.maxBulletsPerRole,
        tone: input.tone,
        recipientName: input.recipientName,
        companyName: input.companyName,
        senderName: input.senderName,
      },
    })
    exec.signal?.throwIfAborted?.()

    const written = await persist({
      docs: docsFrom(result, langs, ['cv', 'letter']),
      outputDir: input.outputDir,
      format: input.format,
      applicationId: 'application',
      signal: exec.signal,
    })

    return finish.preparePayload({ result, langs, files: written.files, writeWarnings: written.warnings, dir: written.dir })
  },
}

/** Toàn bộ định nghĩa tool, đúng thứ tự đăng ký. */
export const definitions = [tailorCvTool, writeApplicationLetterTool, prepareApplicationTool]
