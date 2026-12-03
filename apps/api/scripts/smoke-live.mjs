/**
 * Live smoke test for the built API (`npm run build` first).
 *
 * Starts `dist/server.js` on a private port in MOCK mode (no DEEPSEEK_API_KEY),
 * walks the four endpoints, and prints a redacted report: shapes, counts and
 * byte lengths only — never CV, JD or generated document text. The child is
 * spawned with file descriptors instead of pipes so it also works in a sandbox
 * that refuses piped stdio.
 *
 * Usage: node scripts/smoke-live.mjs
 */

import { spawn } from 'node:child_process'
import { closeSync, existsSync, openSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const API_DIR = fileURLToPath(new URL('..', import.meta.url))
const PORT = Number(process.env['SMOKE_PORT'] ?? 4100)
const BASE = `http://127.0.0.1:${PORT}/api`
const LOG_PATH = join(API_DIR, 'smoke-server.log')

const report = []
const say = (line = '') => {
  report.push(line)
  process.stdout.write(`${line}\n`)
}

function startServer() {
  rmSync(LOG_PATH, { force: true })
  const fd = openSync(LOG_PATH, 'w')
  const child = spawn(process.execPath, ['dist/server.js'], {
    cwd: API_DIR,
    stdio: ['ignore', 'ignore', fd],
    windowsHide: true,
    env: { ...process.env, PORT: String(PORT), DEEPSEEK_API_KEY: '' },
  })
  return { child, closeLog: () => closeSync(fd) }
}

async function waitForHealth(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE}/health`)
      if (response.ok) return await response.json()
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('server did not become healthy')
}

async function postJson(path, body) {
  const response = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: response.status, json: await response.json() }
}

const { child, closeLog } = startServer()
try {
  const health = await waitForHealth()
  say('--- GET /api/health')
  say(JSON.stringify(health))

  const cvText = readFileSync(join(API_DIR, 'tests/fixtures/cv-backend-dotnet.md'), 'utf8')
  const jdText = readFileSync(join(API_DIR, 'tests/fixtures/jd-backend-dotnet.txt'), 'utf8')
  say()
  say(`--- request sizes: cvText=${cvText.length} chars, jdText=${jdText.length} chars (content not printed)`)

  const analysis = await postJson('/analyze', { cvText, jdText, language: 'both' })
  say()
  say('--- POST /api/analyze (deterministic, no LLM)')
  say(`status=${analysis.status} keys=${Object.keys(analysis.json).join(',')}`)
  say(`role=${analysis.json.jd.role} seniority=${analysis.json.jd.seniority} score ${analysis.json.score.before} -> ${analysis.json.score.after}`)
  say(`matched=${analysis.json.matchedSkills.length} missing=${analysis.json.missingSkills.length} gaps=${analysis.json.gaps.length} warnings=${analysis.json.warnings.length}`)
  say(`documents field present: ${Object.hasOwn(analysis.json, 'documents')}`)

  const agent = await postJson('/agent', {
    cvText,
    jdText,
    language: 'both',
    goal: 'prepare_application',
    tone: 'concise',
    companyName: 'Example Fintech',
    recipientName: 'Hiring Manager',
  })
  say()
  say('--- POST /api/agent (mock mode, no network)')
  say(`status=${agent.status} mode=${agent.json.mode} toolCalls=${agent.json.toolCalls.length}`)
  say(`tool names: ${agent.json.toolCalls.map((call) => call.name).join(', ')}`)
  say(`mock flags: ${agent.json.toolCalls.map((call) => call.mock).join(', ')} | injected cvText: ${agent.json.toolCalls.map((call) => call.arguments.cvText).join(', ')}`)
  say(`cv markdown chars en/vi: ${agent.json.cv.documents.en.markdown.length}/${agent.json.cv.documents.vi.markdown.length}`)
  say(`letter body chars en: ${agent.json.letter.body.en.length} | subject en: ${agent.json.letter.subject.en}`)
  say(`score ${agent.json.cv.score.before} -> ${agent.json.cv.score.after} | warnings=${agent.json.warnings.length} (${agent.json.warnings.join(', ')})`)
  say(`message.en (first 60 chars): ${agent.json.message.en.slice(0, 60)}...`)

  const exported = await postJson('/export', {
    applicationId: 'smoke-app-1',
    format: 'all',
    documents: [
      { name: 'cv-en', markdown: agent.json.cv.documents.en.markdown },
      { name: 'letter-vi', markdown: agent.json.letter.documents.vi.markdown },
    ],
  })
  say()
  say('--- POST /api/export (format=all)')
  say(`status=${exported.status} dir=${exported.json.dir}`)
  say(`files: ${exported.json.files.map((file) => `${file.name}:${file.bytes}B`).join(' ')}`)
  say(`warnings: ${exported.json.warnings.length > 0 ? exported.json.warnings.join(' | ') : '(none)'}`)

  const download = await fetch(`${BASE}/export/smoke-app-1/cv-en.md`)
  const bytes = Buffer.from(await download.arrayBuffer())
  say()
  say('--- GET /api/export/smoke-app-1/cv-en.md')
  say(`status=${download.status} content-type=${download.headers.get('content-type')} bytes=${bytes.byteLength}`)
  say(`content-disposition=${download.headers.get('content-disposition')} nosniff=${download.headers.get('x-content-type-options')}`)

  say()
  say('--- GET traversal attempts (must never be 200)')
  for (const attempt of ['%2e%2e%2f%2e%2e%2fpackage.json', '..%5C..%5Cpackage.json', 'cv-en.md%00.png']) {
    const response = await fetch(`${BASE}/export/smoke-app-1/${attempt}`)
    const body = await response.text()
    let code = 'n/a'
    try {
      code = JSON.parse(body).error?.code ?? 'n/a'
    } catch {
      code = 'non-json'
    }
    const leaked = /packages:|workspace:\*/.test(body)
    say(`  ${attempt} -> ${response.status} ${code} leakedRepoContent=${leaked}`)
  }
} catch (error) {
  say(`SMOKE FAILED: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
} finally {
  child.kill('SIGTERM')
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      resolve()
    }, 3000)
    child.once('exit', () => {
      clearTimeout(timer)
      resolve()
    })
  })
  closeLog()
  say()
  say('--- server log (stderr, JSON lines; no document text by design)')
  const log = existsSync(LOG_PATH) ? readFileSync(LOG_PATH, 'utf8') : ''
  for (const line of log.split('\n').filter((entry) => entry.trim() !== '').slice(0, 14)) say(line)
}
