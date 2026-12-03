import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadConfig } from '../src/config.js'
import { coreStatusLine, loadCore } from '../src/core/loader.js'
import { FIXTURES_DIR, postJson, startTestServer } from './helpers/harness.mjs'

/**
 * Integration with the real shared core (`@local/careerpilot/core`).
 *
 * The package is written in parallel by another agent, so these tests degrade
 * gracefully: they assert the defensive-import behaviour, and only run the
 * end-to-end assertions once the module is actually importable.
 */

const cvText = readFileSync(join(FIXTURES_DIR, 'cv-backend-dotnet.md'), 'utf8')
const jdText = readFileSync(join(FIXTURES_DIR, 'jd-backend-dotnet.txt'), 'utf8')

const status = await loadCore(loadConfig())
console.error(`[core-integration] ${coreStatusLine(status)}`)

test('the server boots and answers /api/health even when the core cannot be resolved', async (t) => {
  const server = await startTestServer({ useResolvedCore: true })
  t.after(() => server.close())

  const health = await fetch(`${server.baseUrl}/api/health`)
  assert.equal(health.status, 200)

  const { status: analyzeStatus, json } = await postJson(server.baseUrl, '/api/analyze', { cvText, jdText })
  if (status.ready) {
    assert.equal(analyzeStatus, 200)
    assert.equal(typeof json.score.after, 'number')
  } else {
    // Not a crash: a clear INTERNAL naming the missing module.
    assert.equal(analyzeStatus, 500)
    assert.equal(json.error.code, 'INTERNAL')
    assert.match(json.error.message, /@local\/careerpilot/)
  }
})

test('the real core analyses the fixture CV + JD', {
  skip: status.ready ? false : `core not importable yet: ${status.reason}`,
}, async (t) => {
  const server = await startTestServer({ useResolvedCore: true })
  t.after(() => server.close())

  const { status: analyzeStatus, json } = await postJson(server.baseUrl, '/api/analyze', { cvText, jdText })
  assert.equal(analyzeStatus, 200, JSON.stringify(json))
  assert.ok(json.jd.role.length > 0)
  assert.ok(json.score.before >= 0)
  assert.ok(Array.isArray(json.matchedSkills))
})

test('the real core drives /api/agent in mock mode', {
  skip: status.ready ? false : `core not importable yet: ${status.reason}`,
}, async (t) => {
  const server = await startTestServer({ useResolvedCore: true })
  t.after(() => server.close())

  const { status: agentStatus, json } = await postJson(server.baseUrl, '/api/agent', { cvText, jdText })
  assert.equal(agentStatus, 200, JSON.stringify(json))
  assert.equal(json.mode, 'mock')
  assert.ok(json.cv.documents.en.markdown.length > 0)
  assert.ok(json.cv.documents.vi.markdown.length > 0)
  assert.ok(json.letter.body.en.length > 0)
})

test('the real core writer backs /api/export (markdown + DOCX)', {
  skip: status.ready ? false : `core not importable yet: ${status.reason}`,
}, async (t) => {
  const server = await startTestServer({ useResolvedCore: true })
  t.after(() => server.close())

  const { status: exportStatus, json } = await postJson(server.baseUrl, '/api/export', {
    applicationId: 'app-real-core',
    format: 'docx',
    documents: [{ name: 'cv-en', markdown: '# Nguyen Van A\n\n- Built REST APIs.\n' }],
  })
  assert.equal(exportStatus, 200, JSON.stringify(json))
  assert.deepEqual(json.files.map((file) => file.name).sort(), ['cv-en.docx', 'cv-en.md'])

  const download = await fetch(`${server.baseUrl}/api/export/app-real-core/cv-en.docx`)
  assert.equal(download.status, 200)
  const bytes = Buffer.from(await download.arrayBuffer())
  assert.ok(bytes.byteLength > 0)
  assert.equal(bytes.subarray(0, 2).toString('utf8'), 'PK', 'a DOCX must be a zip container')
})
