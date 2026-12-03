import test from 'node:test'
import assert from 'node:assert/strict'
import { startTestServer } from './helpers/harness.mjs'

test('GET /api/health returns the documented shape in mock mode', async (t) => {
  const server = await startTestServer()
  t.after(() => server.close())

  const response = await fetch(`${server.baseUrl}/api/health`)
  assert.equal(response.status, 200)
  assert.match(String(response.headers.get('content-type')), /application\/json/)

  const body = await response.json()
  assert.deepEqual(Object.keys(body).sort(), ['ai', 'ok', 'version'])
  assert.equal(body.ok, true)
  assert.deepEqual(Object.keys(body.ai).sort(), ['configured', 'mock'])
  assert.equal(body.ai.configured, false)
  assert.equal(body.ai.mock, true)
  assert.equal(typeof body.version, 'string')
  assert.ok(body.version.length > 0)
})

test('health reports configured + not-mock when DEEPSEEK_API_KEY is set', async (t) => {
  const server = await startTestServer({
    env: { DEEPSEEK_API_KEY: 'sk-test-not-a-real-key' },
    client: null,
  })
  t.after(() => server.close())

  const body = await (await fetch(`${server.baseUrl}/api/health`)).json()
  assert.equal(body.ai.configured, true)
  assert.equal(body.ai.mock, false)
})

test('CORS allows http://localhost:5173 and rejects other origins', async (t) => {
  const server = await startTestServer()
  t.after(() => server.close())

  const allowed = await fetch(`${server.baseUrl}/api/health`, {
    headers: { origin: 'http://localhost:5173' },
  })
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173')

  const preflight = await fetch(`${server.baseUrl}/api/agent`, {
    method: 'OPTIONS',
    headers: {
      origin: 'http://localhost:5173',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type',
    },
  })
  assert.equal(preflight.status, 204)
  assert.match(String(preflight.headers.get('access-control-allow-methods')), /POST/)

  const blocked = await fetch(`${server.baseUrl}/api/health`, { headers: { origin: 'http://evil.example' } })
  assert.equal(blocked.headers.get('access-control-allow-origin'), null)
})

test('unknown routes answer 404 with the documented error envelope', async (t) => {
  const server = await startTestServer()
  t.after(() => server.close())

  const response = await fetch(`${server.baseUrl}/api/nope`)
  assert.equal(response.status, 404)
  const body = await response.json()
  assert.equal(body.error.code, 'NOT_FOUND')
  assert.equal(typeof body.error.message, 'string')
})
