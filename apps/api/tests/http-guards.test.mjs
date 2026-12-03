import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FIXTURES_DIR, postJson, startTestServer } from './helpers/harness.mjs'
import { logger as realLogger } from '../src/log.js'

const cvText = readFileSync(join(FIXTURES_DIR, 'cv-backend-dotnet.md'), 'utf8')
const jdText = readFileSync(join(FIXTURES_DIR, 'jd-backend-dotnet.txt'), 'utf8')

test('a body above the 2 MB limit is rejected with 400 BAD_REQUEST', async (t) => {
  const server = await startTestServer()
  t.after(() => server.close())

  const { status, json } = await postJson(server.baseUrl, '/api/analyze', {
    cvText: 'x'.repeat(2_100_000),
    jdText,
  })
  assert.equal(status, 400, `expected 400, body: ${JSON.stringify(json)}`)
  assert.equal(json.error.code, 'BAD_REQUEST')
  assert.match(json.error.message, /2 MB/)
})

test('malformed JSON and a non-object body are rejected with 400', async (t) => {
  const server = await startTestServer()
  t.after(() => server.close())

  const broken = await postJson(server.baseUrl, '/api/analyze', '{"cvText": ')
  assert.equal(broken.status, 400)
  assert.equal(broken.json.error.code, 'BAD_REQUEST')
  assert.match(broken.json.error.message, /not valid JSON/)

  const arrayBody = await postJson(server.baseUrl, '/api/analyze', [cvText, jdText])
  assert.equal(arrayBody.status, 400)
  assert.equal(arrayBody.json.error.code, 'BAD_REQUEST')

  const nullBody = await postJson(server.baseUrl, '/api/analyze', 'null')
  assert.equal(nullBody.status, 400)
})

test('no CV/JD/generated text ever reaches the logs', async (t) => {
  const marker = 'SENTINEL-DOCUMENT-TEXT-9f3a'
  const originalError = console.error
  const lines = []
  console.error = (...args) => {
    lines.push(args.map((value) => (typeof value === 'string' ? value : JSON.stringify(value))).join(' '))
  }
  let server
  try {
    server = await startTestServer({ logger: realLogger })
    const { status } = await postJson(server.baseUrl, '/api/agent', {
      cvText: `${cvText}\n${marker}`,
      jdText: `${jdText}\n${marker}`,
    })
    assert.equal(status, 200)
    await postJson(server.baseUrl, '/api/export', {
      applicationId: 'app-log-guard',
      format: 'markdown',
      documents: [{ name: 'cv-en', markdown: `# Doc\n\n${marker}\n` }],
    })
  } finally {
    await server?.close()
    console.error = originalError
  }

  assert.ok(lines.length > 0, 'the server should log route-level events')
  const joined = lines.join('\n')
  assert.equal(joined.includes(marker), false, 'document text must never be logged')
  assert.equal(joined.includes('nguyenvana@example.com'), false, 'CV contact details must never be logged')
  assert.equal(joined.includes('Fintech Startup'), false, 'CV employer names must never be logged')

  // Every log line is machine-parsable JSON.
  for (const line of lines) {
    assert.equal(typeof JSON.parse(line), 'object')
  }
  assert.match(joined, /"event":"http_request"/)
})

test('the logger redacts content-looking fields and truncates long values', async (t) => {
  const originalError = console.error
  const lines = []
  console.error = (...args) => lines.push(args.join(' '))
  try {
    realLogger.info('probe', {
      cvText: 'SENSITIVE-CV-PAYLOAD',
      jd: 'SENSITIVE-JD-PAYLOAD',
      note: 'y'.repeat(500),
      ok: true,
      count: 3,
    })
  } finally {
    console.error = originalError
  }

  const parsed = JSON.parse(lines[0])
  assert.equal(parsed.cvText, '<redacted>')
  assert.equal(parsed.jd, '<redacted>')
  assert.equal(parsed.note.length < 140, true)
  assert.equal(parsed.ok, true)
  assert.equal(parsed.count, 3)
  assert.equal(lines[0].includes('SENSITIVE'), false)
})
