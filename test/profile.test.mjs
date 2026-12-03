/**
 * Tests for the careerpilot-profile plugin.
 *
 * Every test uses a fresh temporary directory as `workspaceRoot` and touches no
 * network. The plugin is exercised the way DSH does it: `apply()` registers the
 * tools on a context, then each tool's `execute(args, exec)` and
 * `output.render(args, value)` are called directly.
 */

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { apply, inject, name } from '../index.js'
import { createStore } from '../lib/store.js'

const TOOL_NAMES = [
  'profile_ingest',
  'facts_add',
  'facts_list',
  'facts_update',
  'facts_delete',
  'facts_merge',
  'profile_get',
  'profile_save',
  'profile_confirm',
  'profile_status',
]

/**
 * @param {object} [options] extra plugin config
 */
async function harness(options = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'careerpilot-profile-'))
  /** @type {Map<string, any>} */
  const tools = new Map()
  /** @type {any[]} */
  const skills = []
  const ctx = {
    tools: { register: (definition) => tools.set(definition.name, definition) },
    skills: { register: (skill) => skills.push(skill) },
  }
  apply(ctx, { workspaceRoot: root, ...options })
  const exec = {
    agent: { session: { header: { cwd: root } } },
    signal: new AbortController().signal,
  }
  const careerpilot = path.join(root, 'careerpilot')
  return {
    root,
    careerpilot,
    tools,
    skills,
    exec,
    call: (toolName, args) => tools.get(toolName).execute(args ?? {}, exec),
    readText: (rel) => fs.readFile(path.join(careerpilot, rel), 'utf8'),
    readJson: async (rel) => JSON.parse(await fs.readFile(path.join(careerpilot, rel), 'utf8')),
    exists: (rel) => fs.access(path.join(careerpilot, rel)).then(() => true, () => false),
    writeWorkspaceFile: async (rel, text) => {
      const target = path.join(root, rel)
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.writeFile(target, text, 'utf8')
      return target
    },
  }
}

const factInput = (over = {}) => ({ type: 'skill', text: 'Node.js', ...over })

const profileData = (over = {}) => ({
  basics: { name: 'Quoc', email: null, phone: null, location: null, links: [], summary: null },
  targetRoles: ['Backend Developer'],
  seniority: 'fresher',
  locations: [],
  remoteOk: true,
  dealBreakers: [],
  searchKeywords: ['node.js'],
  skills: [],
  gapQuestions: [],
  ...over,
})

test('plugin identity and registration', async () => {
  const h = await harness()
  assert.equal(name, 'careerpilot-profile')
  assert.deepEqual(inject, ['tools', 'skills'])
  assert.deepEqual([...h.tools.keys()].sort(), [...TOOL_NAMES].sort())
  assert.deepEqual(h.skills.map((skill) => skill.name).sort(), ['cp-fact-extractor', 'cp-profile-builder'])
  for (const skill of h.skills) {
    assert.ok(skill.description.length > 20, `${skill.name} needs a description`)
    assert.ok(skill.content.length > 100, `${skill.name} needs a body`)
    assert.equal(skill.provider, 'careerpilot-profile')
    assert.equal(skill.source, 'runtime')
    assert.equal(skill.resourceBase.kind, 'directory')
  }
})

test('every tool describes itself and renders an array of text blocks', async () => {
  const h = await harness()
  const samples = {
    profile_ingest: [],
    facts_add: { ids: ['f_00000001'] },
    facts_list: [],
    facts_update: { id: 'f_00000001' },
    facts_delete: { deleted: 'f_00000001' },
    facts_merge: { id: 'f_00000001' },
    profile_get: null,
    profile_save: { version: 1, confirmedAt: null, data: profileData() },
    profile_confirm: { version: 1, confirmedAt: '2026-01-01T00:00:00.000Z', data: profileData() },
    profile_status: {
      hasProfile: false,
      confirmed: false,
      version: null,
      factCount: 0,
      pendingFactCount: 0,
      uploads: [],
    },
  }
  for (const [toolName, definition] of h.tools) {
    assert.ok(definition.description.length > 20, `${toolName} needs a description`)
    assert.equal(definition.parameters.type, 'object')
    assert.ok(definition.output.schema, `${toolName} needs an output schema`)
    const blocks = definition.output.render({}, samples[toolName])
    assert.ok(Array.isArray(blocks), `${toolName} render must return an array`)
    assert.equal(blocks[0].type, 'text')
    assert.equal(typeof blocks[0].text, 'string')
  }
})

