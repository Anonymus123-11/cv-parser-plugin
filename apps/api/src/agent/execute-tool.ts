import { ToolError, shortMessage } from '../errors.js'
import { TOOL_NAMES, isToolName, type ToolName } from '../tool-schema.js'
import type {
  CoreModule,
  CoreOptions,
  Language,
  LetterResult,
  OutputFormat,
  PrepareResult,
  TailorResult,
  Tone,
} from '../types.js'

/**
 * Executes one model-requested tool call against the real core library.
 *
 * The model only chooses *which* tool runs and with which options; `cvText` and
 * `jdText` are always injected from the validated request body so a paraphrase
 * can never corrupt the candidate's documents.
 */

export type InjectedInput = {
  cvText: string
  jdText: string
}

export type ExecutedTool = {
  name: ToolName
  /** Arguments as executed, with injected values made explicit. */
  arguments: Record<string, unknown>
  resultSummary: string
  result: unknown
}

const OPTION_KEYS: Record<ToolName, readonly string[]> = {
  tailor_cv: ['targetRole', 'language', 'format', 'maxBulletsPerRole'],
  write_application_letter: ['targetRole', 'language', 'tone', 'recipientName', 'companyName', 'senderName'],
  prepare_application: [
    'targetRole',
    'language',
    'format',
    'maxBulletsPerRole',
    'tone',
    'recipientName',
    'companyName',
    'senderName',
  ],
}

/** Keys the model may send but the server always overrides. */
const IGNORED_MODEL_KEYS = ['cvText', 'cvPath', 'jdText', 'jdPath']

const LANGUAGES: readonly Language[] = ['en', 'vi', 'both']
const TONES: readonly Tone[] = ['concise', 'warm', 'formal']
const FORMATS: readonly OutputFormat[] = ['markdown', 'docx', 'pdf', 'all']

const SHORT_TEXT_LIMIT = 120
const COMPANY_LIMIT = 200

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function pickEnum<T extends string>(tool: string, key: string, value: unknown, allowed: readonly T[]): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw new ToolError(tool, `${key} must be one of: ${allowed.join(', ')}.`)
  }
  return value as T
}

function pickText(tool: string, key: string, value: unknown, limit: number): string {
  if (typeof value !== 'string') throw new ToolError(tool, `${key} must be a string.`)
  const trimmed = value.trim()
  if (trimmed.length === 0) throw new ToolError(tool, `${key} must not be empty.`)
  if (trimmed.length > limit) throw new ToolError(tool, `${key} must be at most ${limit} characters.`)
  return trimmed
}

/** Parse the raw `arguments` string the model produced. Bad JSON is a tool failure, not a 500. */
export function parseToolArguments(tool: string, raw: string): Record<string, unknown> {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (text.length === 0) return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new ToolError(tool, 'arguments were not valid JSON.')
  }
  if (!isPlainObject(parsed)) throw new ToolError(tool, 'arguments must be a JSON object.')
  return parsed
}

/** Validate model-supplied options and produce the core options object. */
export function normaliseOptions(tool: string, rawArguments: Record<string, unknown>): CoreOptions {
  if (!isToolName(tool)) throw new ToolError(tool, `Unknown tool. Registered tools: ${TOOL_NAMES.join(', ')}.`)
  const allowed = OPTION_KEYS[tool]
  const unknownKeys = Object.keys(rawArguments).filter(
    (key) => !allowed.includes(key) && !IGNORED_MODEL_KEYS.includes(key),
  )
  if (unknownKeys.length > 0) {
    throw new ToolError(
      tool,
      `unsupported argument(s): ${unknownKeys.join(', ')}. Allowed: ${allowed.join(', ')}.`,
    )
  }

  const options: CoreOptions = {}
  if ('targetRole' in rawArguments) options.targetRole = pickText(tool, 'targetRole', rawArguments['targetRole'], SHORT_TEXT_LIMIT)
  if ('language' in rawArguments) options.language = pickEnum(tool, 'language', rawArguments['language'], LANGUAGES)
  if ('tone' in rawArguments) options.tone = pickEnum(tool, 'tone', rawArguments['tone'], TONES)
  if ('format' in rawArguments) options.format = pickEnum(tool, 'format', rawArguments['format'], FORMATS)
  if ('recipientName' in rawArguments) options.recipientName = pickText(tool, 'recipientName', rawArguments['recipientName'], SHORT_TEXT_LIMIT)
  if ('companyName' in rawArguments) options.companyName = pickText(tool, 'companyName', rawArguments['companyName'], COMPANY_LIMIT)
  if ('senderName' in rawArguments) options.senderName = pickText(tool, 'senderName', rawArguments['senderName'], SHORT_TEXT_LIMIT)

  if ('maxBulletsPerRole' in rawArguments) {
    const value = rawArguments['maxBulletsPerRole']
    const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN
    if (!Number.isInteger(parsed) || parsed < 2 || parsed > 8) {
      throw new ToolError(tool, 'maxBulletsPerRole must be an integer between 2 and 8.')
    }
    options.maxBulletsPerRole = parsed
  }

  return options
}

function numberOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function lengthOf(value: unknown): number {
  return Array.isArray(value) ? value.length : 0
}

function scoreText(score: unknown): string {
  if (!isPlainObject(score)) return 'n/a'
  return `${numberOf(score['before'])}→${numberOf(score['after'])}`
}

function clampSummary(text: string): string {
  return text.length > 400 ? `${text.slice(0, 397)}…` : text
}

function summariseCv(result: TailorResult): string {
  return `CV tailored: ATS coverage ${scoreText(result.score)}; `
    + `${lengthOf(result.matchedSkills)} matched / ${lengthOf(result.missingSkills)} missing skills; `
    + `${lengthOf(result.changes)} audited changes; ${lengthOf(result.gaps)} gaps; `
    + 'documents en+vi.'
}

function summariseLetter(result: LetterResult): string {
  const subject = isPlainObject(result.subject) ? String(result.subject['en'] ?? '') : ''
  const subjectChars = subject.length
  return `Letter written: subject ${subjectChars} chars; `
    + `${lengthOf(result.highlights)} CV highlights used; ${lengthOf(result.gaps)} gaps; documents en+vi.`
}

function assertPrepared(tool: string, value: unknown): PrepareResult {
  if (!isPlainObject(value) || !isPlainObject(value['cv']) || !isPlainObject(value['letter'])) {
    throw new ToolError(tool, 'the core engine returned an unexpected shape (missing cv/letter).')
  }
  return value as unknown as PrepareResult
}

function assertTailored(tool: string, value: unknown): TailorResult {
  if (!isPlainObject(value) || !isPlainObject(value['documents']) || !isPlainObject(value['score'])) {
    throw new ToolError(tool, 'the core engine returned an unexpected shape (missing documents/score).')
  }
  return value as unknown as TailorResult
}

function assertLetter(tool: string, value: unknown): LetterResult {
  if (!isPlainObject(value) || !isPlainObject(value['documents']) || !isPlainObject(value['body'])) {
    throw new ToolError(tool, 'the core engine returned an unexpected shape (missing documents/body).')
  }
  return value as unknown as LetterResult
}

export async function executeTool(input: {
  core: CoreModule
  name: string
  argumentsJson: string
  injected: InjectedInput
}): Promise<ExecutedTool> {
  const { core, name } = input
  if (!isToolName(name)) {
    throw new ToolError(name, `Unknown tool. Registered tools: ${TOOL_NAMES.join(', ')}.`)
  }

  const rawArguments = parseToolArguments(name, input.argumentsJson)
  const options = normaliseOptions(name, rawArguments)
  const payload = { cvText: input.injected.cvText, jdText: input.injected.jdText, options }
  const echoedArguments: Record<string, unknown> = {
    ...options,
    cvText: '<server-injected>',
    jdText: '<server-injected>',
  }

  try {
    if (name === 'tailor_cv') {
      const result = assertTailored(name, await core.tailorCv(payload))
      return { name, arguments: echoedArguments, resultSummary: summariseCv(result), result }
    }
    if (name === 'write_application_letter') {
      const result = assertLetter(name, await core.writeApplicationLetter(payload))
      return { name, arguments: echoedArguments, resultSummary: summariseLetter(result), result }
    }
    const result = assertPrepared(name, await core.prepareApplication(payload))
    return {
      name,
      arguments: echoedArguments,
      resultSummary: clampSummary(`${summariseCv(result.cv)} ${summariseLetter(result.letter)}`),
      result,
    }
  } catch (error) {
    if (error instanceof ToolError) throw error
    throw new ToolError(name, `core engine error: ${shortMessage(error, 180)}`)
  }
}
