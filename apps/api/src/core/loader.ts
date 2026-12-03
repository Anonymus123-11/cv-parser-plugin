import { isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ApiError, shortMessage } from '../errors.js'
import type { Config } from '../config.js'
import type { CoreModule } from '../types.js'

/**
 * Defensive loader for the shared core engine.
 *
 * The core package (`@local/careerpilot`, subpath `/core`) is authored in
 * parallel. A missing or incomplete module must never crash the server at boot:
 * we resolve it lazily, and the routes translate "not ready" into a clear
 * `INTERNAL` error instead.
 */

const REQUIRED_FUNCTIONS = [
  'parseJd',
  'parseCv',
  'scoreCvAgainstJd',
  'tailorCv',
  'writeApplicationLetter',
  'prepareApplication',
] as const

export type CoreStatus =
  | { ready: true; specifier: string; override: boolean }
  | { ready: false; reason: string; tried: string[] }

type CacheEntry = { status: CoreStatus; module: CoreModule | null }

let cache: CacheEntry | null = null
let inFlight: Promise<CacheEntry> | null = null

function toSpecifier(value: string, repoRoot: string): string {
  if (value.startsWith('.') || isAbsolute(value)) {
    return pathToFileURL(resolve(repoRoot, value)).href
  }
  return value
}

function candidateSpecifiers(config: Config): { specifiers: string[]; override: boolean } {
  const specifiers: string[] = []
  if (config.coreModuleOverride) specifiers.push(toSpecifier(config.coreModuleOverride, config.repoRoot))
  specifiers.push('@local/careerpilot/core')
  // Fallback that does not depend on the package `exports` map being updated yet.
  specifiers.push(pathToFileURL(join(config.repoRoot, 'plugins', 'careerpilot', 'src', 'index.js')).href)
  return { specifiers, override: config.coreModuleOverride.length > 0 }
}

function validateModule(loaded: unknown): { ok: true; module: CoreModule } | { ok: false; reason: string } {
  if (loaded === null || typeof loaded !== 'object') {
    return { ok: false, reason: 'module resolved but exported no namespace object' }
  }
  const namespace = loaded as Record<string, unknown>
  const missing = REQUIRED_FUNCTIONS.filter((name) => typeof namespace[name] !== 'function')
  if (missing.length > 0) {
    return { ok: false, reason: `module is missing functions: ${missing.join(', ')}` }
  }
  return { ok: true, module: namespace as unknown as CoreModule }
}

type Attempt = { ok: true; module: CoreModule } | { ok: false; reason: string }

async function attempt(specifier: string): Promise<Attempt> {
  try {
    const imported: unknown = await import(specifier)
    const direct = validateModule(imported)
    if (direct.ok) return { ok: true, module: direct.module }
    // A CommonJS build may hide everything behind `default`.
    const wrapped = validateModule((imported as { default?: unknown } | null)?.default)
    if (wrapped.ok) return { ok: true, module: wrapped.module }
    return { ok: false, reason: direct.reason }
  } catch (error) {
    return { ok: false, reason: `import failed: ${shortMessage(error, 140)}` }
  }
}

async function resolveCore(config: Config): Promise<CacheEntry> {
  const { specifiers, override } = candidateSpecifiers(config)
  const failures: string[] = []

  for (const specifier of specifiers) {
    const result = await attempt(specifier)
    if (result.ok) {
      return {
        status: { ready: true, specifier, override },
        module: result.module,
      }
    }
    failures.push(result.reason)
  }

  return {
    status: {
      ready: false,
      reason: failures.join(' | ') || 'no candidate module could be imported',
      tried: specifiers,
    },
    module: null,
  }
}

export async function loadCore(config: Config): Promise<CoreStatus> {
  if (cache) return cache.status
  if (!inFlight) {
    inFlight = resolveCore(config).then((entry) => {
      cache = entry
      inFlight = null
      return entry
    })
  }
  const entry = await inFlight
  return entry.status
}

export async function getCore(config: Config): Promise<CoreModule> {
  const status = await loadCore(config)
  if (!status.ready) {
    throw new ApiError(
      'INTERNAL',
      'The shared core engine (@local/careerpilot/core) is not available yet. '
        + `Reason: ${status.reason}. Tried: ${status.tried.join(', ')}.`,
      { tried: status.tried },
    )
  }
  if (!cache?.module) {
    throw new ApiError('INTERNAL', 'The shared core engine reported ready but no module was cached.')
  }
  return cache.module
}

/** Test-only: forget the cached resolution (e.g. after installing the core). */
export function resetCoreLoader(): void {
  cache = null
  inFlight = null
}

export function coreStatusLine(status: CoreStatus): string {
  return status.ready ? `ready via ${status.specifier}` : `unavailable (${status.reason})`
}
