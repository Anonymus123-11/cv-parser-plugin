/**
 * All CareerPilot data lives in `<workspaceRoot>/careerpilot/`.
 *
 * Every write is atomic: a temporary file next to the target, then a rename over
 * it. Every path is resolved through `abs()`, which refuses anything that would
 * escape `careerpilot/`.
 *
 * @module careerpilot-profile/store
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'

/**
 * @param {{ workspaceRoot?: string | null }} [config]
 */
export function createStore(config = {}) {
  const root = path.resolve(config.workspaceRoot ?? process.cwd(), 'careerpilot')

  /** @param {string} rel */
  const abs = (rel) => {
    const p = path.resolve(root, rel)
    if (p !== root && !p.startsWith(root + path.sep)) throw new Error('path escapes careerpilot/')
    return p
  }

  /**
   * @param {string} rel
   * @param {string | null} [fallback]
   * @returns {Promise<string | null>}
   */
  const readText = async (rel, fallback = null) => {
    try {
      return await fs.readFile(abs(rel), 'utf8')
    } catch (e) {
      if (e.code === 'ENOENT') return fallback
      throw e
    }
  }

  /** Atomic: write a temp file next to the target, then rename over the target. */
  /**
   * @param {string} rel
   * @param {string | Uint8Array} data
   */
  const writeFile = async (rel, data) => {
    const p = abs(rel)
    await fs.mkdir(path.dirname(p), { recursive: true })
    const tmp = `${p}.${crypto.randomUUID()}.tmp`
    try {
      await fs.writeFile(tmp, data)
      await fs.rename(tmp, p)
    } catch (e) {
      await fs.rm(tmp, { force: true })
      throw e
    }
  }

  /** @param {string} rel @param {string} text */
  const writeText = (rel, text) => writeFile(rel, text)

  /** @param {string} rel @param {Uint8Array} bytes */
  const writeBytes = (rel, bytes) => writeFile(rel, bytes)

  /**
   * @template T
   * @param {string} rel
   * @param {T | null} [fallback]
   * @returns {Promise<T | null>}
   */
  const readJson = async (rel, fallback = null) => {
    const t = await readText(rel, null)
    return t === null ? fallback : JSON.parse(t)
  }

  /** @param {string} rel @param {unknown} value */
  const writeJson = (rel, value) => writeText(rel, JSON.stringify(value, null, 2) + '\n')

  /** @param {string} rel @returns {Promise<string[]>} */
  const list = async (rel) => {
    try {
      return await fs.readdir(abs(rel))
    } catch (e) {
      if (e.code === 'ENOENT') return []
      throw e
    }
  }

  /** @param {string} rel @returns {Promise<boolean>} */
  const exists = async (rel) => fs.access(abs(rel)).then(() => true, () => false)

  return {
    root,
    abs,
    readText,
    writeText,
    writeBytes,
    readJson,
    writeJson,
    list,
    exists,
  }
}
