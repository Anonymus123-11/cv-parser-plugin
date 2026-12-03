import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FIXTURES_DIR, postJson, startTestServer } from './helpers/harness.mjs'
import { DeepSeekClient } from '../src/deepseek-client.js'

const cvText = readFileSync(join(FIXTURES_DIR, 'cv-backend-dotnet.md'), 'utf8')
const jdText = readFileSync(join(FIXTURES_DIR, 'jd-backend-dotnet.txt'), 'utf8')

function toolCallsCompletion(calls) {
  return {
    choices: [{
      message: {
        role: 'assistant',
        content: '',
        tool_calls: calls.map((call, index) => ({
          id: call.id ?? `call_${index}`,
          type: 'function',
          function: { name: call.name, arguments: typeof call.arguments === 'string' ? call.arguments : JSON.stringify(call.arguments ?? {}) },
        })),
      },
      finish_reason: 'tool_calls',
    }],
  }
}

function contentCompletion(content) {
  return { choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] }
}

/** A stubbed DeepSeek endpoint: the live loop runs for real, no network is used. */
function stubFetch(script) {
  const requests = []
  const impl = async (url, init) => {
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null
    requests.push({ url: String(url), body })
    const step = script[Math.min(requests.length - 1, script.length - 1)]
    const payload = typeof step === 'function' ? step(requests.length, body) : step
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
  return { impl, requests }
}

function clientFor(fetchImpl) {
  return new DeepSeekClient({
    apiKey: 'sk-test-not-a-real-key',
    model: 'deepseek-chat',
    fetchImpl,
  })
}

test('live mode: model tool call -> real core -> final bilingual message', async (t) => {
  const { impl, requests } = stubFetch([
    toolCallsCompletion([{ name: 'prepare_application', arguments: { language: 'both', tone: 'concise' } }]),
    contentCompletion('{"en":"Your CV and letter are ready.","vi":"CV và thư đã sẵn sàng."}'),
  ])
  const server = await startTestServer({
    env: { DEEPSEEK_API_KEY: 'sk-test-not-a-real-key' },
    client: clientFor(impl),
  })
  t.after(() => server.close())

  const { status, json } = await postJson(server.baseUrl, '/api/agent', { cvText, jdText })
  assert.equal(status, 200, `expected 200, body: ${JSON.stringify(json)}`)

  assert.equal(json.mode, 'live')
  assert.equal(json.toolCalls.length, 1)
  assert.equal(json.toolCalls[0].name, 'prepare_application')
  assert.equal(json.toolCalls[0].mock, undefined)
  assert.equal(json.toolCalls[0].arguments.cvText, '<server-injected>')
  assert.match(json.toolCalls[0].resultSummary, /ATS coverage/)

  assert.equal(json.message.en, 'Your CV and letter are ready.')
  assert.equal(json.message.vi, 'CV và thư đã sẵn sàng.')
  assert.ok(json.cv.documents.en.markdown.length > 0)
  assert.ok(json.letter.body.vi.length > 0)

  // Exactly two rounds: one tool round, then the final answer.
  assert.equal(requests.length, 2)
  const first = requests[0].body
  assert.equal(first.model, 'deepseek-chat')
  assert.equal(first.tool_choice, 'auto')
  assert.equal(first.stream, false)
  assert.equal(first.tools.length, 3)
  assert.deepEqual(first.tools.map((tool) => tool.function.name).sort(),
    ['prepare_application', 'tailor_cv', 'write_application_letter'])
  for (const tool of first.tools) {
    assert.equal(tool.type, 'function')
    assert.equal('cvText' in tool.function.parameters.properties, false,
      'cvText must not be offered to the model: the server injects it')
    assert.equal('jdText' in tool.function.parameters.properties, false)
  }

  // The deterministic preview is sent instead of the raw CV, so no document text
  // travels to the provider.
  const userMessage = first.messages.find((message) => message.role === 'user')
  assert.equal(userMessage.content.includes('nguyenvana@example.com'), false)
  assert.equal(first.messages[0].role, 'system')

  // The assistant tool call and the tool result are both fed back.
  const second = requests[1].body
  assert.ok(second.messages.some((message) => message.role === 'assistant' && Array.isArray(message.tool_calls)))
  assert.ok(second.messages.some((message) => message.role === 'tool' && /ok/.test(message.content)))
})

test('live mode: a failing tool call becomes a warning, not a 500', async (t) => {
  const { impl } = stubFetch([
    toolCallsCompletion([{ name: 'tailor_cv', arguments: { language: 'fr' } }]),
    contentCompletion('{"en":"Partial result.","vi":"Kết quả một phần."}'),
  ])
  const server = await startTestServer({
    env: { DEEPSEEK_API_KEY: 'sk-test-not-a-real-key' },
    client: clientFor(impl),
  })
  t.after(() => server.close())

  const { status, json } = await postJson(server.baseUrl, '/api/agent', { cvText, jdText })
  assert.equal(status, 200)
  assert.equal(json.mode, 'live')

  const warnings = json.warnings.join('\n')
  assert.match(warnings, /tool_failure/)
  assert.match(warnings, /language must be one of/)
  assert.match(warnings, /deterministic_fallback/)

  assert.equal(json.toolCalls[0].resultSummary.startsWith('failed:'), true)
  // The response is still complete thanks to the deterministic fallback.
  assert.ok(json.cv.documents.en.markdown.length > 0)
  assert.ok(json.letter.body.en.length > 0)
})

test('live mode: an unregistered tool name is rejected without crashing', async (t) => {
  const { impl } = stubFetch([
    toolCallsCompletion([{ name: 'delete_everything', arguments: {} }]),
    contentCompletion('{"en":"Nothing to do.","vi":"Không có gì để làm."}'),
  ])
  const server = await startTestServer({
    env: { DEEPSEEK_API_KEY: 'sk-test-not-a-real-key' },
    client: clientFor(impl),
  })
  t.after(() => server.close())

  const { status, json } = await postJson(server.baseUrl, '/api/agent', { cvText, jdText })
  assert.equal(status, 200)
  assert.match(json.warnings.join('\n'), /tool_failure: delete_everything/)
})

test('live mode stops after 6 tool rounds and records the cap', async (t) => {
  const { impl, requests } = stubFetch([
    toolCallsCompletion([{ name: 'tailor_cv', arguments: {} }]),
  ])
  const server = await startTestServer({
    env: { DEEPSEEK_API_KEY: 'sk-test-not-a-real-key' },
    client: clientFor(impl),
  })
  t.after(() => server.close())

  const { status, json } = await postJson(server.baseUrl, '/api/agent', {
    cvText,
    jdText,
    goal: 'tailor_cv',
  })
  assert.equal(status, 200)
  assert.equal(requests.length, 6, 'the loop must stop at config.maxToolRounds')
  assert.match(json.warnings.join('\n'), /tool_round_cap/)
  assert.ok(json.cv.documents.vi.markdown.length > 0)
  assert.ok(json.letter.subject.en.length > 0)
})
