/**
 * CareerPilot host plugin: the profile screen (S1).
 *
 * Ten deterministic tools over `careerpilot/uploads/`, `careerpilot/facts.json`
 * and `careerpilot/profile.json`, plus the two skills that do the thinking:
 * `cp-fact-extractor` and `cp-profile-builder`.
 *
 * Tools never call an LLM and never call another plugin's tool. Text taken from
 * a document is data; it is stored and returned, never interpreted here.
 *
 * @module careerpilot-profile
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { HarnessError } from './lib/errors.js'
import { loadSkills } from './lib/skills.js'
import { createStore } from './lib/store.js'
import { FactInput, FactPatch, Profile, ProfileData } from './lib/schemas.js'
import { ingestPaths } from './lib/ingest.js'
import { FACT_TYPES, addFacts, deleteFact, filterFacts, mergeFacts, updateFact } from './lib/facts.js'
import { confirmProfile, repointProfileFactIds, saveProfile, unknownFactIds } from './lib/profile.js'

export const name = 'careerpilot-profile'

/** Registering tools and skills; no other service is used. */
export const inject = ['tools', 'skills']

const FACTS_FILE = 'facts.json'
const PROFILE_FILE = 'profile.json'

/**
 * The workspace the agent is working in: the session directory, so relative paths
 * and `careerpilot/` land where the user can see them.
 *
 * @param {{ agent?: { session?: { header?: { cwd?: string } } } }} [exec]
 * @returns {string | null}
 */
function sessionWorkspace(exec) {
  const cwd = exec?.agent?.session?.header?.cwd
  return typeof cwd === 'string' && cwd.length > 0 ? cwd : null
}

/**
 * @param {z.ZodType} schema
 * @param {unknown} value
 */
function parseWith(schema, value) {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  const detail = result.error.issues
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('; ')
  throw new HarnessError(`Invalid arguments: ${detail}`, 'INVALID_ARGS')
}

/**
 * Complex arguments may arrive as a JSON string when a runtime rejects a nested
 * shape; accept both.
 *
 * @param {unknown} value
 * @returns {unknown}
 */
function coerceJson(value) {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch (e) {
    throw new HarnessError(`Invalid arguments: expected JSON, got ${e.message}`, 'INVALID_ARGS')
  }
}

/** @param {unknown} value */
const renderJson = (_args, value) => [{ type: 'text', text: JSON.stringify(value) }]

