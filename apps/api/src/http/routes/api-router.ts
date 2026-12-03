import { Router } from 'express'
import type { Config } from '../../config.js'
import { asyncHandler, type RouteDeps } from '../async-handler.js'
import { optionalEnum, optionalString, requireObjectBody, requiredString, MAX_CV_CHARS, MAX_JD_CHARS } from '../validate.js'
import { internal, shortMessage } from '../../errors.js'
import { getCore } from '../../core/loader.js'
import type { AgentGoal, AgentResult, Language, Tone } from '../../types.js'
import { runAgent } from '../../agent/run-agent.js'

const ANALYZE_FIELDS = ['cvText', 'jdText', 'language', 'targetRole'] as const
const AGENT_FIELDS = ['cvText', 'jdText', 'language', 'goal', 'tone', 'companyName', 'recipientName'] as const
const LANGUAGES: readonly Language[] = ['en', 'vi', 'both']
const TONES: readonly Tone[] = ['concise', 'warm', 'formal']
const GOALS: readonly AgentGoal[] = ['tailor_cv', 'write_application_letter', 'prepare_application']

export function healthPayload(config: Config): {
  ok: true
  ai: { configured: boolean; mock: boolean }
  version: string
} {
  const configured = config.deepseekApiKey.length > 0
  return {
    ok: true,
    ai: { configured, mock: !configured },
    version: config.version,
  }
}

export function createApiRouter(deps: RouteDeps): Router {
  const router = Router()

  router.get('/health', (req, res) => {
    res.json(healthPayload(deps.config))
  })

  router.post('/analyze', asyncHandler(async (req, res) => {
    const body = requireObjectBody(req, ANALYZE_FIELDS)
    const cvText = requiredString(body, 'cvText', { max: MAX_CV_CHARS, label: 'cvText' })
    const jdText = requiredString(body, 'jdText', { max: MAX_JD_CHARS, label: 'jdText' })
    const language = optionalEnum(body, 'language', LANGUAGES, 'both')
    const targetRole = optionalString(body, 'targetRole', { max: 120 })

    const core = deps.core ?? await getCore(deps.config)

    let result
    try {
      result = await core.tailorCv({
        cvText,
        jdText,
        options: { language, ...(targetRole ? { targetRole } : {}) },
      })
    } catch (error) {
      throw internal(`The deterministic engine failed on this CV/JD pair: ${shortMessage(error, 180)}`)
    }

    // Deterministic preview only: no LLM call, and no documents in the response.
    res.json({
      jd: result.jd,
      score: result.score,
      matchedSkills: result.matchedSkills,
      missingSkills: result.missingSkills,
      gaps: result.gaps,
      warnings: result.warnings ?? [],
    })
  }))

  router.post('/agent', asyncHandler(async (req, res) => {
    const body = requireObjectBody(req, AGENT_FIELDS)
    const cvText = requiredString(body, 'cvText', { max: MAX_CV_CHARS, label: 'cvText' })
    const jdText = requiredString(body, 'jdText', { max: MAX_JD_CHARS, label: 'jdText' })
    const language = optionalEnum(body, 'language', LANGUAGES, 'both')
    const goal = optionalEnum(body, 'goal', GOALS, 'prepare_application')
    const tone = optionalEnum(body, 'tone', TONES, 'concise')
    const companyName = optionalString(body, 'companyName', { max: 200 })
    const recipientName = optionalString(body, 'recipientName', { max: 120 })

    const core = deps.core ?? await getCore(deps.config)
    const result: AgentResult = await runAgent(
      {
        cvText,
        jdText,
        language,
        goal,
        tone,
        ...(companyName ? { companyName } : {}),
        ...(recipientName ? { recipientName } : {}),
      },
      { core, config: deps.config, client: deps.client, logger: deps.logger },
    )

    res.json(result)
  }))

  return router
}