test('ingest a txt and an md file: copies, extracted text and returned text agree', async () => {
  const h = await harness()
  await h.writeWorkspaceFile('notes.txt', 'Backend intern at Acme.\n\n\n\nNode.js, PostgreSQL.\n')
  await h.writeWorkspaceFile('about.md', '# About\n\nBuilt a payments service.')

  const results = await h.call('profile_ingest', { paths: ['notes.txt', 'about.md'] })

  assert.equal(results.length, 2)
  for (const result of results) assert.equal(result.error, null)
  const [txt, md] = results
  assert.equal(txt.file, 'uploads/notes.txt')
  assert.equal(txt.chars, txt.text.length)
  assert.equal(txt.text, 'Backend intern at Acme.\n\nNode.js, PostgreSQL.')
  assert.equal(md.file, 'uploads/about.md')
  assert.equal(md.text, '# About\n\nBuilt a payments service.')

  assert.equal(await h.readText('uploads/notes.txt'), 'Backend intern at Acme.\n\n\n\nNode.js, PostgreSQL.\n')
  assert.equal(await h.readText('uploads/notes.txt.txt'), txt.text)
  assert.equal(await h.readText('uploads/about.md.txt'), md.text)
})

test('ingest an unsupported and a missing file: one error each, no throw', async () => {
  const h = await harness()
  await h.writeWorkspaceFile('setup.exe', 'MZ')

  const results = await h.call('profile_ingest', { paths: ['setup.exe', 'gone.pdf'] })

  assert.deepEqual(
    results.map((result) => result.error),
    ['unsupported type', 'not found'],
  )
  for (const result of results) {
    assert.equal(result.text, '')
    assert.equal(result.chars, 0)
  }
  assert.equal(await h.exists('uploads/setup.exe'), false)
})

test('the same file name twice is stored as name-2.txt', async () => {
  const h = await harness()
  await h.writeWorkspaceFile(path.join('first', 'cv.txt'), 'first copy')
  await h.writeWorkspaceFile(path.join('second', 'cv.txt'), 'second copy')

  const results = await h.call('profile_ingest', {
    paths: [path.join('first', 'cv.txt'), path.join('second', 'cv.txt')],
  })

  assert.deepEqual(
    results.map((result) => result.file),
    ['uploads/cv.txt', 'uploads/cv-2.txt'],
  )
  assert.equal(await h.readText('uploads/cv-2.txt.txt'), 'second copy')
})

test('ingest a file over maxFileMb reports "too large"', async () => {
  const h = await harness({ maxFileMb: 0.001 })
  await h.writeWorkspaceFile('big.txt', 'x'.repeat(4000))

  const [result] = await h.call('profile_ingest', { paths: ['big.txt'] })

  assert.equal(result.error, 'too large')
  assert.equal(result.text, '')
})

test('long extracted text is cut to maxReturnChars and marked', async () => {
  const h = await harness({ maxReturnChars: 20 })
  await h.writeWorkspaceFile('long.md', 'a'.repeat(200))

  const [result] = await h.call('profile_ingest', { paths: ['long.md'] })

  assert.equal(result.text, `${'a'.repeat(20)}…[truncated]`)
  assert.equal(result.chars, 200)
  assert.equal((await h.readText('uploads/long.md.txt')).length, 200)
})

