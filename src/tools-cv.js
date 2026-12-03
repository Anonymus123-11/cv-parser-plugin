/**
 * Ba tool của Phần 1 (Job Hunter): `parse_cv`, `save_profile`, `get_profile`.
 *
 * Phần 1 chỉ có một việc: biến tệp CV người dùng quăng vào thành **Master CV JSON** và giữ lại được
 * cho các phần sau. Không tìm việc, không tính điểm, không viết thư — những phần đó là Phần 2-7.
 *
 * Mỗi tool là lớp mỏng: kiểm tra đầu vào → gọi lõi thuần → (nếu cần) ghi tệp → trả JSON + bản render
 * tiếng Việt cho model đọc.
 */

import { readFile, stat } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import { extractPdfText, looksLikeReadableText } from './pdf-text.js'
import { extractDocxText } from './docx-text.js'
import { parseMasterCv } from './master-cv.js'
import { saveProfile, getProfile, profilesDir } from './profile-store.js'

const MAX_CV_CHARS = 200000
const MAX_FILE_BYTES = 8 * 1024 * 1024

/** Master CV JSON — đúng 8 khoá, đây là hợp đồng của Phần 1. */
const MASTER_CV_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    contact: {
      type: 'object',
      properties: {
        email: { type: 'string' },
        phone: { type: 'string' },
        location: { type: 'string' },
        links: { type: 'array', items: { type: 'string' } },
      },
      required: ['email', 'phone', 'location', 'links'],
      additionalProperties: false,
    },
    summary: { type: 'string' },
    skills: { type: 'array', items: { type: 'string' } },
    experience: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          title: { type: 'string' },
          period: { type: 'string' },
          bullets: {
            type: 'array',
            items: {
              type: 'object',
              properties: { text: { type: 'string' }, sourceLine: { type: 'integer' } },
              required: ['text', 'sourceLine'],
              additionalProperties: false,
            },
          },
        },
        required: ['name', 'title', 'period', 'bullets'],
        additionalProperties: false,
      },
    },
    education: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          school: { type: 'string' },
          degree: { type: 'string' },
          period: { type: 'string' },
          details: { type: 'array', items: { type: 'string' } },
        },
        required: ['school', 'degree', 'period', 'details'],
        additionalProperties: false,
      },
    },
    projects: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          period: { type: 'string' },
          bullets: {
            type: 'array',
            items: {
              type: 'object',
              properties: { text: { type: 'string' }, sourceLine: { type: 'integer' } },
              required: ['text', 'sourceLine'],
              additionalProperties: false,
            },
          },
        },
        required: ['name', 'period', 'bullets'],
        additionalProperties: false,
      },
    },
  },
  required: ['name', 'contact', 'summary', 'skills', 'experience', 'education', 'projects'],
  additionalProperties: false,
}

const PARSE_CV_OUTPUT = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    tool: { type: 'string' },
    source: { type: 'string' },
    format: { type: 'string' },
    pages: { type: 'integer' },
    masterCv: MASTER_CV_SCHEMA,
    warnings: { type: 'array', items: { type: 'string' } },
    stats: { type: 'object', additionalProperties: true },
  },
  required: ['ok', 'tool', 'source', 'format', 'masterCv', 'warnings', 'stats'],
  additionalProperties: true,
}

const SAVE_PROFILE_OUTPUT = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    tool: { type: 'string' },
    id: { type: 'string' },
    file: { type: 'string' },
    savedAt: { type: 'string' },
    replaced: { type: 'boolean' },
    summary: { type: 'string' },
    warnings: { type: 'array', items: { type: 'string' } },
  },
  required: ['ok', 'tool', 'id', 'file', 'savedAt', 'replaced', 'summary', 'warnings'],
  additionalProperties: true,
}

const GET_PROFILE_OUTPUT = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    tool: { type: 'string' },
    found: { type: 'boolean' },
    id: { type: 'string' },
    savedAt: { type: 'string' },
    label: { type: 'string' },
    sourceFile: { type: 'string' },
    masterCv: { type: 'object', additionalProperties: true },
    available: { type: 'array', items: { type: 'object', additionalProperties: true } },
    summary: { type: 'string' },
    warnings: { type: 'array', items: { type: 'string' } },
  },
  required: ['ok', 'tool', 'found', 'id', 'available', 'summary', 'warnings'],
  additionalProperties: true,
}

/** Chỉ chấp nhận khoá đã khai báo. */
function rejectUnknownKeys(args, allowed) {
  const unknown = Object.keys(args).filter((key) => !allowed.includes(key))
  if (unknown.length > 0) {
    throw new TypeError(`Tham số không hợp lệ: ${unknown.join(', ')}. Cho phép: ${allowed.join(', ')}.`)
  }
}

