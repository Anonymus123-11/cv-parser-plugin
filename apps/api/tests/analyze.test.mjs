import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FIXTURES_DIR, postJson, startTestServer } from './helpers/harness.mjs'

const cvText = readFileSync(join(FIXTURES_DIR, 'cv-backend-dotnet.md'), 'utf8')
const jdText = readFileSync(join(FIXTURES_DIR, 'jd-backend-dotnet.txt'), 'utf8')

test('POST /api/analyze returns the deterministic preview for a fixture CV + JD', async (t) => {
  const server = await startTestServer()
  t.after(() => server.close())

  const { status, json } = await postJson(server.baseUrl, '/api/analyze', { cvText, jdText })
  assert.equal(status, 200, `expected 200, body: ${JSON.stringify(json)}`)

  assert.deepEqual(Object.keys(json).sort(), ['gaps', 'jd', 'matchedSkills', 'missingSkills', 'score', 'warnings'])
  // No documents, no LLM: the preview shape from docs/API.md.
  assert.equal(json.documents, undefined)

  assert.equal(typeof json.jd.role, 'string')
  assert.equal(typeof json.jd.seniority, 'string')
  assert.ok(Array.isArray(json.jd.mustHave))
  assert.ok(Array.isArray(json.jd.keywords))

  assert.equal(typeof json.score.before, 'number')
  assert.equal(typeof json.score.after, 'number')
  assert.ok(json.score.after >= json.score.before, 'tailoring must not lower ATS coverage')

  assert.ok(Array.isArray(json.matchedSkills) && json.matchedSkills.length > 0)
  assert.ok(Array.isArray(json.missingSkills))
  assert.ok(Array.isArray(json.gaps))
  for (const gap of json.gaps) {
    assert.equal(typeof gap.skill, 'string')
    assert.equal(typeof gap.where, 'string')
  }
  assert.ok(Array.isArray(json.warnings))
})

test('POST /api/analyze defaults language to "both" and accepts an explicit targetRole', async (t) => {
  const server = await startTestServer()
  t.after(() => server.close())

  const { status, json } = await postJson(server.baseUrl, '/api/analyze', {
    cvText,
    jdText,
    language: 'vi',
    targetRole: 'Backend Developer',
  })
  assert.equal(status, 200)
  assert.equal(typeof json.score.after, 'number')
})

test('POST /api/analyze rejects unknown fields, missing text and oversized text', async (t) => {
  const server = await startTestServer()
  t.after(() => server.close())

  const unknownField = await postJson(server.baseUrl, '/api/analyze', { cvText, jdText, temperature: 0.2 })
  assert.equal(unknownField.status, 400)
  assert.equal(unknownField.json.error.code, 'BAD_REQUEST')

  const missing = await postJson(server.baseUrl, '/api/analyze', { cvText })
  assert.equal(missing.status, 400)
  assert.equal(missing.json.error.code, 'BAD_REQUEST')
  assert.match(missing.json.error.message, /jdText/)

  const oversized = await postJson(server.baseUrl, '/api/analyze', { cvText: 'x'.repeat(200_001), jdText })
  assert.equal(oversized.status, 400)
  assert.equal(oversized.json.error.code, 'BAD_REQUEST')
  assert.equal(oversized.json.error.details.field, 'cvText')

  const badEnum = await postJson(server.baseUrl, '/api/analyze', { cvText, jdText, language: 'fr' })
  assert.equal(badEnum.status, 400)
  assert.deepEqual(badEnum.json.error.details.allowed, ['en', 'vi', 'both'])
})

test('POST /api/analyze requires a JSON content type', async (t) => {
  const server = await startTestServer()
  t.after(() => server.close())

  const response = await fetch(`${server.baseUrl}/api/analyze`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: JSON.stringify({ cvText, jdText }),
  })
  assert.equal(response.status, 400)
  const body = await response.json()
  assert.equal(body.error.code, 'BAD_REQUEST')
})