test('facts_add: user facts are confirmed, file facts pending, unknown duplicate pointer nulled', async () => {
  const h = await harness()
  const user = await h.call('facts_add', {
    source: 'user',
    facts: [factInput({ text: 'Wants to work remotely' })],
  })
  const fromFile = await h.call('facts_add', {
    source: 'cv.pdf',
    facts: [
      factInput({ type: 'role', text: 'Backend intern at Acme', dates: '06/2025 – 09/2025' }),
      factInput({ text: 'Node.js', possibleDuplicateOf: 'f_nosuchid' }),
    ],
  })

  assert.equal(user.ids.length, 1)
  assert.equal(fromFile.ids.length, 2)
  assert.ok(user.ids[0].startsWith('f_'))
  assert.equal(new Set([...user.ids, ...fromFile.ids]).size, 3, 'ids must be unique')

  const saved = await h.readJson('facts.json')
  assert.equal(saved.length, 3)
  assert.equal(saved[0].status, 'confirmed')
  assert.equal(saved[0].source, 'user')
  assert.equal(saved[1].status, 'pending')
  assert.equal(saved[1].dates, '06/2025 – 09/2025')
  assert.equal(saved[1].metric, null)
  assert.equal(saved[2].possibleDuplicateOf, null)
})

test('facts_list sorts by type and filters', async () => {
  const h = await harness()
  await h.call('facts_add', {
    source: 'cv.pdf',
    facts: [
      factInput({ type: 'preference', text: 'Remote' }),
      factInput({ type: 'role', text: 'Backend intern at Acme' }),
      factInput({ type: 'skill', text: 'Node.js' }),
    ],
  })

  const all = await h.call('facts_list', {})
  assert.deepEqual(
    all.map((fact) => fact.type),
    ['role', 'skill', 'preference'],
  )
  const skills = await h.call('facts_list', { type: 'skill' })
  assert.deepEqual(
    skills.map((fact) => fact.text),
    ['Node.js'],
  )
  const confirmed = await h.call('facts_list', { status: 'confirmed' })
  assert.deepEqual(confirmed, [])
})

test('facts_update and facts_delete behave, and unknown ids throw NOT_FOUND', async () => {
  const h = await harness()
  const { ids } = await h.call('facts_add', { source: 'user', facts: [factInput()] })

  const updated = await h.call('facts_update', { id: ids[0], patch: { text: 'Node.js 20' } })
  assert.equal(updated.text, 'Node.js 20')
  assert.equal(updated.id, ids[0])

  await assert.rejects(() => h.call('facts_update', { id: 'f_missing', patch: { text: 'x' } }), (error) => {
    assert.equal(error.code, 'NOT_FOUND')
    return true
  })

  assert.deepEqual(await h.call('facts_delete', { id: ids[0] }), { deleted: ids[0] })
  assert.deepEqual(await h.readJson('facts.json'), [])
  await assert.rejects(() => h.call('facts_delete', { id: ids[0] }), (error) => error.code === 'NOT_FOUND')
})

test('facts_merge deletes the dropped fact, re-points duplicates and profile fact ids', async () => {
  const h = await harness()
  const keep = await h.call('facts_add', { source: 'cv.pdf', facts: [factInput({ text: 'Node.js' })] })
  const drop = await h.call('facts_add', { source: 'other.pdf', facts: [factInput({ text: 'nodejs' })] })
  const pointer = await h.call('facts_add', {
    source: 'note.md',
    facts: [factInput({ text: 'Express', possibleDuplicateOf: drop.ids[0] })],
  })
  await h.call('profile_save', {
    data: profileData({ skills: [{ name: 'Node.js', factIds: [drop.ids[0], pointer.ids[0]] }] }),
  })

  const kept = await h.call('facts_merge', { keepId: keep.ids[0], dropId: drop.ids[0] })

  assert.equal(kept.id, keep.ids[0])
  assert.equal(kept.possibleDuplicateOf, null)
  const saved = await h.readJson('facts.json')
  assert.deepEqual(
    saved.map((fact) => fact.id),
    [keep.ids[0], pointer.ids[0]],
  )
  assert.equal(saved[1].possibleDuplicateOf, keep.ids[0])
  const profile = await h.readJson('profile.json')
  assert.deepEqual(profile.data.skills[0].factIds, [keep.ids[0], pointer.ids[0]])

  await assert.rejects(
    () => h.call('facts_merge', { keepId: keep.ids[0], dropId: keep.ids[0] }),
    (error) => error.code === 'INVALID_ARGS',
  )
  await assert.rejects(
    () => h.call('facts_merge', { keepId: keep.ids[0], dropId: 'f_missing' }),
    (error) => error.code === 'NOT_FOUND',
  )
})

