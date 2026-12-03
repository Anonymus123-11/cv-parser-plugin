import type { NextFunction, Request, RequestHandler, Response } from 'express'

/** Route dependencies, assembled once by `createApp`. */
export type RouteDeps = {
  config: import('../config.js').Config
  core: import('../types.js').CoreModule | null
  client: import('../deepseek-client.js').DeepSeekClient | null
  logger: import('../log.js').Logger
}

/**
 * Express 4 does not catch rejected promises; wrap every async handler so the
 * error middleware sees the failure instead of an unhandled rejection.
 */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next)
  }
}
