import { mkdir, writeFile } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import { shortMessage } from '../errors.js'
import type { CoreModule, ExportFile, ExportResponse, OutputFormat } from '../types.js'
import { assertSafeSegment, isInsideDirectory, resolveExportDir } from './paths.js'
import { findCoreRenderer, type DocumentRenderer, type RenderKind } from './renderers.js'

/**
 * Writes the exported artefacts under `data/runtime/exports/<applicationId>/`.
 *
 * Two writers, in order of preference:
 *  1. the shared core's `writeApplicationFiles()` when the package exposes it
 *     (one source of truth for naming, DOCX generation and PDF conversion);
 *  2. a local writer, used when the core is a stub or does not ship the writer.
 *
 * In both cases Markdown is always produced (it is the canonical artefact and
 * what the download route serves), and every requested format that could not be
 * produced is reported in `warnings` — never skipped silently.
 */

export type ExportDocumentInput = {
  name: string
  markdown: string
}

export type ExportRequest = {
  exportsRoot: string
  applicationId: string
  format: OutputFormat
  documents: ExportDocumentInput[]
  core: CoreModule | null
}

const FORMAT_EXTENSIONS: Record<RenderKind, string> = { docx: 'docx', pdf: 'pdf' }

/** Markdown is always requested so the canonical artefact always exists. */
const CORE_FORMATS: Record<OutputFormat, string[]> = {
  markdown: ['md'],
  docx: ['md', 'docx'],
  pdf: ['md', 'pdf'],
  all: ['md', 'docx', 'pdf'],
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function docKindOf(name: string): 'cv' | 'letter' {
  return /letter|thu-ung-tuyen|cover/.test(name) ? 'letter' : 'cv'
}

function langOf(name: string): string {
  if (/(^|-)vi($|-)/.test(name)) return 'vi'
  if (/(^|-)en($|-)/.test(name)) return 'en'
  return 'vi'
}

/** Delegates to the core writer; returns `null` when the core does not offer one. */
async function writeWithCore(request: ExportRequest, dir: string, warnings: string[]): Promise<ExportFile[] | null> {
  const writer = request.core?.['writeApplicationFiles']
  if (typeof writer !== 'function') return null

  const payload = {
    outputDir: request.exportsRoot,
    applicationId: request.applicationId,
    documents: request.documents.map((document) => ({
      docKind: docKindOf(document.name),
      lang: langOf(document.name),
      markdown: document.markdown,
      name: document.name,
    })),
    formats: CORE_FORMATS[request.format],
  }

  let written: unknown
  try {
    written = await (writer as (input: unknown) => unknown).call(request.core, payload)
  } catch (error) {
    warnings.push(
      `CORE_WRITER_FAILED: @local/careerpilot/core writeApplicationFiles failed (${shortMessage(error, 160)}); `
      + 'the API wrote the files itself.',
    )
    return null
  }

  if (!isRecord(written) || !Array.isArray(written['files'])) return null

  if (Array.isArray(written['warnings'])) {
    for (const warning of written['warnings']) {
      if (typeof warning === 'string' && warning.trim().length > 0) warnings.push(warning)
    }
  }

  const files: ExportFile[] = []
  for (const entry of written['files']) {
    if (!isRecord(entry)) continue
    const path = typeof entry['path'] === 'string' ? entry['path'] : ''
    if (path.length === 0) continue
    // The download route is bound to this directory: refuse anything outside it.
    if (!isInsideDirectory(dir, resolve(path))) {
      warnings.push(`CORE_WRITER_OUTSIDE_DIR: the core reported "${basename(path)}" outside the export directory; it was ignored.`)
      continue
    }
    files.push({
      name: typeof entry['name'] === 'string' && entry['name'].length > 0 ? entry['name'] : basename(path),
      path,
      bytes: typeof entry['bytes'] === 'number' && Number.isFinite(entry['bytes']) ? entry['bytes'] : 0,
    })
  }
  return files.length > 0 ? files : null
}

async function writeEntry(path: string, content: Buffer | string): Promise<ExportFile> {
  const buffer = typeof content === 'string' ? Buffer.from(content, 'utf8') : content
  await writeFile(path, buffer)
  return { name: basename(path), path, bytes: buffer.byteLength }
}

async function renderAndWrite(
  kind: RenderKind,
  dir: string,
  document: ExportDocumentInput,
  renderer: DocumentRenderer,
  warnings: string[],
): Promise<ExportFile | null> {
  try {
    const buffer = await renderer(document.markdown, { title: document.name })
    if (!buffer) {
      warnings.push(`${kind.toUpperCase()}_NOT_PRODUCED: the core exporter returned no data for "${document.name}"; Markdown was written instead.`)
      return null
    }
    return await writeEntry(join(dir, `${document.name}.${FORMAT_EXTENSIONS[kind]}`), buffer)
  } catch (error) {
    warnings.push(`${kind.toUpperCase()}_FAILED: exporting "${document.name}" failed (${shortMessage(error, 160)}); Markdown was written instead.`)
    return null
  }
}

/** Local writer: Markdown plus any format the core exposes a renderer for. */
async function writeLocally(request: ExportRequest, dir: string, warnings: string[]): Promise<ExportFile[]> {
  const wantsDocx = request.format === 'docx' || request.format === 'all'
  const wantsPdf = request.format === 'pdf' || request.format === 'all'
  const docxRenderer = wantsDocx ? findCoreRenderer(request.core, 'docx') : null
  const pdfRenderer = wantsPdf ? findCoreRenderer(request.core, 'pdf') : null

  const files: ExportFile[] = []
  for (const document of request.documents) {
    files.push(await writeEntry(join(dir, `${document.name}.md`), document.markdown))
    if (docxRenderer) {
      const written = await renderAndWrite('docx', dir, document, docxRenderer, warnings)
      if (written) files.push(written)
    }
    if (pdfRenderer) {
      const written = await renderAndWrite('pdf', dir, document, pdfRenderer, warnings)
      if (written) files.push(written)
    }
  }
  return files
}

export async function exportDocuments(request: ExportRequest): Promise<ExportResponse> {
  const dir = resolveExportDir(request.exportsRoot, request.applicationId)
  const names = request.documents.map((document) => assertSafeSegment(document.name, 'documents[].name'))
  await mkdir(dir, { recursive: true })

  const warnings: string[] = []
  let files = await writeWithCore(request, dir, warnings)
  if (files === null) files = await writeLocally(request, dir, warnings)

  // Independent check: a requested format that produced no file is always reported.
  const extensions = new Set(files.map((file) => extname(file.name).toLowerCase()))
  const wantsDocx = request.format === 'docx' || request.format === 'all'
  const wantsPdf = request.format === 'pdf' || request.format === 'all'
  if (wantsDocx && !extensions.has('.docx') && !warnings.some((warning) => /docx/i.test(warning))) {
    warnings.push(`DOCX_NOT_PRODUCED: no DOCX file was produced for: ${names.join(', ')}. Markdown was written instead.`)
  }
  if (wantsPdf && !extensions.has('.pdf') && !warnings.some((warning) => /pdf/i.test(warning))) {
    warnings.push(`PDF_NOT_PRODUCED: no PDF file was produced for: ${names.join(', ')}. Markdown was written instead.`)
  }
  if (!extensions.has('.md')) {
    warnings.push('MARKDOWN_MISSING: the canonical Markdown file was not produced for this export.')
  }

  return { dir, files, warnings: [...new Set(warnings)] }
}
