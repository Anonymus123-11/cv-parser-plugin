import type { Config } from '../config.js'
import type { DeepSeekClient, ChatMessage, RawToolCall } from '../deepseek-client.js'
import { internal, shortMessage, ToolError } from '../errors.js'
import type { Logger } from '../log.js'
import { resolveToolDefinitions, toModelTool } from '../tool-schema.js'
import type {
  AgentGoal,
  AgentResult,
  CoreModule,
  CoreOptions,
  CvDoc,
  JdProfile,
  Language,
  LetterResult,
  PrepareResult,
  TailorResult,
  Tone,
  ToolCallSummary,
} from '../types.js'
import { executeTool, parseToolArguments } from './execute-tool.js'

export type AgentRequest = {
  cvText: string
  jdText: string
  language: Language
  goal: AgentGoal
  tone: Tone
  companyName?: string
  recipientName?: string
}

export type RunAgentDeps = {
  core: CoreModule
  config: Config
  /** `null` in mock mode: no key, therefore no network at all. */
  client: DeepSeekClient | null
  logger: Logger
}

const SYSTEM_PROMPT = [
  'You are CareerPilot, an assistant that prepares job applications for IT candidates in Vietnam.',
  'You have tools that run the shared CareerPilot engine. The caller already supplied the CV and the job',
  'description, and the server injects cvText/jdText into every tool call, so never write them yourself.',
  'Rules:',
  '- Improve the CV only by selecting, dropping, re-ordering and re-labelling existing content, and by reusing',
  "  the job description's wording. Never invent employers, dates, projects or skills.",
  '- Call as few tools as possible. When the caller wants both artefacts, call prepare_application exactly once.',
  '- Respect the caller\'s goal, language, tone, companyName and recipientName.',
  '- When you are done, reply with ONLY a JSON object and nothing else, shaped as',
  '  {"en": "<2-3 sentence summary for the user>", "vi": "<cùng nội dung đó bằng tiếng Việt>"}.',
  '- Never paste CV or letter text into that summary.',
].join('\n')

function languageLabel(language: Language): string {
  if (language === 'en') return 'English'
  if (language === 'vi') return 'Vietnamese'
  return 'English and Vietnamese'
}

function languageLabelVi(language: Language): string {
  if (language === 'en') return 'tiếng Anh'
  if (language === 'vi') return 'tiếng Việt'
  return 'tiếng Anh và tiếng Việt'
}

function baseOptions(request: AgentRequest): CoreOptions {
  const options: CoreOptions = { language: request.language, tone: request.tone }
  if (request.companyName) options.companyName = request.companyName
  if (request.recipientName) options.recipientName = request.recipientName
  return options
}

function dedupe(warnings: readonly string[]): string[] {
  return [...new Set(warnings.filter((warning) => warning.trim().length > 0))]
}

function pickScore(score: unknown): { before: number; after: number } {
  if (score === null || typeof score !== 'object') return { before: 0, after: 0 }
  const before = (score as { before?: unknown }).before
  const after = (score as { after?: unknown }).after
  return {
    before: typeof before === 'number' ? before : 0,
    after: typeof after === 'number' ? after : 0,
  }
}

function summaryFromResults(cv: TailorResult, letter: LetterResult, language: Language): { en: string; vi: string } {
  const score = pickScore(cv.score)
  const missing = Array.isArray(cv.missingSkills) ? cv.missingSkills.length : 0
  return {
    en: `Tailored CV and application letter are ready. ATS keyword coverage went from ${score.before}% to `
      + `${score.after}%. ${missing} skill(s) the job asks for are still missing and are listed as gaps `
      + `instead of being invented. Documents are available in ${languageLabel(language)}.`,
    vi: `CV đã điều chỉnh và thư ứng tuyển đã sẵn sàng. Độ phủ từ khoá ATS tăng từ ${score.before}% lên `
      + `${score.after}%. ${missing} kỹ năng mà tin tuyển dụng yêu cầu vẫn còn thiếu, được liệt kê trong `
      + `phần Gap thay vì bịa thêm. Tài liệu có ở ${languageLabelVi(language)}.`,
  }
}

function mockMessage(cv: TailorResult, language: Language): { en: string; vi: string } {
  const score = pickScore(cv.score)
  return {
    en: `Mock mode: no AI request was made. The deterministic engine tailored the CV `
      + `(ATS coverage ${score.before}% -> ${score.after}%) and wrote the application letter in `
      + `${languageLabel(language)}. Set DEEPSEEK_API_KEY to enable real tool calling.`,
    vi: `Chế độ mô phỏng: không có lời gọi AI nào. Bộ máy tất định đã điều chỉnh CV `
      + `(độ phủ ATS ${score.before}% -> ${score.after}%) và viết thư ứng tuyển bằng `
      + `${languageLabelVi(language)}. Đặt DEEPSEEK_API_KEY để bật tool calling thật.`,
  }
}