test('profile_save rejects unknown fact ids with UNKNOWN_FACT and writes nothing', async () => {
  const h = await harness()
  const { ids } = await h.call('facts_add', { source: 'cv.pdf', facts: [factInput()] })

  await assert.rejects(
    () =>
      h.call('profile_save', {
        data: profileData({ skills: [{ name: 'Node.js', factIds: [ids[0], 'f_unknown1'] }] }),
      }),
    (error) => {
      assert.equal(error.code, 'UNKNOWN_FACT')
      assert.match(error.message, /f_unknown1/)
      return true
    },
  )
  assert.equal(await h.exists('profile.json'), false)
})

test('profile_save then confirm then save again: version 2, unconfirmed, facts all confirmed', async () => {
  const h = await harness()
  const pending = await h.call('facts_add', { source: 'cv.pdf', facts: [factInput()] })

  const first = await h.call('profile_save', {
    data: profileData({ skills: [{ name: 'Node.js', factIds: [pending.ids[0]] }] }),
  })
  assert.equal(first.version, 1)
  assert.equal(first.confirmedAt, null)

  const second = await h.call('profile_save', { data: profileData({ targetRoles: ['Node.js Developer'] }) })
  assert.equal(second.version, 1, 'an unconfirmed profile is overwritten at the same version')

  const confirmed = await h.call('profile_confirm', {})
  assert.equal(confirmed.version, 1)
  assert.ok(typeof confirmed.confirmedAt === 'string')
  const facts = await h.readJson('facts.json')
  assert.deepEqual(
    facts.map((fact) => fact.status),
    ['confirmed'],
  )

  const third = await h.call('profile_save', { data: profileData({ targetRoles: ['Backend Developer'] }) })
  assert.equal(third.version, 2)
  assert.equal(third.confirmedAt, null)
  assert.deepEqual(
    (await h.call('profile_get', {})).data.targetRoles,
    ['Backend Developer'],
  )
})

test('profile_confirm without a profile throws NOT_FOUND', async () => {
  const h = await harness()
  await assert.rejects(() => h.call('profile_confirm', {}), (error) => {
    assert.equal(error.code, 'NOT_FOUND')
    assert.match(error.message, /build the profile first/i)
    return true
  })
})

test('profile_get returns null before the first save; profile_status summarizes the folder', async () => {
  const h = await harness()
  assert.equal(await h.call('profile_get', {}), null)

  await h.writeWorkspaceFile('cv.txt', 'Backend intern at Acme.')
  await h.call('profile_ingest', { paths: ['cv.txt'] })
  const { ids } = await h.call('facts_add', {
    source: 'cv.txt',
    facts: [factInput(), factInput({ type: 'role', text: 'Backend intern at Acme' })],
  })
  await h.call('facts_add', { source: 'user', facts: [factInput({ type: 'preference', text: 'Remote' })] })

  const status = await h.call('profile_status', {})
  assert.deepEqual(status, {
    hasProfile: false,
    confirmed: false,
    version: null,
    factCount: 3,
    pendingFactCount: 2,
    uploads: ['cv.txt', 'cv.txt.txt'],
  })
  assert.equal(ids.length, 2)
})

