/**
 * Error model shared by every route.
 *
 * `docs/API.md` fixes the wire format: `{ error: { code, message, details? } }`
 * with exactly four codes.
 */

export type ApiErrorCode = 'BAD_REQUEST' | 'NOT_FOUND' | 'AI_UNAVAILABLE' | 'INTERNAL'

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  BAD_REQUEST: 400,
  NOT_FOUND: 404,
  AI_UNAVAILABLE: 503,
  INTERNAL: 500,
}

export class ApiError extends Error {
  readonly code: ApiErrorCode
  readonly status: number
  readonly details: unknown

  constructor(code: ApiErrorCode, message: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = STATUS_BY_CODE[code]
    this.details = details
  }
}

export function badRequest(message: string, details?: unknown): ApiError {
  return new ApiError('BAD_REQUEST', message, details)
}

export function notFound(message: string, details?: unknown): ApiError {
  return new ApiError('NOT_FOUND', message, details)
}

export function aiUnavailable(message: string, details?: unknown): ApiError {
  return new ApiError('AI_UNAVAILABLE', message, details)
}

export function internal(message: string, details?: unknown): ApiError {
  return new ApiError('INTERNAL', message, details)
}

/**
 * A tool call failed (bad arguments, or the core rejected the input).
 * These never abort the request: they become `warnings[]` entries and a
 * structured error payload back to the model, per the resilience rule.
 */
export class ToolError extends Error {
  readonly tool: string

  constructor(tool: string, message: string) {
    super(message)
    this.name = 'ToolError'
    this.tool = tool
  }
}

/** Truncate free text so an upstream/engine message can never echo a whole document. */
export function shortMessage(error: unknown, limit = 200): string {
  const raw = error instanceof Error ? error.message : String(error)
  const single = raw.replace(/\s+/g, ' ').trim()
  return single.length > limit ? `${single.slice(0, limit)}…` : single
}
