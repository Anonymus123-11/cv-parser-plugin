import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FIXTURES_DIR, postJson, startTestServer } from './helpers/harness.mjs'
import { DeepSeekClient } from '../src/deepseek-client.js'

const cvText = readFileSync(join(FIXTURES_DIR, 'cv-backend-dotnet.md'), 'utf8')
const jdText = readFileSync(join(FIXTURES_DIR, 'jd-backend-dotnet.txt'), 'utf8')

test('POST /api/agent runs end-to-end in mock mode without touching the network', async (t) => {
  const networkCalls = []
  const server = await startTestServer({
    fetchImpl: async (...args) => {
      networkCalls.push(args)
      throw new Error('network access is forbidden in mock mode')
    },
  })
  t.after(() => server.close())

  assert.equal(server.created.client, null, 'mock mode must not construct a DeepSeek client')

  const { status, json } = await postJson(server.baseUrl, '/api/agent', {
    cvText,
    jdText,
    language: 'both',
    goal: 'prepare_application',
    tone: 'concise',
    companyName: 'Example Fintech',
    recipientName: 'Hiring Manager',
  })
  assert.equal(status, 200, `expected 200, body: ${JSON.stringify(json)}`)

  assert.equal(json.mode, 'mock')
  assert.deepEqual(Object.keys(json).sort(), ['cv', 'letter', 'message', 'mode', 'toolCalls', 'warnings'])

  // toolCalls are labelled synthetic and never claim a model was involved.
  assert.ok(Array.isArray(json.toolCalls) && json.toolCalls.length > 0)
  for (const call of json.toolCalls) {
    assert.equal(call.mock, true)
    assert.equal(typeof call.name, 'string')
    assert.equal(typeof call.resultSummary, 'string')
  }
  assert.deepEqual(json.toolCalls[0].arguments.cvText, '<server-injected>')
  assert.deepEqual(json.toolCalls[0].arguments.jdText, '<server-injected>')

  // cv / letter carry both languages.
  assert.ok(json.cv.documents.en.markdown.length > 0)
  assert.ok(json.cv.documents.vi.markdown.length > 0)
  assert.notEqual(json.cv.documents.en.markdown, json.cv.documents.vi.markdown)
  assert.ok(json.letter.subject.en.length > 0)
  assert.ok(json.letter.subject.vi.length > 0)
  assert.ok(json.letter.body.en.length > 0)
  assert.ok(json.letter.body.vi.length > 0)
  assert.equal(json.letter.subject.en.includes('Example Fintech'), true)

  // The bilingual message must not pretend an AI call happened.
  assert.ok(json.message.en.length > 0 && json.message.vi.length > 0)
  assert.match(json.message.en, /mock/i)
  assert.match(json.message.vi, /mô phỏng/i)

  const warnings = json.warnings.join('\n')
  assert.match(warnings, /mock_mode/)
  assert.match(warnings, /no AI request/i)

  assert.equal(networkCalls.length, 0, 'mock mode must make zero network calls')
})

test('POST /api/agent validates goal, tone and unknown fields', async (t) => {
  const server = await startTestServer()
  t.after(() => server.close())

  const badGoal = await postJson(server.baseUrl, '/api/agent', { cvText, jdText, goal: 'apply_automatically' })
  assert.equal(badGoal.status, 400)
  assert.equal(badGoal.json.error.code, 'BAD_REQUEST')
  assert.deepEqual(badGoal.json.error.details.allowed, ['tailor_cv', 'write_application_letter', 'prepare_application'])

  const badTone = await postJson(server.baseUrl, '/api/agent', { cvText, jdText, tone: 'aggressive' })
  assert.equal(badTone.status, 400)

  const unknownField = await postJson(server.baseUrl, '/api/agent', { cvText, jdText, apiKey: 'sk-leak' })
  assert.equal(unknownField.status, 400)
  assert.match(unknownField.json.error.message, /apiKey/)

  const oversizedJd = await postJson(server.baseUrl, '/api/agent', { cvText, jdText: 'j'.repeat(40_001) })
  assert.equal(oversizedJd.status, 400)
  assert.equal(oversizedJd.json.error.details.field, 'jdText')
})

test('POST /api/agent maps an upstream 401 to 503 AI_UNAVAILABLE (stubbed fetch, no network)', async (t) => {
  const client = new DeepSeekClient({
    apiKey: 'sk-test-not-a-real-key',
    model: 'deepseek-chat',
    // The stub returns a provider 401, so the real error mapping is exercised.
    fetchImpl: async () => new Response(
      JSON.stringify({ error: { type: 'authentication_error', message: 'invalid api key' } }),
      { status: 401, headers: { 'content-type': 'application/json' } },
    ),
  })
  const server = await startTestServer({
    env: { DEEPSEEK_API_KEY: 'sk-test-not-a-real-key' },
    client,
  })
  t.after(() => server.close())

  const { status, json } = await postJson(server.baseUrl, '/api/agent', { cvText, jdText })
  assert.equal(status, 503, `expected 503, body: ${JSON.stringify(json)}`)
  assert.equal(json.error.code, 'AI_UNAVAILABLE')
  assert.match(json.error.message, /401/)
  assert.match(json.error.message, /DEEPSEEK_API_KEY/)
})