test('invalid arguments throw INVALID_ARGS, never a bare TypeError', async () => {
  const h = await harness()
  await assert.rejects(() => h.call('profile_ingest', {}), (error) => error.code === 'INVALID_ARGS')
  await assert.rejects(() => h.call('profile_ingest', { paths: [] }), (error) => error.code === 'INVALID_ARGS')
  await assert.rejects(
    () => h.call('facts_add', { source: 'user', facts: [{ type: 'nope', text: 'x' }] }),
    (error) => error.code === 'INVALID_ARGS',
  )
  await assert.rejects(
    () => h.call('facts_add', { source: 'user', facts: [factInput({ text: '' })] }),
    (error) => error.code === 'INVALID_ARGS',
  )
  await assert.rejects(
    () => h.call('profile_save', { data: { basics: { name: 'x' } } }),
    (error) => error.code === 'INVALID_ARGS',
  )
})

test('nested arguments also arrive as JSON strings', async () => {
  const h = await harness()
  const added = await h.call('facts_add', {
    source: 'user',
    facts: JSON.stringify([factInput({ text: 'PostgreSQL' })]),
  })
  assert.equal(added.ids.length, 1)

  const saved = await h.call('profile_save', { data: JSON.stringify(profileData()) })
  assert.equal(saved.version, 1)
})

const SCHEMA_TYPES = ['object', 'array', 'string', 'number', 'integer', 'boolean', 'null']
const CONSTRAINT_KEYWORDS = new Set([
  'type',
  'oneOf',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'enum',
  'const',
])
const ANNOTATION_KEYWORDS = new Set(['description', 'title', 'default', 'examples'])
const ONE_OF_SIBLING_KEYWORDS = ['properties', 'required', 'additionalProperties', 'items', 'enum', 'const']

/**
 * The tool runtime accepts only this JSON Schema subset (§ proven against
 * `assertSupportedJsonSchema` in DSH 0.2.2-rc.5): single-string `type`, no type
 * arrays, no `$ref`, and `additionalProperties` only as a boolean.
 *
 * @param {any} node
 * @param {string} [at]
 * @returns {string[]} violations; empty means the runtime will accept the schema
 */
function schemaViolations(node, at = 'schema') {
  const violations = []
  if (node === null || typeof node !== 'object' || Array.isArray(node)) return [`${at} must be a schema object`]
  for (const key of Object.keys(node)) {
    if (CONSTRAINT_KEYWORDS.has(key) || ANNOTATION_KEYWORDS.has(key)) continue
    violations.push(`${at}.${key} is not a supported keyword`)
  }
  const hasType = Object.hasOwn(node, 'type')
  const hasOneOf = Object.hasOwn(node, 'oneOf')
  if (hasType && hasOneOf) return [...violations, `${at} cannot declare both type and oneOf`]
  if (!hasType && !hasOneOf) {
    for (const key of ONE_OF_SIBLING_KEYWORDS) {
      if (Object.hasOwn(node, key)) violations.push(`${at}.${key} requires type or oneOf`)
    }
    return violations
  }
  if (hasOneOf) {
    const branches = node.oneOf
    if (!Array.isArray(branches) || branches.length < 2) violations.push(`${at}.oneOf must hold at least two schemas`)
    else branches.forEach((branch, index) => violations.push(...schemaViolations(branch, `${at}.oneOf[${index}]`)))
    for (const key of ONE_OF_SIBLING_KEYWORDS) {
      if (Object.hasOwn(node, key)) violations.push(`${at}.${key} is not supported beside oneOf`)
    }
    return violations
  }
  if (typeof node.type !== 'string' || !SCHEMA_TYPES.includes(node.type)) {
    violations.push(
      Array.isArray(node.type)
        ? `${at}.type must be a single type string (type arrays are not supported)`
        : `${at}.type must be one of ${SCHEMA_TYPES.join('/')}`,
    )
    return violations
  }
  const allowed = { properties: ['object'], required: ['object'], additionalProperties: ['object'], items: ['array'] }
  for (const [key, types] of Object.entries(allowed)) {
    if (Object.hasOwn(node, key) && !types.includes(node.type)) violations.push(`${at}.${key} requires type ${types[0]}`)
  }
  for (const key of ['enum', 'const']) {
    if (Object.hasOwn(node, key) && !['string', 'number', 'integer', 'boolean', 'null'].includes(node.type)) {
      violations.push(`${at}.${key} requires a scalar type`)
    }
  }
  if (Object.hasOwn(node, 'additionalProperties') && typeof node.additionalProperties !== 'boolean') {
    violations.push(`${at}.additionalProperties must be a boolean`)
  }
  if (hasType && node.type === 'object') {
    const properties = node.properties ?? {}
    if (Object.hasOwn(node, 'required')) {
      if (!Array.isArray(node.required) || node.required.some((key) => typeof key !== 'string')) {
        violations.push(`${at}.required must be an array of strings`)
      } else {
        for (const key of node.required) {
          if (!Object.hasOwn(properties, key)) violations.push(`${at}.required names "${key}" which is not in properties`)
        }
      }
    }
    for (const [key, child] of Object.entries(properties)) {
      violations.push(...schemaViolations(child, `${at}.properties.${key}`))
    }
  }
  if (node.type === 'array' && Object.hasOwn(node, 'items')) {
    violations.push(...schemaViolations(node.items, `${at}.items`))
  }
  return violations
}

