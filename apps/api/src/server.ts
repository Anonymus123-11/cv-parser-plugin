import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createApp } from './app.js'
import { apiPackageDir, isMockMode, loadConfig } from './config.js'
import { coreStatusLine } from './core/loader.js'
import { logger } from './log.js'

/**
 * Process entry point: `.env` -> config -> app -> listen.
 *
 * Note that the server boots even when the shared core package is missing; the
 * analysis endpoints then answer `INTERNAL` with a message naming the missing
 * module instead of the process crashing on an import error.
 */

function loadDotEnv(): void {
  const envFile = join(apiPackageDir(), '.env')
  if (!existsSync(envFile)) return
  try {
    process.loadEnvFile(envFile)
    logger.info('dotenv_loaded', { file: '.env' })
  } catch {
    logger.warn('dotenv_load_failed', { file: '.env' })
  }
}

loadDotEnv()
const config = loadConfig()

const created = await createApp({ config })
const mock = isMockMode(config)

const server = created.app.listen(config.port, config.host, () => {
  logger.info('server_listening', {
    url: `http://${config.host}:${config.port}`,
    aiMode: mock ? 'mock' : 'live',
    model: config.deepseekModel,
    core: coreStatusLine(created.coreStatus),
    exportsDir: config.exportsDir,
  })
})

server.on('error', (error: NodeJS.ErrnoException) => {
  logger.error('server_error', { code: error.code ?? 'unknown' })
  process.exitCode = 1
})

function shutdown(signal: string): void {
  logger.info('server_shutdown', { signal })
  server.close(() => {
    process.exit(0)
  })
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