/** Đoán loại tệp từ đuôi tệp. */
function formatOfPath(path) {
  const ext = extname(path).toLowerCase()
  if (ext === '.pdf') return 'pdf'
  if (ext === '.docx') return 'docx'
  if (ext === '.md' || ext === '.markdown') return 'md'
  if (ext === '.txt') return 'txt'
  return 'unknown'
}

/** Đọc tệp CV (đường dẫn) hoặc dùng thẳng văn bản (cvText). */
async function readCvSource(args, exec) {
  const hasText = typeof args.cvText === 'string' && args.cvText.trim() !== ''
  const hasPath = typeof args.cvPath === 'string' && args.cvPath.trim() !== ''
  if (hasText === hasPath) {
    throw new TypeError('Cần đúng một trong cvText / cvPath (không phải cả hai, không phải không có gì).')
  }

  if (hasText) {
    const text = args.cvText
    if (text.length > MAX_CV_CHARS) throw new Error(`Nội dung CV quá dài: ${text.length} ký tự, tối đa ${MAX_CV_CHARS}.`)
    return { text, format: 'text', source: '(cvText)', pages: 0, warnings: [] }
  }

  const target = resolve(String(args.cvPath))
  let info
  try {
    info = await stat(target)
  } catch {
    throw new Error(`Không tìm thấy tệp CV: ${target}`)
  }
  if (!info.isFile()) throw new Error(`CV phải là một tệp thường: ${target}`)
  if (info.size > MAX_FILE_BYTES) throw new Error(`Tệp CV quá lớn (${info.size} byte, tối đa ${MAX_FILE_BYTES}).`)
  exec.signal?.throwIfAborted?.()

  const buffer = await readFile(target)
  const format = formatOfPath(target)

  if (format === 'pdf') {
    const pdf = extractPdfText(buffer)
    const warnings = [...pdf.warnings]
    if (!looksLikeReadableText(pdf.text)) {
      // CV dạng ảnh quét: không có lớp chữ để đọc, và plugin không có OCR.
      warnings.push('PDF không có lớp chữ đọc được (bản quét ảnh?). Plugin chưa hỗ trợ OCR — hãy xuất lại CV dạng PDF có chữ hoặc DOCX.')
    }
    if (pdf.unmapped > 0) warnings.push(`${pdf.unmapped} ký tự không ánh xạ được qua bảng mã font — có thể thiếu chữ trong kết quả.`)
    return { text: pdf.text, format, source: target, pages: pdf.pages, warnings }
  }

  if (format === 'docx') {
    const docx = extractDocxText(buffer)
    return { text: docx.text, format, source: target, pages: 0, warnings: docx.warnings }
  }

  if (format === 'md' || format === 'txt') {
    const text = buffer.toString('utf8')
    if (text.length > MAX_CV_CHARS) throw new Error(`Nội dung CV quá dài: ${text.length} ký tự, tối đa ${MAX_CV_CHARS}.`)
    return { text, format: format === 'md' ? 'md' : 'text', source: target, pages: 0, warnings: [] }
  }

  // Đuôi tệp lạ: thử đọc như văn bản, nhưng phải là UTF-8 hợp lệ và không có byte NUL.
  const asText = buffer.toString('utf8')
  if (asText.includes('\u0000') || !looksLikeReadableText(asText)) {
    throw new Error(`Không nhận dạng được định dạng CV: ${target}. Hỗ trợ .pdf, .docx, .md, .txt.`)
  }
  return { text: asText, format: 'text', source: target, pages: 0, warnings: [`Không rõ định dạng tệp, đã đọc như văn bản UTF-8: ${target}`] }
}

// ---------------------------------------------------------------------------
// parse_cv
// ---------------------------------------------------------------------------

const PARSE_CV_KEYS = ['cvPath', 'cvText']

