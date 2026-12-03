/**
 * Minimal in-process TypeScript loader for the tests and for sandboxed runs.
 *
 * `tsx` (and esbuild) start a helper binary with piped stdio, which a locked-down
 * sandbox can refuse (`spawn EPERM`). Node 24 already ships type stripping and
 * synchronous module hooks, so this file needs no third-party tooling:
 *
 *   - `resolve`: a relative `./x.js` specifier that does not exist resolves to
 *     `./x.ts` instead (that is how this codebase writes imports, per TS
 *     `moduleResolution: bundler`);
 *   - `load`: `.ts` files are read and type-stripped with Node's built-in
 *     `stripTypeScriptTypes`, so no build step is needed before running tests.
 *
 * Usage: node --import ./tests/ts-loader.mjs --test --test-isolation=none <files>
 */

import { existsSync, readFileSync } from 'node:fs'
import { registerHooks, stripTypeScriptTypes } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const TS_FILE = /\.(?:ts|mts|cts)$/

function asTypeScript(url) {
  if (!url.startsWith('file:') || !url.endsWith('.js')) return null
  const candidate = `${url.slice(0, -'.js'.length)}.ts`
  try {
    return existsSync(fileURLToPath(candidate)) ? candidate : null
  } catch {
    return null
  }
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && specifier.endsWith('.js')) {
      const parent = context.parentURL ?? pathToFileURL(`${process.cwd()}/`).href
      const replacement = asTypeScript(new URL(specifier, parent).href)
      if (replacement) return { url: replacement, shortCircuit: true }
    }
    return nextResolve(specifier, context)
  },
  load(url, context, nextLoad) {
    if (url.startsWith('file:') && TS_FILE.test(url)) {
      const source = readFileSync(fileURLToPath(url), 'utf8')
      return {
        format: 'module',
        source: stripTypeScriptTypes(source, { mode: 'strip', sourceUrl: url }),
        shortCircuit: true,
      }
    }
    return nextLoad(url, context)
  },
})
