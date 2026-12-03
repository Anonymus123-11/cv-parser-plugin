/**
 * Ghi tệp kết quả ra đĩa, có kiểm soát đường dẫn.
 *
 * Mọi đường dẫn ra đều được kiểm tra nằm trong thư mục đích trước khi ghi, và tên tệp luôn
 * qua bộ lọc ký tự an toàn. Đây là chỗ duy nhất trong lõi được phép chạm vào hệ tệp;
 * các hàm `tailorCv` / `writeApplicationLetter` / `prepareApplication` là hàm thuần.
 */

import { mkdir, writeFile, stat, unlink } from 'node:fs/promises'
import { resolve, join, dirname, sep } from 'node:path'
import { markdownToDocx } from './docx.js'
import { convertDocxToPdf, detectConverter } from './pdf.js'
import { slug } from './text.js'

/** Định dạng xuất được hỗ trợ. */
export const SUPPORTED_FORMATS = ['md', 'docx', 'pdf']

/**
 * @typedef {{ path: string, name: string, docKind: string, lang: string, format: string, bytes: number }} WrittenFile
 * @typedef {{ dir: string, files: WrittenFile[], warnings: string[] }} WriteResult
 */

/**
 * Chuẩn hoá tên tệp: chỉ chữ thường, số, dấu chấm, gạch ngang, gạch dưới.
 * @param {string} name
 */
export function safeFileName(name) {
  const cleaned = String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .toLowerCase()
  return cleaned === '' ? 'document' : cleaned.slice(0, 120)
}

/**
 * Khẳng định `target` nằm trong `base`. Ném lỗi nếu không.
 * @param {string} base
 * @param {string} target
 */
export function assertInside(base, target) {
  const baseResolved = resolve(base)
  const targetResolved = resolve(target)
  if (targetResolved !== baseResolved && !targetResolved.startsWith(`${baseResolved}${sep}`)) {
    throw new Error(`Đường dẫn ra nằm ngoài thư mục cho phép: ${targetResolved}`)
  }
  return targetResolved
}

/**
 * Ghi CV và/hoặc thư ứng tuyển ra đĩa.
 *
 * @param {{
 *   outputDir: string,
 *   applicationId?: string,
 *   documents: { docKind: 'cv'|'letter', lang: string, markdown: string, name?: string }[],
 *   formats?: string[],
 *   pdfTimeoutMs?: number,
 *   signal?: AbortSignal
 * }} input
 * @returns {Promise<WriteResult>}
 */
export async function writeApplicationFiles({ outputDir, applicationId, documents, formats = ['md', 'docx'], pdfTimeoutMs, signal }) {
  const requested = normalizeFormats(formats)
  const root = resolve(String(outputDir ?? './careerpilot-out'))
  const id = slug(applicationId ?? new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'), 'application')
  const dir = join(root, id)
  assertInside(root, dir)
  await mkdir(dir, { recursive: true })

  /** @type {WrittenFile[]} */
  const files = []
  /** @type {string[]} */
  const warnings = []

  for (const document of documents) {
    if (signal?.aborted === true) throw new Error('Tác vụ đã bị huỷ.')
    if (typeof document.markdown !== 'string' || document.markdown.trim() === '') {
      warnings.push(`Bỏ qua tài liệu ${document.docKind}/${document.lang} vì nội dung rỗng.`)
      continue
    }

    const baseName = safeFileName(document.name ?? `${document.docKind}-${document.lang}`)
    const targetPath = join(dir, baseName)
    assertInside(dir, targetPath)

    if (requested.includes('md')) {
      const mdPath = `${targetPath}.md`
      await writeFile(mdPath, document.markdown, 'utf8')
      files.push(await describe(mdPath, document, 'md'))
    }

    let docxPath = null
    if (requested.includes('docx')) {
      docxPath = `${targetPath}.docx`
      await writeFile(docxPath, markdownToDocx(document.markdown))
      files.push(await describe(docxPath, document, 'docx'))
    }

    if (requested.includes('pdf')) {
      // Chromium in trực tiếp từ Markdown → HTML; LibreOffice/Word cần DOCX trung gian.
      const converter = detectConverter()
      let tempDocx = docxPath
      if (tempDocx === null && (converter.kind === 'soffice' || converter.kind === 'word')) {
        tempDocx = `${targetPath}.docx`
        await writeFile(tempDocx, markdownToDocx(document.markdown))
      }

      const result = await convertDocxToPdf({
        docxPath: tempDocx ?? undefined,
        markdown: document.markdown,
        baseName,
        outDir: dir,
        timeoutMs: pdfTimeoutMs,
        signal,
      })
      if (result.pdfPath === null) {
        if (result.warning !== null) warnings.push(`${document.docKind}/${document.lang}: ${result.warning}`)
      } else {
        files.push(await describe(result.pdfPath, document, 'pdf'))
      }
      // DOCX trung gian: xoá khi người dùng không yêu cầu DOCX.
      if (docxPath === null && tempDocx !== null) {
        await unlink(tempDocx).catch(() => {})
      }
    }
  }

  if (files.length === 0) {
    warnings.push('Không có tệp nào được ghi: kiểm tra lại nội dung và định dạng yêu cầu.')
  }

  return { dir, files, warnings: [...new Set(warnings)] }
}

/** Kiểm tra và chuẩn hoá danh sách định dạng. */
function normalizeFormats(formats) {
  if (!Array.isArray(formats) || formats.length === 0) return ['md', 'docx']
  const normalized = []
  for (const format of formats) {
    const value = String(format).toLowerCase().replace(/^\./, '')
    if (!SUPPORTED_FORMATS.includes(value)) {
      throw new Error(`Định dạng không hỗ trợ: ${format}. Chỉ nhận: ${SUPPORTED_FORMATS.join(', ')}.`)
    }
    if (!normalized.includes(value)) normalized.push(value)
  }
  return normalized
}

/** Đọc kích thước tệp và dựng bản mô tả. */
async function describe(path, document, format) {
  let bytes = 0
  try {
    const info = await stat(path)
    bytes = info.size
  } catch {
    bytes = 0
  }
  return {
    path,
    name: path.slice(path.lastIndexOf(sep) + 1),
    docKind: document.docKind,
    lang: document.lang,
    format,
    bytes,
  }
}

/** Thư mục gốc mặc định cho kết quả, tính từ thư mục làm việc hiện tại. */
export function defaultOutputDir() {
  return resolve(process.cwd(), 'careerpilot-out')
}

/** Chuẩn hoá thư mục đích do người dùng truyền vào. */
export function resolveOutputDir(input) {
  const value = typeof input === 'string' && input.trim() !== '' ? input.trim() : defaultOutputDir()
  return resolve(value)
}

/** Thư mục cha của một đường dẫn — dùng cho thông báo lỗi. */
export { dirname }