export const parseCvTool = {
  name: 'parse_cv',
  description:
    'Đọc CV của ứng viên (.pdf, .docx, .md, .txt) và trả **Master CV JSON** gồm đúng 8 khoá: '
    + 'name, contact{email,phone,location,links}, summary, skills[], experience[], education[], projects[]. '
    + 'Mỗi dòng mô tả giữ nguyên văn bản gốc kèm sourceLine để truy nguyên. Không bịa thêm nội dung: '
    + 'phần không đọc được sẽ nằm trong warnings. Đây là bước đầu của quy trình job hunting — dùng '
    + 'save_profile để lưu lại kết quả cho các bước sau.',
  parameters: {
    type: 'object',
    properties: {
      cvPath: { type: 'string', description: 'Đường dẫn tệp CV trong máy (.pdf, .docx, .md, .txt).' },
      cvText: { type: 'string', description: 'Nội dung CV dạng text/Markdown. Dùng khi không có cvPath.' },
    },
    additionalProperties: false,
  },
  output: { schema: PARSE_CV_OUTPUT, render: renderParseCv },
  async execute(args, exec) {
    const input = args ?? {}
    rejectUnknownKeys(input, PARSE_CV_KEYS)

    const source = await readCvSource(input, exec)
    exec.signal?.throwIfAborted?.()

    if (source.text.trim() === '') {
      throw new Error(`Không trích được chữ nào từ CV (${source.format}). ${source.warnings.join(' ')}`.trim())
    }

    const { master, warnings, stats } = parseMasterCv(source.text)
    exec.signal?.throwIfAborted?.()

    return {
      ok: true,
      tool: 'parse_cv',
      source: source.source,
      format: source.format,
      pages: source.pages,
      masterCv: master,
      warnings: [...source.warnings, ...warnings],
      stats,
    }
  },
}

/** Bản render tiếng Việt cho model đọc. */
function renderParseCv(_args, result) {
  const master = result?.masterCv ?? {}
  const lines = [
    `**parse_cv** — ${result?.source ?? ''} (${result?.format ?? '?'}${result?.pages ? `, ${result.pages} trang` : ''})`,
    '',
    `- Tên: ${master.name === '' ? '(không đọc được)' : master.name}`,
    `- Liên hệ: ${[master.contact?.email, master.contact?.phone, master.contact?.location].filter(Boolean).join(' · ') || '(không đọc được)'}`,
    `- Tóm tắt: ${master.summary === '' ? '(không có)' : `${master.summary.length} ký tự`}`,
    `- Kỹ năng: ${master.skills?.length ?? 0}`,
    `- Kinh nghiệm: ${master.experience?.length ?? 0} mục (${(master.experience ?? []).reduce((total, item) => total + item.bullets.length, 0)} dòng)`,
    `- Học vấn: ${master.education?.length ?? 0} mục`,
    `- Dự án: ${master.projects?.length ?? 0} mục (${(master.projects ?? []).reduce((total, item) => total + item.bullets.length, 0)} dòng)`,
  ]
  const warnings = result?.warnings ?? []
  if (warnings.length > 0) {
    lines.push('', '**Cần lưu ý:**')
    for (const warning of warnings) lines.push(`- ${warning}`)
  }
  lines.push('', 'Bước tiếp theo: `save_profile` để lưu Master CV này lại.')
  return lines.join('\n')
}

// ---------------------------------------------------------------------------
// save_profile
// ---------------------------------------------------------------------------

const SAVE_PROFILE_KEYS = ['masterCv', 'label', 'id', 'sourceFile', 'overwrite']

export const saveProfileTool = {
  name: 'save_profile',
  description:
    'Lưu Master CV JSON (kết quả của parse_cv) vào kho profile trong workspace tại data/profiles/<id>.json, '
    + 'kèm index.json. Bỏ trống id thì id được sinh từ tên ứng viên; trùng id sẵn có thì thêm hậu tố -2, -3… '
    + 'trừ khi overwrite=true. Không truyền được đường dẫn tuỳ ý ra ngoài data/profiles.',
  parameters: {
    type: 'object',
    properties: {
      masterCv: MASTER_CV_SCHEMA,
      label: { type: 'string', description: 'Nhãn dễ nhớ cho profile, ví dụ "CV backend 2026".' },
      id: { type: 'string', description: 'Id profile. Bỏ trống để sinh tự động từ tên.' },
      sourceFile: { type: 'string', description: 'Tệp CV gốc (chỉ để ghi lại nguồn).' },
      overwrite: { type: 'boolean', description: 'Ghi đè nếu id đã tồn tại. Mặc định false.' },
    },
    required: ['masterCv'],
    additionalProperties: false,
  },
  output: { schema: SAVE_PROFILE_OUTPUT, render: renderSaveProfile },
  async execute(args, exec) {
    const input = args ?? {}
    rejectUnknownKeys(input, SAVE_PROFILE_KEYS)
    if (input.masterCv === undefined || input.masterCv === null) throw new TypeError('Thiếu `masterCv` (kết quả của parse_cv).')

    const missing = ['name', 'contact', 'summary', 'skills', 'experience', 'education', 'projects']
      .filter((key) => input.masterCv[key] === undefined)
    if (missing.length > 0) {
      throw new TypeError(`masterCv thiếu khoá bắt buộc: ${missing.join(', ')}. Hãy dùng đúng kết quả của parse_cv.`)
    }

    exec.signal?.throwIfAborted?.()
    const saved = await saveProfile({
      masterCv: input.masterCv,
      label: input.label,
      id: input.id,
      sourceFile: input.sourceFile,
      overwrite: input.overwrite === true,
    })

    return {
      ok: true,
      tool: 'save_profile',
      id: saved.id,
      file: saved.file,
      savedAt: saved.savedAt,
      replaced: saved.replaced,
      summary: `Đã lưu Master CV "${saved.id}" — ${input.masterCv.experience.length} mục kinh nghiệm, `
        + `${input.masterCv.skills.length} kỹ năng.`,
      warnings: [],
    }
  },
}