/**
 * Whether a value satisfies one schema of that subset, as the runtime checks it
 * before rendering a tool result.
 *
 * @param {any} schema
 * @param {unknown} value
 * @returns {boolean}
 */
function valueMatches(schema, value) {
  if (Array.isArray(schema.oneOf)) return schema.oneOf.filter((branch) => valueMatches(branch, value)).length === 1
  if (!Object.hasOwn(schema, 'type')) return true
  switch (schema.type) {
    case 'object': {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
      for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) return false
      const properties = schema.properties ?? {}
      for (const [key, child] of Object.entries(properties)) {
        if (Object.hasOwn(value, key) && !valueMatches(child, value[key])) return false
      }
      if (schema.additionalProperties === false) {
        for (const key of Object.keys(value)) if (!Object.hasOwn(properties, key)) return false
      }
      return true
    }
    case 'array':
      return Array.isArray(value) && (schema.items === undefined || value.every((item) => valueMatches(schema.items, item)))
    case 'string':
      return typeof value === 'string'
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
    case 'integer':
      return Number.isInteger(value)
    case 'boolean':
      return typeof value === 'boolean'
    case 'null':
      return value === null
    default:
      return false
  }
}

test('every tool schema stays inside the runtime JSON Schema subset', async () => {
  const h = await harness()
  for (const [toolName, definition] of h.tools) {
    assert.deepEqual(schemaViolations(definition.parameters), [], `${toolName} parameters`)
    assert.deepEqual(schemaViolations(definition.output.schema), [], `${toolName} output schema`)
  }
})

test('profile_get output schema accepts both a profile and null, rejects a bare id', async () => {
  const h = await harness()
  const schema = h.tools.get('profile_get').output.schema
  assert.equal(valueMatches(schema, null), true)
  assert.equal(valueMatches(schema, { version: 1, confirmedAt: null, data: profileData() }), true)
  assert.equal(valueMatches(schema, 'f_00000001'), false)
})

test('the store refuses to write outside careerpilot/', () => {
  const store = createStore({ workspaceRoot: path.join(os.tmpdir(), 'careerpilot-store-guard') })
  assert.throws(() => store.abs('../escape.json'), /path escapes careerpilot\//)
  assert.throws(() => store.abs('uploads/../../escape.json'), /path escapes careerpilot\//)
  assert.equal(store.abs('facts.json').endsWith(path.join('careerpilot', 'facts.json')), true)
})
