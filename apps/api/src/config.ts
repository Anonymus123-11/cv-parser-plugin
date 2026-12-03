import { existsSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Directory holding this module: `<repo>/apps/api/src` (dev) or `<repo>/apps/api/dist` (build). */
const MODULE_DIR = dirname(fileURLToPath(import.meta.url))

/** `<repo>/apps/api`. */
export function apiPackageDir(): string {
  return resolve(MODULE_DIR, '..')
}

/**
 * Walk up from this module until the pnpm workspace root is found, so the data
 * directory never depends on the shell's current working directory.
 */
export function findRepoRoot(start: string = MODULE_DIR): string {
  let dir = resolve(start)
  for (;;) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir
    const parent = dirname(dir)
    if (parent === dir) return resolve(start)
    dir = parent
  }
}

function nonEmpty(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(nonEmpty(value), 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function resolveFromRepo(value: string, repoRoot: string): string {
  return isAbsolute(value) ? resolve(value) : resolve(repoRoot, value)
}

/** Hard contract limit from docs/API.md: 6 tool-call rounds, never more. */
export const MAX_TOOL_ROUNDS = 6

export type Config = {
  port: number
  host: string
  version: string
  deepseekApiKey: string
  deepseekModel: string
  deepseekBaseUrl: string
  aiTimeoutMs: number
  maxToolRounds: number
  bodyLimit: string
  corsOrigins: string[]
  repoRoot: string
  dataDir: string
  exportsDir: string
  /** Set when `CAREERPILOT_CORE_MODULE` overrides the installed core package. */
  coreModuleOverride: string
}

function readVersion(): string {
  try {
    const raw = readFileSync(join(apiPackageDir(), 'package.json'), 'utf8')
    const parsed = JSON.parse(raw) as { version?: unknown }
    return typeof parsed.version === 'string' ? parsed.version : '0.0.0'
  } catch {
    return '0.0.0'
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const repoRoot = findRepoRoot()
  const dataDir = nonEmpty(env.CAREERPILOT_DATA_DIR)
    ? resolveFromRepo(nonEmpty(env.CAREERPILOT_DATA_DIR), repoRoot)
    : join(repoRoot, 'data')
  const corsOrigins = nonEmpty(env.CORS_ORIGINS)
    ? nonEmpty(env.CORS_ORIGINS).split(',').map((origin) => origin.trim()).filter(Boolean)
    : ['http://localhost:5173']

  return {
    port: positiveInt(env.PORT, 4000),
    host: nonEmpty(env.HOST) || '127.0.0.1',
    version: readVersion(),
    deepseekApiKey: nonEmpty(env.DEEPSEEK_API_KEY),
    deepseekModel: nonEmpty(env.DEEPSEEK_MODEL) || 'deepseek-chat',
    deepseekBaseUrl: nonEmpty(env.DEEPSEEK_BASE_URL) || 'https://api.deepseek.com',
    aiTimeoutMs: positiveInt(env.AI_TIMEOUT_MS, 60_000),
    maxToolRounds: MAX_TOOL_ROUNDS,
    bodyLimit: '2mb',
    corsOrigins,
    repoRoot,
    dataDir,
    exportsDir: join(dataDir, 'runtime', 'exports'),
    coreModuleOverride: nonEmpty(env.CAREERPILOT_CORE_MODULE),
  }
}

/** `true` when the server has no key and therefore runs the deterministic mock path. */
export function isMockMode(config: Config): boolean {
  return config.deepseekApiKey.length === 0
}