function renderSaveProfile(_args, result) {
  return [
    `**save_profile** — đã lưu profile \`${result?.id ?? '?'}\``,
    '',
    `- Tệp: ${result?.file ?? ''}`,
    `- Thời điểm: ${result?.savedAt ?? ''}`,
    `- ${result?.replaced === true ? 'Ghi đè profile cũ cùng id.' : 'Tạo profile mới.'}`,
  ].join('\n')
}

// ---------------------------------------------------------------------------
// get_profile
// ---------------------------------------------------------------------------

const GET_PROFILE_KEYS = ['id']

export const getProfileTool = {
  name: 'get_profile',
  description:
    'Đọc lại Master CV đã lưu trong data/profiles. Không truyền id thì lấy profile mới nhất. '
    + 'Trả masterCv (đúng 8 khoá) kèm danh sách `available` các profile đang có. '
    + 'Dùng ở đầu các phiên sau, hoặc khi người dùng nói "CV của tôi" mà không đưa tệp.',
  parameters: {
    type: 'object',
    properties: { id: { type: 'string', description: 'Id profile cần đọc. Bỏ trống để lấy profile mới nhất.' } },
    additionalProperties: false,
  },
  output: { schema: GET_PROFILE_OUTPUT, render: renderGetProfile },
  async execute(args, exec) {
    const input = args ?? {}
    rejectUnknownKeys(input, GET_PROFILE_KEYS)
    exec.signal?.throwIfAborted?.()

    const result = await getProfile({ id: input.id })
    exec.signal?.throwIfAborted?.()

    const warnings = []
    if (!result.found) {
      warnings.push(
        result.available.length === 0
          ? `Chưa có profile nào trong ${profilesDir()}. Hãy chạy parse_cv rồi save_profile trước.`
          : `Không tìm thấy profile "${input.id}". Đang có: ${result.available.map((profile) => profile.id).join(', ')}.`,
      )
    }

    const payload = {
      ok: result.found,
      tool: 'get_profile',
      found: result.found,
      id: result.id,
      savedAt: result.savedAt,
      label: result.label,
      sourceFile: result.sourceFile,
      available: result.available,
      summary: result.found
        ? `Profile "${result.id}" lưu lúc ${result.savedAt}.`
        : `Không có profile nào khớp${input.id ? ` id "${input.id}"` : ''}.`,
      warnings,
    }
    // masterCv chỉ có mặt khi thật sự tìm thấy profile: schema tool không nhận type mảng (`['object','null']`).
    if (result.masterCv !== null) payload.masterCv = result.masterCv
    return payload
  },
}

function renderGetProfile(_args, result) {
  if (result?.found !== true) {
    const lines = [`**get_profile** — ${result?.summary ?? 'không tìm thấy profile'}`, '', '**Cần lưu ý:**']
    for (const warning of result?.warnings ?? []) lines.push(`- ${warning}`)
    return lines.join('\n')
  }
  const master = result.masterCv ?? {}
  return [
    `**get_profile** — \`${result.id}\` (lưu lúc ${result.savedAt}${result.label ? `, nhãn: ${result.label}` : ''})`,
    '',
    `- Tên: ${master.name === '' ? '(trống)' : master.name}`,
    `- Kỹ năng: ${master.skills?.length ?? 0} · Kinh nghiệm: ${master.experience?.length ?? 0} mục · Dự án: ${master.projects?.length ?? 0} mục`,
    `- Các profile đang có: ${(result.available ?? []).map((profile) => profile.id).join(', ') || '(chưa có)'}`,
  ].join('\n')
}

/** Đúng ba tool của Phần 1, đúng thứ tự quy trình. */
export const cvToolDefinitions = [parseCvTool, saveProfileTool, getProfileTool]

export const CV_TOOL_NAMES = cvToolDefinitions.map((tool) => tool.name)
