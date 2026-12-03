import type { CoreModule } from '../types.js'

/**
 * Probes the shared core package for DOCX/PDF exporters.
 *
 * The contract only promises exporters "when available" (§6), so this is a
 * capability probe, not a hard dependency. When nothing is found the caller
 * writes Markdown and records a warning — a requested format is never silently
 * skipped.
 */

export type RenderKind = 'docx' | 'pdf'

export type DocumentRenderer = (markdown: string, meta: { title: string }) => Promise<Buffer | null>

const NAMESPACES = ['exporters', 'renderers', 'documents', 'formats'] as const
const NAMESPACE_METHODS = ['render', 'toBuffer', 'write', 'generate', 'create', 'convert'] as const

const NAME_CANDIDATES: Record<RenderKind, readonly string[]> = {
  docx: ['renderDocx', 'docxFromMarkdown', 'markdownToDocx', 'toDocx', 'writeDocx', 'renderDOCX'],
  pdf: ['renderPdf', 'pdfFromMarkdown', 'markdownToPdf', 'toPdf', 'writePdf', 'renderPDF'],
}

type AnyFunction = (...args: unknown[]) => unknown

function asBuffer(value: unknown): Buffer | null {
  if (value instanceof Uint8Array) return Buffer.from(value)
  if (value instanceof ArrayBuffer) return Buffer.from(new Uint8Array(value))
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>
    for (const key of ['data', 'buffer', 'bytes', 'content']) {
      const candidate = record[key]
      if (candidate instanceof Uint8Array) return Buffer.from(candidate)
      if (candidate instanceof ArrayBuffer) return Buffer.from(new Uint8Array(candidate))
    }
  }
  if (typeof value === 'string' && value.length > 0) {
    const decoded = Buffer.from(value, 'base64')
    return decoded.length > 0 ? decoded : null
  }
  return null
}

function collectCandidates(core: CoreModule, kind: RenderKind): AnyFunction[] {
  const found: AnyFunction[] = []

  for (const namespace of NAMESPACES) {
    const holder = core[namespace]
    if (holder === null || typeof holder !== 'object') continue
    const entry = (holder as Record<string, unknown>)[kind]
    if (typeof entry === 'function') {
      found.push(entry as AnyFunction)
      continue
    }
    if (entry !== null && typeof entry === 'object') {
      for (const method of NAMESPACE_METHODS) {
        const fn = (entry as Record<string, unknown>)[method]
        if (typeof fn === 'function') found.push((fn as AnyFunction).bind(entry))
      }
    }
  }

  for (const name of NAME_CANDIDATES[kind]) {
    const fn = core[name]
    if (typeof fn === 'function') found.push(fn as AnyFunction)
  }

  return found
}

/** Returns a renderer, or `null` when the core cannot produce this format. */
export function findCoreRenderer(core: CoreModule | null, kind: RenderKind): DocumentRenderer | null {
  if (!core) return null
  const candidates = collectCandidates(core, kind)
  if (candidates.length === 0) return null

  return async (markdown, meta) => {
    for (const candidate of candidates) {
      try {
        const produced = await candidate(markdown, meta)
        const buffer = asBuffer(produced)
        if (buffer && buffer.length > 0) return buffer
      } catch {
        // Try the next candidate; the caller turns "no buffer" into a warning.
      }
    }
    return null
  }
}

export function availableFormats(core: CoreModule | null): { docx: boolean; pdf: boolean } {
  return {
    docx: findCoreRenderer(core, 'docx') !== null,
    pdf: findCoreRenderer(core, 'pdf') !== null,
  }
}
