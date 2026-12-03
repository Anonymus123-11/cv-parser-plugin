import { readFile, realpath, stat } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import { Router } from 'express'
import { asyncHandler, type RouteDeps } from '../async-handler.js'
import { badRequest, notFound } from '../../errors.js'
import { exportDocuments, type ExportDocumentInput } from '../../export/export-service.js'
import { assertSafeSegment, isInsideDirectory, resolveExportFilePath, SAFE_SEGMENT_PATTERN } from '../../export/paths.js'
import { optionalEnum, requireObjectBody, requiredArray, requiredString } from '../validate.js'
import type { OutputFormat } from '../../types.js'

const EXPORT_FIELDS = ['applicationId', 'format', 'documents'] as const
const FORMATS: readonly OutputFormat[] = ['markdown', 'docx', 'pdf', 'all']
const MAX_EXPORT_DOCUMENTS = 32
const MAX_EXPORT_MARKDOWN_CHARS = 200_000

const CONTENT_TYPES: Record<string, string> = {
  '.md': 'text/markdown; charset=utf-8',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pdf': 'application/pdf',
}

function parseDocuments(value: unknown[]): ExportDocumentInput[] {
  const documents: ExportDocumentInput[] = []
  const seen = new Set<string>()

  for (const [index, entry] of value.entries()) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      throw badRequest(`documents[${index}] must be an object with "name" and "markdown".`)
    }
    const record = entry as Record<string, unknown>
    const unknownKeys = Object.keys(record).filter((key) => key !== 'name' && key !== 'markdown')
    if (unknownKeys.length > 0) {
      throw badRequest(`documents[${index}] has unknown field(s): ${unknownKeys.join(', ')}.`, {
        allowed: ['name', 'markdown'],
      })
    }
    const name = assertSafeSegment(record['name'], `documents[${index}].name`)
    if (seen.has(name)) throw badRequest(`documents[${index}].name "${name}" is duplicated.`)
    seen.add(name)
    const markdown = requiredString(record, 'markdown', {
      max: MAX_EXPORT_MARKDOWN_CHARS,
      label: `documents[${index}].markdown`,
    })
    documents.push({ name, markdown })
  }

  return documents
}

export function createExportRouter(deps: RouteDeps): Router {
  const router = Router()

  router.post('/', asyncHandler(async (req, res) => {
    const body = requireObjectBody(req, EXPORT_FIELDS)
    const applicationId = assertSafeSegment(body['applicationId'], 'applicationId')
    const format = optionalEnum(body, 'format', FORMATS, 'all')
    const documents = parseDocuments(requiredArray(body, 'documents', { min: 1, max: MAX_EXPORT_DOCUMENTS }))

    const result = await exportDocuments({
      exportsRoot: deps.config.exportsDir,
      applicationId,
      format,
      documents,
      core: deps.core,
    })

    deps.logger.info('export_written', {
      applicationId,
      format,
      files: result.files.length,
      warnings: result.warnings.length,
    })

    res.json(result)
  }))

  router.get('/:applicationId/:filename', asyncHandler(async (req, res) => {
    const applicationId = String(req.params['applicationId'] ?? '')
    const filename = String(req.params['filename'] ?? '')

    // Defence in depth: check the documented pattern before touching the filesystem.
    if (!SAFE_SEGMENT_PATTERN.test(applicationId) || !SAFE_SEGMENT_PATTERN.test(filename)
      || applicationId === '.' || applicationId === '..'
      || filename === '.' || filename === '..') {
      throw badRequest(
        'applicationId and filename must match ^[a-z0-9._-]+$ and must not contain path separators.',
        { applicationId, filename },
      )
    }

    const fullPath = resolveExportFilePath(deps.config.exportsDir, applicationId, filename)

    let info
    try {
      info = await stat(fullPath)
    } catch {
      throw notFound(`No exported file named "${filename}" for application "${applicationId}".`)
    }
    if (!info.isFile()) throw notFound(`"${filename}" is not a downloadable file.`)

    // Resolve symlinks and re-check: a link inside the export tree must not escape it.
    const root = resolve(deps.config.exportsDir)
    const [realRoot, realFile] = await Promise.all([realpath(root), realpath(fullPath)])
    if (!isInsideDirectory(realRoot, realFile)) {
      throw badRequest('Refusing to serve a file that resolves outside the export directory.', { filename })
    }

    const extension = extname(realFile).toLowerCase()
    const content = await readFile(realFile)
    res.setHeader('content-type', CONTENT_TYPES[extension] ?? 'application/octet-stream')
    res.setHeader('content-disposition', `attachment; filename="${filename}"`)
    res.setHeader('content-length', String(content.byteLength))
    res.setHeader('x-content-type-options', 'nosniff')
    res.send(content)
  }))

  return router
}
