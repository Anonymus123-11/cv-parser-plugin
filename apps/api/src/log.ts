/**
 * Console logging with a hard safety rail.
 *
 * Project rule: CV/JD content and generated text must never reach the console.
 * Callers therefore only pass short scalar fields, and this module additionally
 * refuses keys that look like content and truncates any long string — so an
 * accidental `log.info('x', { cvText })` cannot dump a document.
 */

export type LogValue = string | number | boolean | null | undefined
export type LogFields = Record<string, LogValue>

const MAX_VALUE_LENGTH = 120
const MAX_KEY_LENGTH = 40
const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]*$/
const BLOCKED_KEY_PATTERN = /(text|body|content|markdown|document|letter|prompt|payload|raw|message)/i
const BLOCKED_EXACT_KEYS = new Set(['cv', 'jd', 'cvtext', 'jdtext'])

function isBlockedKey(key: string): boolean {
  return BLOCKED_EXACT_KEYS.has(key.toLowerCase()) || BLOCKED_KEY_PATTERN.test(key)
}

function sanitize(fields: LogFields): LogFields {
  const safe: LogFields = {}
  for (const [key, value] of Object.entries(fields)) {
    if (key.length > MAX_KEY_LENGTH || !KEY_PATTERN.test(key)) continue
    if (isBlockedKey(key)) {
      safe[key] = '<redacted>'
      continue
    }
    if (typeof value === 'string') {
      safe[key] = value.length > MAX_VALUE_LENGTH ? `${value.slice(0, MAX_VALUE_LENGTH)}…` : value
      continue
    }
    if (typeof value === 'number' || typeof value === 'boolean' || value === null || value === undefined) {
      safe[key] = value
    }
  }
  return safe
}

function emit(level: 'info' | 'warn' | 'error', event: string, fields: LogFields): void {
  const line = JSON.stringify({ level, event, time: new Date().toISOString(), ...sanitize(fields) })
  // stderr keeps stdout clean for anything that might parse it.
  console.error(line)
}

export type Logger = {
  info(event: string, fields?: LogFields): void
  warn(event: string, fields?: LogFields): void
  error(event: string, fields?: LogFields): void
}

export const logger: Logger = {
  info: (event, fields = {}) => emit('info', event, fields),
  warn: (event, fields = {}) => emit('warn', event, fields),
  error: (event, fields = {}) => emit('error', event, fields),
}

export const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
}
