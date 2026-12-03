/**
 * Document ingestion: keep the original upload, extract its text, store both.
 *
 * Text extraction is the only place that knows about file formats. PDF goes
 * through `pdf-parse` (v2), DOCX through `mammoth`, everything else is read as
 * UTF-8. Nothing here throws for a single bad file: the failure is reported in
 * that file's result so the other files still land.
 *
 * @module careerpilot-profile/ingest
 */

import fs from 'node:fs/promises'
import path from 'node:path'

/** Extension → extractor kind. Anything else is an unsupported type. */
export const SUPPORTED = new Map([
  ['.pdf', 'pdf'],
  ['.docx', 'docx'],
  ['.txt', 'text'],
  ['.md', 'text'],
  ['.tex', 'text'],
])

export const TRUNCATED_MARK = '…[truncated]'

/**
 * Collapse runs of blank lines and normalize line endings.
 *
 * @param {string} text
 * @returns {string}
 */
export function normalizeText(text) {
  return String(text)
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
export function cutText(text, max) {
  if (!Number.isFinite(max) || max <= 0 || text.length <= max) return text
  return text.slice(0, max) + TRUNCATED_MARK
}

/**
 * First free name for `wanted` among `taken`, inserting `-2`, `-3`, … before the
 * extension.
 *
 * @param {Set<string>} taken
 * @param {string} wanted
 * @returns {string}
 */
export function uniqueName(taken, wanted) {
  if (!taken.has(wanted)) return wanted
  const ext = path.extname(wanted)
  const stem = wanted.slice(0, wanted.length - ext.length)
  for (let n = 2; ; n += 1) {
    const candidate = `${stem}-${n}${ext}`
    if (!taken.has(candidate)) return candidate
  }
}

/**
 * @param {Buffer | Uint8Array} buffer
 * @returns {Promise<string>}
 */
async function extractPdf(buffer) {
  const { PDFParse } = await import('pdf-parse')
  const parser = new PDFParse({ data: new Uint8Array(buffer) })
  try {
    const result = await parser.getText()
    return result.text ?? ''
  } finally {
    await parser.destroy().catch(() => {})
  }
}

/**
 * @param {Buffer | Uint8Array} buffer
 * @returns {Promise<string>}
 */
async function extractDocx(buffer) {
  const imported = await import('mammoth')
  const mammoth = imported.default ?? imported
  const result = await mammoth.extractRawText({ buffer: Buffer.from(buffer) })
  return result.value ?? ''
}

/**
 * @param {'pdf' | 'docx' | 'text'} kind
 * @param {Buffer} buffer
 * @returns {Promise<string>}
 */
export async function extractText(kind, buffer) {
  if (kind === 'pdf') return extractPdf(buffer)
  if (kind === 'docx') return extractDocx(buffer)
  return buffer.toString('utf8')
}

/**
 * Ingest one path.
 *
 * @param {object} options
 * @param {string} options.paths resolved absolute paths are used as given
 * @param {string} options.workspaceRoot used for relative paths
 * @param {{ abs: (rel: string) => string, writeBytes: Function, writeText: Function, list: Function }} store
 * @param {number} options.maxFileMb
 * @param {number} options.maxReturnChars
 * @returns {Promise<{ file: string, chars: number, text: string, error: string | null }>}
 */
async function ingestOne(target, { workspaceRoot, store, maxFileMb, maxReturnChars }) {
  const absolute = path.isAbsolute(target) ? target : path.resolve(workspaceRoot, target)

  let stat
  try {
    stat = await fs.stat(absolute)
  } catch {
    return { file: target, chars: 0, text: '', error: 'not found' }
  }
  if (!stat.isFile()) return { file: target, chars: 0, text: '', error: 'not a file' }
  if (stat.size > maxFileMb * 1024 * 1024) {
    return { file: target, chars: 0, text: '', error: 'too large' }
  }

  const extension = path.extname(absolute).toLowerCase()
  const kind = SUPPORTED.get(extension)
  if (!kind) return { file: target, chars: 0, text: '', error: 'unsupported type' }

  const buffer = await fs.readFile(absolute)
  const taken = new Set(await store.list('uploads'))
  const stored = uniqueName(taken, path.basename(absolute))
  const storedPath = `uploads/${stored}`
  await store.writeBytes(storedPath, buffer)

  let extracted
  try {
    extracted = await extractText(kind, buffer)
  } catch (e) {
    return { file: storedPath, chars: 0, text: '', error: `${kind}: ${e.message}` }
  }

  const normalized = normalizeText(extracted)
  await store.writeText(`${storedPath}.txt`, normalized)
  return {
    file: storedPath,
    chars: normalized.length,
    text: cutText(normalized, maxReturnChars),
    error: null,
  }
}

/**
 * Ingest every path, one result each. A bad file never fails the batch.
 *
 * @param {object} options
 * @param {string[]} options.paths
 * @param {string} options.workspaceRoot
 * @param {{ abs: Function, writeBytes: Function, writeText: Function, list: Function }} options.store
 * @param {number} [options.maxFileMb]
 * @param {number} [options.maxReturnChars]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<Array<{ file: string, chars: number, text: string, error: string | null }>>}
 */
export async function ingestPaths({
  paths,
  workspaceRoot,
  store,
  maxFileMb = 10,
  maxReturnChars = 60000,
  signal,
}) {
  const results = []
  for (const target of paths) {
    if (signal?.throwIfAborted) signal.throwIfAborted()
    results.push(await ingestOne(target, { workspaceRoot, store, maxFileMb, maxReturnChars }))
  }
  return results
}
