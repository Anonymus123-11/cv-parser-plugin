import express, { type Express, type NextFunction, type Request, type Response } from 'express'
import { isMockMode, loadConfig, type Config } from './config.js'
import { ApiError, badRequest, notFound } from './errors.js'
import { logger as defaultLogger, type Logger } from './log.js'
import { coreStatusLine, getCore, loadCore, type CoreStatus } from './core/loader.js'
import { DeepSeekClient } from './deepseek-client.js'
import type { CoreModule } from './types.js'
import { createApiRouter } from './http/routes/api-router.js'
import { createExportRouter } from './http/routes/export-router.js'
import type { RouteDeps } from './http/async-handler.js'

/**
 * Builds the Express application.
 *
 * Everything external is injectable (`config`, `core`, `client`, `fetchImpl`)
 * so tests can run the full HTTP surface with a stub core and prove that mock
 * mode never touches the network.
 */

export type CreateAppOptions = {
  config?: Config
  core?: CoreModule | null
  client?: DeepSeekClient | null
  fetchImpl?: typeof fetch
  logger?: Logger
}

export type CreatedApp = {
  app: Express
  config: Config
  core: CoreModule | null
  client: DeepSeekClient | null
  coreStatus: CoreStatus
  logger: Logger
}

function corsMiddleware(origins: readonly string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const origin = req.headers.origin
    if (typeof origin === 'string' && (origins.includes(origin) || origins.includes('*'))) {
      res.setHeader('access-control-allow-origin', origin)
      res.setHeader('vary', 'Origin')
      res.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS')
      res.setHeader('access-control-allow-headers', 'content-type')
      res.setHeader('access-control-max-age', '600')
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end()
      return
    }
    next()
  }
}

function requestLogger(logger: Logger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const startedAt = Date.now()
    res.on('finish', () => {
      // Only the route shape and status: no bodies, no query strings.
      logger.info('http_request', {
        method: req.method,
        route: req.path,
        status: res.statusCode,
        durationMs: Date.now() - startedAt,
      })
    })
    next()
  }
}

type BodyParserError = { type?: unknown; status?: unknown; body?: unknown }

function bodyParserCode(error: unknown): ApiError | null {
  const typed = error as BodyParserError | null
  const type = typed && typeof typed === 'object' ? typed.type : undefined
  if (type === 'entity.too.large') {
    return badRequest('The request body exceeds the 2 MB limit.')
  }
  if (type === 'entity.parse.failed' || (error instanceof SyntaxError && 'body' in error)) {
    return badRequest('The request body is not valid JSON.')
  }
  if (type === 'encoding.unsupported' || type === 'charset.unsupported') {
    return badRequest('The request body must be UTF-8 encoded JSON.')
  }
  return null
}

function errorHandler(logger: Logger) {
  return (error: unknown, req: Request, res: Response, next: NextFunction): void => {
    if (res.headersSent) {
      next(error)
      return
    }

    const parserError = bodyParserCode(error)
    const apiError = error instanceof ApiError ? error : parserError

    if (apiError) {
      logger.warn('api_error', {
        code: apiError.code,
        status: apiError.status,
        method: req.method,
        route: req.path,
      })
      const payload: { error: { code: string; message: string; details?: unknown } } = {
        error: { code: apiError.code, message: apiError.message },
      }
      if (apiError.details !== undefined) payload.error.details = apiError.details
      res.status(apiError.status).json(payload)
      return
    }

    // Never echo an unexpected error message: it could quote document content.
    logger.error('api_unhandled_error', {
      name: error instanceof Error ? error.name : typeof error,
      method: req.method,
      route: req.path,
    })
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Unexpected server error.' } })
  }
}

export async function createApp(options: CreateAppOptions = {}): Promise<CreatedApp> {
  const config = options.config ?? loadConfig()
  const logger = options.logger ?? defaultLogger

  let resolvedCore: CoreModule | null
  let coreStatus: CoreStatus
  if (options.core !== undefined) {
    resolvedCore = options.core
    coreStatus = options.core === null
      ? { ready: false, reason: 'injected as null (test double without a core)', tried: [] }
      : { ready: true, specifier: 'injected', override: false }
  } else {
    coreStatus = await loadCore(config)
    resolvedCore = coreStatus.ready ? await getCore(config) : null
  }

  let client: DeepSeekClient | null
  if (options.client !== undefined) {
    client = options.client
  } else if (isMockMode(config)) {
    client = null
  } else {
    client = new DeepSeekClient({
      apiKey: config.deepseekApiKey,
      model: config.deepseekModel,
      baseUrl: config.deepseekBaseUrl,
      timeoutMs: config.aiTimeoutMs,
      logger,
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    })
  }

  const deps: RouteDeps = { config, core: resolvedCore, client, logger }

  const app = express()
  app.disable('x-powered-by')
  app.use(corsMiddleware(config.corsOrigins))
  app.use(requestLogger(logger))
  app.use(express.json({ limit: config.bodyLimit, type: ['application/json', 'application/*+json'] }))

  app.use('/api', createApiRouter(deps))
  app.use('/api/export', createExportRouter(deps))

  app.use((req: Request, _res: Response, next: NextFunction) => {
    next(notFound(`No route matches ${req.method} ${req.path}.`))
  })
  app.use(errorHandler(logger))

  logger.info('core_resolution', {
    ready: coreStatus.ready,
    source: coreStatus.ready ? coreStatus.specifier : 'none',
    reason: coreStatus.ready ? '' : coreStatus.reason,
    override: coreStatus.ready ? coreStatus.override : Boolean(config.coreModuleOverride),
  })
  logger.info('app_ready', {
    version: config.version,
    aiMock: client === null,
    model: config.deepseekModel,
    core: coreStatusLine(coreStatus),
    exportsDir: config.exportsDir,
  })

  return { app, config, core: resolvedCore, client, coreStatus, logger }
}
