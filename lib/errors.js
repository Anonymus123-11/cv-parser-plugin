/**
 * Errors the user is meant to see, each with a stable code.
 *
 * The plugin brief says the runtime provides `HarnessError` from
 * `@deepseek-ai/dsh-error`. In an installed bundle that package is resolved from
 * the plugin's own location, so the import is attempted at load time and the
 * local class (same message + code contract) is used when it is not resolvable.
 *
 * @module careerpilot-profile/errors
 */

const runtime = await import('@deepseek-ai/dsh-error').catch(() => null)

class LocalHarnessError extends Error {
  /**
   * @param {string} message clear message the user should read
   * @param {string} code INVALID_ARGS | NOT_FOUND | TOO_LARGE | UNKNOWN_FACT
   */
  constructor(message, code) {
    super(message)
    this.name = 'HarnessError'
    this.code = code
  }
}

export const HarnessError = runtime?.HarnessError ?? LocalHarnessError

/**
 * @param {string} message
 * @param {string} code
 * @returns {never}
 */
export function fail(message, code) {
  throw new HarnessError(message, code)
}