/** Extract the first JSON object from a model reply (tolerates ```json fences). */
export function extractJsonObject(text: string): Record<string, unknown> | null {
  const stripped = text.replace(/```(?:json)?/gi, '')
  const start = stripped.indexOf('{')
  const end = stripped.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    const parsed: unknown = JSON.parse(stripped.slice(start, end + 1))
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

export function buildMessage(
  rawContent: string,
  cv: TailorResult,
  letter: LetterResult,
  language: Language,
  warnings: string[],
): { en: string; vi: string } {
  const text = rawContent.trim()
  if (text.length === 0) {
    warnings.push('empty_model_message: the model finished without a written summary; the server built one from the results.')
    return summaryFromResults(cv, letter, language)
  }

  const parsed = extractJsonObject(text)
  const en = typeof parsed?.['en'] === 'string' ? parsed['en'].trim() : ''
  const vi = typeof parsed?.['vi'] === 'string' ? parsed['vi'].trim() : ''
  if (en.length > 0 && vi.length > 0) return { en, vi }
  if (en.length > 0) {
    warnings.push('bilingual_message_incomplete: the model returned only an English summary; the Vietnamese field repeats it.')
    return { en, vi: en }
  }

  warnings.push('bilingual_message_missing: the model reply was not {"en","vi"} JSON; the raw reply fills both fields.')
  return { en: text, vi: text }
}

type CaptureState = {
  cv: TailorResult | null
  letter: LetterResult | null
  warnings: string[]
}

function capture(state: CaptureState, name: string, result: unknown): void {
  if (result === null || typeof result !== 'object') return
  if (name === 'prepare_application') {
    const prepared = result as PrepareResult
    if (!state.cv) state.cv = prepared.cv
    if (!state.letter) state.letter = prepared.letter
    if (Array.isArray(prepared.warnings)) state.warnings.push(...prepared.warnings)
    return
  }
  if (name === 'tailor_cv') {
    const tailored = result as TailorResult
    if (!state.cv) state.cv = tailored
    if (Array.isArray(tailored.warnings)) state.warnings.push(...tailored.warnings)
    return
  }
  if (name === 'write_application_letter') {
    const letter = result as LetterResult
    if (!state.letter) state.letter = letter
    if (Array.isArray(letter.warnings)) state.warnings.push(...letter.warnings)
  }
}

async function buildPromptContext(core: CoreModule, request: AgentRequest): Promise<Record<string, unknown>> {
  const context: Record<string, unknown> = {
    goal: request.goal,
    language: request.language,
    tone: request.tone,
    companyName: request.companyName ?? null,
    recipientName: request.recipientName ?? null,
  }
  try {
    const jd = (await core.parseJd(request.jdText)) as JdProfile
    context['job'] = {
      role: jd.role,
      seniority: jd.seniority,
      yearsRequired: jd.yearsRequired,
      company: jd.company,
      topKeywords: Array.isArray(jd.keywords) ? jd.keywords.slice(0, 12) : [],
      mustHave: Array.isArray(jd.mustHave)
        ? jd.mustHave.slice(0, 12).map((skill) => `${skill.canonical} (${skill.mentions}x)`)
        : [],
      languages: jd.languages,
      locations: jd.locations,
    }
    const cvDoc = (await core.parseCv(request.cvText)) as CvDoc
    const coverage = await core.scoreCvAgainstJd(cvDoc, jd)
    context['candidate'] = {
      bulletCount: cvDoc.bulletCount,
      sections: Array.isArray(cvDoc.sections) ? cvDoc.sections.map((section) => section.kind) : [],
      skills: Array.isArray(cvDoc.skills) ? cvDoc.skills.slice(0, 25) : [],
      atsCoverageBefore: coverage.coverage,
      matchedSkills: Array.isArray(coverage.matched) ? coverage.matched.slice(0, 12) : [],
      missingSkills: Array.isArray(coverage.missing) ? coverage.missing.slice(0, 12) : [],
    }
  } catch (error) {
    context['analysisNote'] =
      `the deterministic preview could not be computed (${shortMessage(error, 120)}); rely on the tools only.`
  }
  return context
}

/** Mock mode: no key, no network, deterministic engine only. */
async function runMockAgent(request: AgentRequest, deps: RunAgentDeps): Promise<AgentResult> {
  const { core } = deps
  const options = baseOptions(request)
  const prepared = await core.prepareApplication({ cvText: request.cvText, jdText: request.jdText, options })
  if (!prepared || typeof prepared !== 'object' || !prepared.cv || !prepared.letter) {
    throw internal('The core engine returned an unexpected shape (missing cv/letter).')
  }

  const warnings: string[] = [
    'mock_mode: DEEPSEEK_API_KEY is not set, so no AI request was made and no network call happened.',
    'mock_tool_calls: toolCalls[] is synthetic (mock: true) and mirrors the deterministic core call the server ran.',
  ]
  if (request.goal !== 'prepare_application') {
    warnings.push(`mock_goal: goal "${request.goal}" was requested; mock mode always runs prepare_application so the response stays complete.`)
  }
  if (Array.isArray(prepared.warnings)) warnings.push(...prepared.warnings)

  const toolCalls: ToolCallSummary[] = [
    {
      name: 'prepare_application',
      arguments: { ...options, cvText: '<server-injected>', jdText: '<server-injected>' },
      resultSummary:
        'mock: prepareApplication ran deterministically (no model, no network). '
        + `ATS coverage ${pickScore(prepared.cv.score).before}->${pickScore(prepared.cv.score).after}; `
        + `${Array.isArray(prepared.cv.missingSkills) ? prepared.cv.missingSkills.length : 0} missing skills; `
        + 'documents en+vi.',
      mock: true,
    },
  ]

  return {
    mode: 'mock',
    toolCalls,
    message: mockMessage(prepared.cv, request.language),
    cv: prepared.cv,
    letter: prepared.letter,
    warnings: dedupe(warnings),
  }
}

/** Live mode: real DeepSeek tool calling, capped at `config.maxToolRounds` rounds. */
async function runLiveAgent(request: AgentRequest, deps: RunAgentDeps): Promise<AgentResult> {
  const { core, config, client, logger } = deps
  if (!client) throw internal('Live mode requested without a DeepSeek client.')

  const warnings: string[] = []
  const toolCalls: ToolCallSummary[] = []
  const state: CaptureState = { cv: null, letter: null, warnings }

  const resolved = resolveToolDefinitions(core)
  if (resolved.source === 'local') {
    warnings.push(
      'tool_schema_local_fallback: the plugin did not expose its tool definitions, so apps/api used its own copy '
      + '(TODO: replace with plugins/careerpilot/src/tools.js).',
    )
  }
  const tools = resolved.definitions.map(toModelTool)

  const context = await buildPromptContext(core, request)
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: JSON.stringify(context) },
  ]

  let finalContent = ''
  let roundsUsed = 0
  let stoppedByCap = false

  for (let round = 0; round < config.maxToolRounds; round += 1) {
    roundsUsed = round + 1
    const completion = await client.chat({ messages, tools })

    if (completion.toolCalls.length === 0) {
      finalContent = completion.content
      break
    }

    const rawCalls: RawToolCall[] = completion.toolCalls.map((call) => ({
      id: call.id,
      type: 'function',
      function: { name: call.name, arguments: call.argumentsJson },
    }))
    messages.push({ role: 'assistant', content: completion.content, tool_calls: rawCalls })

    for (const call of completion.toolCalls) {
      try {
        const executed = await executeTool({
          core,
          name: call.name,
          argumentsJson: call.argumentsJson,
          injected: { cvText: request.cvText, jdText: request.jdText },
        })
        toolCalls.push({
          name: executed.name,
          arguments: executed.arguments,
          resultSummary: executed.resultSummary,
        })
        capture(state, executed.name, executed.result)
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({ ok: true, summary: executed.resultSummary }),
        })
      } catch (error) {
        // Partial tool failure -> a warning, never a 500 for the whole request.
        const reason = error instanceof ToolError ? error.message : shortMessage(error, 180)
        warnings.push(`tool_failure: ${call.name} did not run (${reason}).`)
        let echoed: unknown = call.argumentsJson
        try {
          echoed = parseToolArguments(call.name, call.argumentsJson)
        } catch {
          echoed = call.argumentsJson
        }
        toolCalls.push({ name: call.name, arguments: echoed, resultSummary: `failed: ${reason}` })
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({ ok: false, error: reason }),
        })
      }
    }

    if (round === config.maxToolRounds - 1) stoppedByCap = true
  }

  if (stoppedByCap) {
    warnings.push(
      `tool_round_cap: the model still wanted tools after ${config.maxToolRounds} rounds; the loop was stopped.`,
    )
  }

  if (!state.cv || !state.letter) {
    const prepared = await core.prepareApplication({
      cvText: request.cvText,
      jdText: request.jdText,
      options: baseOptions(request),
    })
    if (!state.cv) state.cv = prepared.cv
    if (!state.letter) state.letter = prepared.letter
    warnings.push(
      'deterministic_fallback: the model did not produce both artefacts, so the server ran prepareApplication '
      + 'deterministically to keep the response complete.',
    )
    if (Array.isArray(prepared.warnings)) warnings.push(...prepared.warnings)
  }

  if (!state.cv || !state.letter) {
    throw internal('The deterministic fallback did not produce both artefacts.')
  }

  const cv = state.cv
  const letter = state.letter
  const message = buildMessage(finalContent, cv, letter, request.language, warnings)

  logger.info('agent_run', {
    mode: 'live',
    model: config.deepseekModel,
    rounds: roundsUsed,
    toolCalls: toolCalls.length,
    warnings: warnings.length,
  })

  return { mode: 'live', toolCalls, message, cv, letter, warnings: dedupe(warnings) }
}

export async function runAgent(request: AgentRequest, deps: RunAgentDeps): Promise<AgentResult> {
  return deps.client ? runLiveAgent(request, deps) : runMockAgent(request, deps)
}
