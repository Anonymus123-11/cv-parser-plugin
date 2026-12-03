/**
 * Shared types for the CareerPilot API.
 *
 * These mirror the shapes documented in `docs/CONTRACT.md` §5 and `docs/API.md`.
 * They are declared locally on purpose: the core library (`@local/careerpilot/core`)
 * is authored by another agent, so the API must type-check and boot without it.
 * Keep this file in sync with the contract — it is the single declared surface we
 * rely on from the core package.
 */

export type Language = 'en' | 'vi' | 'both'
export type Tone = 'concise' | 'warm' | 'formal'
export type OutputFormat = 'markdown' | 'docx' | 'pdf' | 'all'
export type AgentGoal = 'tailor_cv' | 'write_application_letter' | 'prepare_application'

/** Core functions may be implemented as sync or async; callers always `await`. */
export type MaybePromise<T> = T | Promise<T>

export type SkillMention = {
  skill: string
  canonical: string
  mentions: number
}

export type JdProfile = {
  role: string
  seniority: string
  yearsRequired: number
  mustHave: SkillMention[]
  niceToHave: SkillMention[]
  keywords: string[]
  languages: string[]
  locations: string[]
  company: string
  contactEmail: string
}

export type CvBullet = {
  text: string
  index: number
  relevance?: number
  matched?: string[]
}

export type CvItem = {
  heading: string
  org: string
  period: string
  bullets: CvBullet[]
}

export type CvSection = {
  kind: string
  title: string
  items?: CvItem[]
  lines: string[]
}

export type CvDoc = {
  contact: {
    name: string
    email: string
    phone: string
    location: string
    links: string[]
  }
  sections: CvSection[]
  skills: string[]
  bulletCount: number
}

export type Document = {
  markdown: string
  title: string
  slug: string
}

export type CvChange = {
  kind: string
  where: string
  why: string
  evidence: string
}

export type SkillGap = {
  skill: string
  where: string
}

export type TailorResult = {
  jd: JdProfile
  score: { before: number; after: number }
  matchedSkills: string[]
  missingSkills: string[]
  changes: CvChange[]
  gaps: SkillGap[]
  documents: { en: Document; vi: Document }
  warnings: string[]
}

export type LetterResult = {
  jd: JdProfile
  subject: { en: string; vi: string }
  body: { en: string; vi: string }
  highlights: string[]
  gaps: string[]
  documents: { en: Document; vi: Document }
  warnings: string[]
}

export type PrepareResult = {
  cv: TailorResult
  letter: LetterResult
  files: { en: string[]; vi: string[] }
  warnings: string[]
}

export type CoverageResult = {
  coverage: number
  matched: string[]
  missing: string[]
}

/** Options object accepted by every core entry point (contract §3). */
export type CoreOptions = {
  targetRole?: string
  language?: Language
  tone?: Tone
  recipientName?: string
  companyName?: string
  senderName?: string
  outputDir?: string
  format?: OutputFormat
  maxBulletsPerRole?: number
}

export type CoreInput = {
  cvText: string
  jdText: string
  options?: CoreOptions
}

/**
 * The subset of the core package the API actually calls. Any extra export is
 * allowed (`[key: string]: unknown`) so the loader can probe for exporters.
 */
export type CoreModule = {
  parseJd: (jdText: string) => MaybePromise<JdProfile>
  parseCv: (cvText: string) => MaybePromise<CvDoc>
  scoreCvAgainstJd: (cvDoc: CvDoc, jdProfile: JdProfile) => MaybePromise<CoverageResult>
  tailorCv: (input: CoreInput) => MaybePromise<TailorResult>
  writeApplicationLetter: (input: CoreInput) => MaybePromise<LetterResult>
  prepareApplication: (input: CoreInput) => MaybePromise<PrepareResult>
  [key: string]: unknown
}

/** `POST /api/analyze` response (docs/API.md). */
export type AnalyzeResult = {
  jd: JdProfile
  score: { before: number; after: number }
  matchedSkills: string[]
  missingSkills: string[]
  gaps: SkillGap[]
  warnings: string[]
}

/** One entry of `toolCalls[]` in the `POST /api/agent` response. */
export type ToolCallSummary = {
  name: string
  arguments: unknown
  resultSummary: string
  /** Present and true on calls produced by mock mode: no model ever saw them. */
  mock?: boolean
}

export type AgentResult = {
  mode: 'live' | 'mock'
  toolCalls: ToolCallSummary[]
  message: { en: string; vi: string }
  cv: TailorResult
  letter: LetterResult
  warnings: string[]
}

export type ExportFile = {
  name: string
  path: string
  bytes: number
}

export type ExportResponse = {
  dir: string
  files: ExportFile[]
  warnings: string[]
}
