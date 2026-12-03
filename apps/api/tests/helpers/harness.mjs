import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../../src/config.js'
import { createApp } from '../../src/app.js'
import { silentLogger } from '../../src/log.js'
import fakeCore from '../fixtures/fake-core.mjs'

/**
 * Test harness: boots the real Express app on an ephemeral port with either the
 * stub core (default) or the real `@local/careerpilot/core`, and points the data
 * directory at a throwaway folder inside the workspace.
 */

const here = dirname(fileURLToPath(import.meta.url))
export const TESTS_DIR = resolve(here, '..')
export const API_DIR = resolve(TESTS_DIR, '..')
export const FIXTURES_DIR = join(TESTS_DIR, 'fixtures')
const TMP_ROOT = join(API_DIR, '.tmp-tests')

export async function startTestServer(options = {}) {
  mkdirSync(TMP_ROOT, { recursive: true })
  const dataDir = mkdtempSync(join(TMP_ROOT, 'run-'))

  const env = {
    ...process.env,
    DEEPSEEK_API_KEY: '',
    CAREERPILOT_DATA_DIR: dataDir,
    PORT: '0',
    ...options.env,
  }
  const config = loadConfig(env)

  const appOptions = { config, logger: options.logger ?? silentLogger }
  if (!options.useResolvedCore) appOptions.core = options.core ?? fakeCore
  if (Object.hasOwn(options, 'client')) appOptions.client = options.client
  if (options.fetchImpl) appOptions.fetchImpl = options.fetchImpl

  const created = await createApp(appOptions)
  const server = created.app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('server did not bind a TCP port')

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    config,
    created,
    dataDir,
    exportsDir: config.exportsDir,
    async close() {
      const closed = new Promise((done) => server.close(done))
      server.closeAllConnections?.()
      await closed
      rmSync(dataDir, { recursive: true, force: true })
    },
  }
}

export async function postJson(baseUrl, path, body, headers = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  const text = await response.text()
  let json = null
  try {
    json = text.length > 0 ? JSON.parse(text) : null
  } catch {
    json = null
  }
  return { response, status: response.status, text, json, headers: response.headers }
}
