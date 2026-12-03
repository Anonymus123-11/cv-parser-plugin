import type { Request } from 'express'
import { badRequest } from '../errors.js'

/**
 * Input validation helpers. Every route rejects unknown keys with 400
 * BAD_REQUEST, and every text field has a hard character cap so a 2 MB body
 * cannot smuggle an oversized document into the engine.
 */

/** Contract limit for CV text (docs/CONTRACT.md §3). */
export const MAX_CV_CHARS = 200_000
/** Contract limit for JD text (docs/CONTRACT.md §3). */
export const MAX_JD_CHARS = 40_000

export type JsonObject = Record<string, unknown>

export function requireJsonRequest(req: Request): void {
  const header = String(req.headers['content-type'] ?? '').toLowerCase()
  if (!header.includes('application/json') && !header.includes('+json')) {
    throw badRequest('Content-Type must be application/json.')
  }
}

export function requireObjectBody(req: Request, allowedKeys: readonly string[]): JsonObject {
  requireJsonRequest(req)
  const body: unknown = req.body
  if (body === undefined || body === null) {
    throw badRequest('A JSON object body is required.')
  }
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('The request body must be a JSON object.')
  }
  const object = body as JsonObject
  const unknownKeys = Object.keys(object).filter((key) => !allowedKeys.includes(key))
  if (unknownKeys.length > 0) {
    throw badRequest(`Unknown field(s): ${unknownKeys.join(', ')}.`, { allowed: [...allowedKeys] })
  }
  return object
}

export function requiredString(
  body: JsonObject,
  key: string,
  options: { max: number; label?: string },
): string {
  const label = options.label ?? key
  const value = body[key]
  if (value === undefined) throw badRequest(`${label} is required.`)
  if (typeof value !== 'string') throw badRequest(`${label} must be a string.`)
  if (value.trim().length === 0) throw badRequest(`${label} must not be empty.`)
  if (value.length > options.max) {
    throw badRequest(`${label} exceeds the ${options.max} character limit.`, {
      field: key,
      max: options.max,
      actual: value.length,
    })
  }
  return value
}

export function optionalString(
  body: JsonObject,
  key: string,
  options: { max: number; label?: string },
): string | undefined {
  const value = body[key]
  if (value === undefined || value === null) return undefined
  const label = options.label ?? key
  if (typeof value !== 'string') throw badRequest(`${label} must be a string.`)
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined
  if (trimmed.length > options.max) throw badRequest(`${label} exceeds the ${options.max} character limit.`)
  return trimmed
}

export function optionalEnum<T extends string>(
  body: JsonObject,
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const value = body[key]
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw badRequest(`${key} must be one of: ${allowed.join(', ')}.`, { field: key, allowed: [...allowed] })
  }
  return value as T
}

export function requiredArray(
  body: JsonObject,
  key: string,
  options: { min: number; max: number },
): unknown[] {
  const value = body[key]
  if (value === undefined) throw badRequest(`${key} is required.`)
  if (!Array.isArray(value)) throw badRequest(`${key} must be an array.`)
  if (value.length < options.min || value.length > options.max) {
    throw badRequest(`${key} must contain between ${options.min} and ${options.max} entries.`)
  }
  return value
}
