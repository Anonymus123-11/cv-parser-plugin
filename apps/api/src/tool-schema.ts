import type { CoreModule } from './types.js'

/**
 * Tool schemas for the DeepSeek tool-calling loop.
 *
 * TODO(duplication): the canonical definitions belong to the DSH plugin
 * (`plugins/careerpilot/src/tools.js`, owned by another agent) and must be
 * exported from the package so both surfaces share one source of truth.
 * `resolveToolDefinitions()` prefers the plugin's definitions as soon as they
 * are importable and shaped like `{ name, parameters }`; the copies below are
 * the fallback and mirror `docs/CONTRACT.md` §3.
 */

export const TOOL_NAMES = ['tailor_cv', 'write_application_letter', 'prepare_application'] as const
export type ToolName = (typeof TOOL_NAMES)[number]

export function isToolName(value: unknown): value is ToolName {
  return typeof value === 'string' && (TOOL_NAMES as readonly string[]).includes(value)
}

export type JsonSchemaObject = {
  type: 'object'
  properties: Record<string, unknown>
  required?: string[]
  additionalProperties?: boolean
}

export type ToolDefinition = {
  name: string
  description: string
  parameters: JsonSchemaObject
}

export type ModelTool = {
  type: 'function'
  function: { name: string; description: string; parameters: JsonSchemaObject }
}

/** Parameters the server injects; the model must never be asked to send them. */
export const SERVER_SUPPLIED_PARAMETERS: readonly string[] = ['cvText', 'cvPath', 'jdText', 'jdPath']

const LANGUAGE_SCHEMA = {
  type: 'string',
  enum: ['en', 'vi', 'both'],
  description: 'Output language; "both" returns English and Vietnamese documents.',
}

const COMMON_PROPERTIES: Record<string, unknown> = {
  targetRole: { type: 'string', description: 'Role to aim at, e.g. "Backend Developer".' },
  language: LANGUAGE_SCHEMA,
  format: {
    type: 'string',
    enum: ['markdown', 'docx', 'pdf', 'all'],
    description: 'Requested file formats. Defaults to all.',
  },
  maxBulletsPerRole: {
    type: 'integer',
    description: 'Maximum bullets kept per role/project (2-8, default 5).',
  },
}

const LETTER_PROPERTIES: Record<string, unknown> = {
  targetRole: COMMON_PROPERTIES.targetRole,
  language: LANGUAGE_SCHEMA,
  tone: {
    type: 'string',
    enum: ['concise', 'warm', 'formal'],
    description: 'Letter tone. Defaults to concise.',
  },
  recipientName: { type: 'string', description: 'Hiring manager/hiring team name, if known.' },
  companyName: { type: 'string', description: 'Company name, if known.' },
  senderName: { type: 'string', description: 'Candidate name to sign the letter, if known.' },
}

function localDefinition(name: ToolName): ToolDefinition {
  const parameters: JsonSchemaObject = {
    type: 'object',
    properties: {},
    required: [],
    additionalProperties: false,
  }

  if (name === 'tailor_cv') {
    parameters.properties = { ...COMMON_PROPERTIES }
    return {
      name,
      description:
        "Re-order, select and re-label the candidate's existing CV content for the given job "
        + 'description, using the JD wording, without inventing experience. Returns ATS coverage '
        + 'before/after, matched and missing skills, an auditable list of changes and bilingual '
        + 'Markdown documents. The server supplies cvText and jdText.',
      parameters,
    }
  }

  if (name === 'write_application_letter') {
    parameters.properties = { ...LETTER_PROPERTIES }
    return {
      name,
      description:
        'Write a bilingual application letter for the given job description, using only facts that '
        + 'already exist in the CV. Returns subject and body per language plus the highlights used. '
        + 'The server supplies cvText and jdText.',
      parameters,
    }
  }

  parameters.properties = { ...COMMON_PROPERTIES, ...LETTER_PROPERTIES }
  return {
    name,
    description:
      'Tailor the CV and write the application letter in one deterministic pass. Prefer this tool '
      + 'when the caller asks for both outputs. The server supplies cvText and jdText.',
    parameters,
  }
}

export function localToolDefinitions(): ToolDefinition[] {
  return TOOL_NAMES.map((name) => localDefinition(name))
}

function looksLikeDefinition(value: unknown): value is ToolDefinition {
  if (value === null || typeof value !== 'object') return false
  const candidate = value as Record<string, unknown>
  return typeof candidate['name'] === 'string'
    && candidate['parameters'] !== null
    && typeof candidate['parameters'] === 'object'
    && (candidate['parameters'] as Record<string, unknown>)['type'] === 'object'
}

/** Probe the core/plugin module for its own definitions (single source of truth). */
export function pluginToolDefinitions(core: CoreModule | null): ToolDefinition[] | null {
  if (!core) return null
  const holders = ['TOOL_DEFINITIONS', 'toolDefinitions', 'tools', 'definitions']
  for (const holder of holders) {
    const value = core[holder]
    const list: unknown[] = Array.isArray(value)
      ? value
      : value !== null && typeof value === 'object'
        ? Object.values(value as Record<string, unknown>)
        : []
    const usable = list.filter(looksLikeDefinition)
    const byName = new Map(usable.map((definition) => [definition.name, definition]))
    if (TOOL_NAMES.every((name) => byName.has(name))) {
      return TOOL_NAMES.map((name) => byName.get(name) as ToolDefinition)
    }
  }
  return null
}

export type ToolDefinitionSource = 'plugin' | 'local'

export function resolveToolDefinitions(core: CoreModule | null): {
  definitions: ToolDefinition[]
  source: ToolDefinitionSource
} {
  const fromPlugin = pluginToolDefinitions(core)
  if (fromPlugin) return { definitions: fromPlugin, source: 'plugin' }
  return { definitions: localToolDefinitions(), source: 'local' }
}

/**
 * Convert a definition into a DeepSeek tool, dropping the parameters the server
 * injects. Keeping cvText/jdText out of the model's argument space prevents the
 * model from paraphrasing (and thereby corrupting) the candidate's documents.
 */
export function toModelTool(definition: ToolDefinition): ModelTool {
  const properties = { ...definition.parameters.properties }
  for (const key of SERVER_SUPPLIED_PARAMETERS) delete properties[key]
  const required = (definition.parameters.required ?? []).filter(
    (key) => !SERVER_SUPPLIED_PARAMETERS.includes(key),
  )

  const parameters: JsonSchemaObject = {
    type: 'object',
    properties,
    required,
    additionalProperties: false,
  }

  return {
    type: 'function',
    function: {
      name: definition.name,
      description:
        `${definition.description} Do not send cvText, cvPath, jdText or jdPath: the server `
        + 'injects them and only the option fields above are accepted.',
      parameters,
    },
  }
}

export function toModelTools(core: CoreModule | null): ModelTool[] {
  return resolveToolDefinitions(core).definitions.map(toModelTool)
}
