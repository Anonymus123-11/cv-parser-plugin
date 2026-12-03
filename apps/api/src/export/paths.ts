import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { badRequest } from '../errors.js'

/**
 * Export path guards.
 *
 * Two independent defences, because this is the only place the API writes files:
 *  1. every path segment must match `^[a-z0-9._-]+$` and must not be `.`/`..`;
 *  2. the resolved absolute path must stay inside the resolved export root.
 */

export const SAFE_SEGMENT_PATTERN = /^[a-z0-9._-]+$/
export const MAX_SEGMENT_LENGTH = 64

export function assertSafeSegment(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw badRequest(`${field} is required and must be a non-empty string.`)
  }
  if (value.length > MAX_SEGMENT_LENGTH) {
    throw badRequest(`${field} must be at most ${MAX_SEGMENT_LENGTH} characters.`)
  }
  if (value === '.' || value === '..') {
    throw badRequest(`${field} must be a plain name; "." and ".." are rejected.`)
  }
  if (!SAFE_SEGMENT_PATTERN.test(value)) {
    throw badRequest(
      `${field} may only contain lowercase letters, digits, dot, underscore and hyphen (no path separators).`,
      { field, pattern: SAFE_SEGMENT_PATTERN.source },
    )
  }
  return value
}

/** `true` when `target` is a strict descendant of `root`. */
export function isInsideDirectory(root: string, target: string): boolean {
  const fromRoot = relative(root, target)
  return fromRoot.length > 0
    && fromRoot !== '..'
    && !fromRoot.startsWith(`..${sep}`)
    && !isAbsolute(fromRoot)
}

/** `<exportsRoot>/<applicationId>`, guaranteed to stay under `exportsRoot`. */
export function resolveExportDir(exportsRoot: string, applicationId: string): string {
  const id = assertSafeSegment(applicationId, 'applicationId')
  const root = resolve(exportsRoot)
  const dir = resolve(join(root, id))
  if (!isInsideDirectory(root, dir)) {
    throw badRequest('applicationId escapes the export directory.', { applicationId })
  }
  return dir
}

/** `<exportsRoot>/<applicationId>/<filename>`, guaranteed to stay under the export directory. */
export function resolveExportFilePath(exportsRoot: string, applicationId: string, filename: string): string {
  const dir = resolveExportDir(exportsRoot, applicationId)
  const file = assertSafeSegment(filename, 'filename')
  const fullPath = resolve(join(dir, file))
  if (!isInsideDirectory(dir, fullPath)) {
    throw badRequest('filename escapes the export directory.', { filename })
  }
  return fullPath
}