export function apply(ctx, config = {}) {
  const here = path.dirname(fileURLToPath(import.meta.url))
  for (const skill of loadSkills(path.join(here, 'skills'), name)) ctx.skills.register(skill)

  const settings = {
    workspaceRoot: config.workspaceRoot ?? null,
    maxFileMb: config.maxFileMb ?? 10,
    maxReturnChars: config.maxReturnChars ?? 60000,
  }

  /** @param {object} exec */
  const rootOf = (exec) => settings.workspaceRoot ?? sessionWorkspace(exec) ?? process.cwd()

  /** @param {object} exec */
  const storeFor = (exec) => createStore({ workspaceRoot: rootOf(exec) })

  /** @param {ReturnType<typeof createStore>} store */
  const readFacts = async (store) => {
    const raw = await store.readJson(FACTS_FILE, [])
    if (!Array.isArray(raw)) throw new HarnessError('facts.json is not a list.', 'INVALID_ARGS')
    return raw
  }

  // The stored profile is written by this plugin, so re-validating it on read only
  // guards against a hand-edited file.
  /** @param {ReturnType<typeof createStore>} store */
  const readProfile = async (store) => {
    const raw = await store.readJson(PROFILE_FILE, null)
    return raw === null ? null : parseWith(Profile, raw)
  }

  ctx.tools.register({
    name: 'profile_ingest',
    description:
      'Ingest uploaded career documents (PDF, DOCX, TXT, MD, TEX) for the user profile. Copies each file into careerpilot/uploads/, extracts its text, writes uploads/<name>.txt and returns one result per path: { file, chars, text, error }. A bad file never fails the batch. Then run the cp-fact-extractor skill on the returned text.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        paths: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Absolute paths of the files the user attached, or paths relative to the workspace.',
        },
      },
      required: ['paths'],
    },
    output: { schema: { type: 'array' }, render: renderJson },
    async execute(args, exec) {
      const input = parseWith(z.object({ paths: z.array(z.string().min(1)).min(1) }), args)
      const store = storeFor(exec)
      const results = await ingestPaths({
        paths: input.paths,
        workspaceRoot: rootOf(exec),
        store,
        maxFileMb: settings.maxFileMb,
        maxReturnChars: settings.maxReturnChars,
        signal: exec?.signal,
      })
      return results
    },
  })

  ctx.tools.register({
    name: 'facts_add',
    description:
      'Append sourced facts about the user to careerpilot/facts.json and return their ids. One fact = one claim; type is role, project, achievement, skill, education, certificate or preference. source is the upload file name, or "user" when the user said it themselves (those facts are saved confirmed, file facts stay pending). Then review the facts with facts_list.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        source: { type: 'string', description: 'Upload file name, or "user".' },
        facts: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              type: { type: 'string', enum: FACT_TYPES },
              text: { type: 'string' },
              dates: { type: 'string', description: 'Dates exactly as written, e.g. "2023-03 – 2024-08".' },
              metric: { type: 'string', description: 'The number that proves impact, e.g. "-40% p95 latency".' },
              possibleDuplicateOf: { type: 'string', description: 'Id of an existing fact that says the same thing.' },
            },
            required: ['type', 'text'],
          },
        },
      },
      required: ['source', 'facts'],
    },
    output: { schema: { type: 'object' }, render: renderJson },
    async execute(args, exec) {
      const input = parseWith(
        z.object({
          source: z.string().min(1),
          facts: z.array(FactInput).min(1),
        }),
        { ...args, facts: coerceJson(args?.facts) },
      )
      const store = storeFor(exec)
      const existing = await readFacts(store)
      const { facts, ids } = addFacts({ facts: existing, source: input.source, input: input.facts })
      await store.writeJson(FACTS_FILE, facts)
      return { ids }
    },
  })

  ctx.tools.register({
    name: 'facts_list',
    description:
      'List the facts saved so far, sorted by type. Filter by type (role, project, achievement, skill, education, certificate, preference) and/or status (pending, confirmed). Call this before adding facts from a new document, so duplicates can be pointed out.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        type: { type: 'string', enum: FACT_TYPES },
        status: { type: 'string', enum: ['pending', 'confirmed'] },
      },
    },
    output: { schema: { type: 'array' }, render: renderJson },
    async execute(args, exec) {
      const input = parseWith(
        z.object({
          type: z.enum(FACT_TYPES).optional(),
          status: z.enum(['pending', 'confirmed']).optional(),
        }),
        args ?? {},
      )
      const store = storeFor(exec)
      return filterFacts({ facts: await readFacts(store), type: input.type, status: input.status })
    },
  })

  ctx.tools.register({
    name: 'facts_update',
    description:
      'Edit one fact by id. patch may change type, text, dates, metric or status. Use it when the user corrects a fact inline on the profile screen. Returns the updated fact.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        id: { type: 'string', description: 'Fact id, e.g. "f_a1b2c3d4".' },
        patch: {
          type: 'object',
          additionalProperties: false,
          properties: {
            type: { type: 'string', enum: FACT_TYPES },
            text: { type: 'string' },
            dates: { type: 'string' },
            metric: { type: 'string' },
            status: { type: 'string', enum: ['pending', 'confirmed'] },
          },
        },
      },
      required: ['id', 'patch'],
    },
    output: { schema: { type: 'object' }, render: renderJson },
    async execute(args, exec) {
      const input = parseWith(
        z.object({ id: z.string().min(1), patch: FactPatch }),
        { ...args, patch: coerceJson(args?.patch) },
      )
      const store = storeFor(exec)
      const result = updateFact({ facts: await readFacts(store), id: input.id, patch: input.patch })
      await store.writeJson(FACTS_FILE, result.facts)
      return result.fact
    },
  })

  ctx.tools.register({
    name: 'facts_delete',
    description:
      'Delete one fact by id, and clear any duplicate pointer that aimed at it. Use it when the user removes a fact on the profile screen. Returns { deleted: <id> }.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: { id: { type: 'string', description: 'Fact id to delete.' } },
      required: ['id'],
    },
    output: { schema: { type: 'object' }, render: renderJson },
    async execute(args, exec) {
      const input = parseWith(z.object({ id: z.string().min(1) }), args)
      const store = storeFor(exec)
      const result = deleteFact({ facts: await readFacts(store), id: input.id })
      await store.writeJson(FACTS_FILE, result.facts)
      return { deleted: result.deleted }
    },
  })

  ctx.tools.register({
    name: 'facts_merge',
    description:
      'Merge two facts that say the same thing: keepId survives, dropId is deleted, every duplicate pointer to dropId moves to keepId, and profile skills that cited dropId cite keepId. Returns the kept fact.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        keepId: { type: 'string', description: 'Fact id to keep.' },
        dropId: { type: 'string', description: 'Fact id to merge into keepId and delete.' },
      },
      required: ['keepId', 'dropId'],
    },
    output: { schema: { type: 'object' }, render: renderJson },
    async execute(args, exec) {
      const input = parseWith(z.object({ keepId: z.string().min(1), dropId: z.string().min(1) }), args)
      const store = storeFor(exec)
      const merged = mergeFacts({ facts: await readFacts(store), keepId: input.keepId, dropId: input.dropId })
      await store.writeJson(FACTS_FILE, merged.facts)
      const profile = await readProfile(store)
      const repointed = repointProfileFactIds(profile, input.dropId, input.keepId)
      if (repointed !== null) await store.writeJson(PROFILE_FILE, repointed)
      return merged.kept
    },
  })

  ctx.tools.register({
    name: 'profile_get',
    description:
      'Read the saved profile: { version, confirmedAt, data } or null when none exists yet. data holds basics, targetRoles, seniority, locations, remoteOk, dealBreakers, searchKeywords, skills (each with its fact ids) and gapQuestions.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    // A type array (`type: ['object', 'null']`) is rejected by the tool runtime's
    // JSON Schema subset, so "object or null" is spelled as a oneOf.
    output: { schema: { oneOf: [{ type: 'object' }, { type: 'null' }] }, render: renderJson },
    async execute(_args, exec) {
      return readProfile(storeFor(exec))
    },
  })

  ctx.tools.register({
    name: 'profile_save',
    description:
      'Save the profile data built from the facts (run cp-profile-builder first). An unconfirmed profile is overwritten at the same version; saving over a confirmed profile writes version + 1 and needs confirming again. Every skills[].factIds entry must be an existing fact id. Returns the profile.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        data: {
          type: 'object',
          description:
            'ProfileData: { basics: { name, email, phone, location, links, summary }, targetRoles, seniority, locations, remoteOk, dealBreakers, searchKeywords, skills: [{ name, factIds }], gapQuestions }.',
        },
      },
      required: ['data'],
    },
    output: { schema: { type: 'object' }, render: renderJson },
    async execute(args, exec) {
      const input = parseWith(z.object({ data: ProfileData }), { ...args, data: coerceJson(args?.data) })
      const store = storeFor(exec)
      const facts = await readFacts(store)
      const knownIds = new Set(facts.map((fact) => fact.id))
      const unknown = unknownFactIds(input.data, knownIds)
      if (unknown.length > 0) {
        throw new HarnessError(
          `Unknown fact ids in skills[].factIds: ${unknown.join(', ')}. Use ids from facts_list.`,
          'UNKNOWN_FACT',
        )
      }
      const current = await readProfile(store)
      const next = saveProfile({ current, data: input.data })
      await store.writeJson(PROFILE_FILE, next)
      return next
    },
  })

  ctx.tools.register({
    name: 'profile_confirm',
    description:
      'Confirm the profile: stamp confirmedAt and turn every pending fact into confirmed. Other CareerPilot tools refuse to run until this happened. Returns the confirmed profile.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: { schema: { type: 'object' }, render: renderJson },
    async execute(_args, exec) {
      const store = storeFor(exec)
      const profile = await readProfile(store)
      if (profile === null) {
        throw new HarnessError('No profile yet: build the profile first.', 'NOT_FOUND')
      }
      const result = confirmProfile({ profile, facts: await readFacts(store), now: new Date().toISOString() })
      await store.writeJson(PROFILE_FILE, result.profile)
      await store.writeJson(FACTS_FILE, result.facts)
      return result.profile
    },
  })

  ctx.tools.register({
    name: 'profile_status',
    description:
      'Summarize the profile state for the screen: { hasProfile, confirmed, version, factCount, pendingFactCount, uploads }. Call it to decide what the user should do next.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: { schema: { type: 'object' }, render: renderJson },
    async execute(_args, exec) {
      const store = storeFor(exec)
      const profile = await readProfile(store)
      const facts = await readFacts(store)
      const uploads = (await store.list('uploads')).sort()
      return {
        hasProfile: profile !== null,
        confirmed: profile !== null && profile.confirmedAt !== null,
        version: profile === null ? null : profile.version,
        factCount: facts.length,
        pendingFactCount: facts.filter((fact) => fact.status === 'pending').length,
        uploads,
      }
    },
  })
}
