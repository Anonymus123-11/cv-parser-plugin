/**
 * The fact library: pure functions over the `facts.json` array.
 *
 * Each fact is one sourced claim about the user. Everything here is deterministic
 * and side-effect free, so it is unit tested directly; `index.js` owns the files.
 *
 * @module careerpilot-profile/facts
 */

import crypto from 'node:crypto'
import { HarnessError } from './errors.js'

/** Display and sort order of the fact types. */
export const FACT_TYPES = [
  'role',
  'project',
  'achievement',
  'skill',
  'education',
  'certificate',
  'preference',
]

const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz'

/**
 * `"f_"` + 8 random base36 characters, unique among `taken`.
 *
 * @param {Set<string>} taken
 * @returns {string}
 */
export function newFactId(taken) {
  for (;;) {
    let id = 'f_'
    for (const byte of crypto.randomBytes(8)) id += ID_ALPHABET[byte % 36]
    if (!taken.has(id)) return id
  }
}

/**
 * A duplicate pointer only survives when it points at a fact that exists.
 *
 * @param {string | null | undefined} value
 * @param {Set<string>} knownIds
 * @returns {string | null}
 */
export function keepKnownPointer(value, knownIds) {
  if (typeof value !== 'string' || value.length === 0) return null
  return knownIds.has(value) ? value : null
}

/**
 * Append validated facts. `status` is `confirmed` when the user is the source,
 * otherwise `pending`.
 *
 * @param {object} options
 * @param {Array<object>} options.facts existing facts
 * @param {string} options.source upload file name, or "user"
 * @param {Array<{ type: string, text: string, dates?: string | null, metric?: string | null, possibleDuplicateOf?: string | null }>} options.input
 * @returns {{ facts: Array<object>, ids: string[] }}
 */
export function addFacts({ facts, source, input }) {
  const taken = new Set(facts.map((fact) => fact.id))
  const known = new Set(taken)
  const status = source === 'user' ? 'confirmed' : 'pending'
  const added = []
  for (const item of input) {
    const id = newFactId(taken)
    taken.add(id)
    added.push({
      id,
      type: item.type,
      text: item.text,
      dates: item.dates ?? null,
      metric: item.metric ?? null,
      source,
      status,
      possibleDuplicateOf: keepKnownPointer(item.possibleDuplicateOf, known),
    })
  }
  return { facts: [...facts, ...added], ids: added.map((fact) => fact.id) }
}

/**
 * Filter, then sort by type and, inside a type, by the order the facts were
 * saved in.
 *
 * @param {object} options
 * @param {Array<object>} options.facts
 * @param {string} [options.type]
 * @param {string} [options.status]
 * @returns {Array<object>}
 */
export function filterFacts({ facts, type, status }) {
  const selected = facts.filter(
    (fact) => (type === undefined || fact.type === type) && (status === undefined || fact.status === status),
  )
  return selected
    .map((fact, index) => ({ fact, index }))
    .sort((left, right) => {
      const byType = FACT_TYPES.indexOf(left.fact.type) - FACT_TYPES.indexOf(right.fact.type)
      return byType !== 0 ? byType : left.index - right.index
    })
    .map((entry) => entry.fact)
}

/**
 * @param {Array<object>} facts
 * @param {string} id
 * @returns {number}
 */
function indexOfId(facts, id) {
  return facts.findIndex((fact) => fact.id === id)
}

/**
 * @param {object} options
 * @param {Array<object>} options.facts
 * @param {string} options.id
 * @param {{ type?: string, text?: string, dates?: string | null, metric?: string | null, status?: string }} options.patch
 * @returns {{ facts: Array<object>, fact: object }}
 */
export function updateFact({ facts, id, patch }) {
  const index = indexOfId(facts, id)
  if (index === -1) throw new HarnessError(`No fact with id "${id}".`, 'NOT_FOUND')
  const next = { ...facts[index], ...patch, id }
  const updated = [...facts]
  updated[index] = next
  return { facts: updated, fact: next }
}

/**
 * Remove a fact and clear every duplicate pointer that aimed at it.
 *
 * @param {object} options
 * @param {Array<object>} options.facts
 * @param {string} options.id
 * @returns {{ facts: Array<object>, deleted: string }}
 */
export function deleteFact({ facts, id }) {
  const index = indexOfId(facts, id)
  if (index === -1) throw new HarnessError(`No fact with id "${id}".`, 'NOT_FOUND')
  const remaining = facts.filter((fact) => fact.id !== id)
  return {
    facts: remaining.map((fact) =>
      fact.possibleDuplicateOf === id ? { ...fact, possibleDuplicateOf: null } : fact,
    ),
    deleted: id,
  }
}

/**
 * Merge `dropId` into `keepId`: the dropped fact disappears, pointers to it move
 * to the kept fact, and the kept fact stops claiming to be a duplicate.
 *
 * @param {object} options
 * @param {Array<object>} options.facts
 * @param {string} options.keepId
 * @param {string} options.dropId
 * @returns {{ facts: Array<object>, kept: object }}
 */
export function mergeFacts({ facts, keepId, dropId }) {
  if (keepId === dropId) {
    throw new HarnessError('facts_merge needs two different ids.', 'INVALID_ARGS')
  }
  const keepIndex = indexOfId(facts, keepId)
  if (keepIndex === -1) throw new HarnessError(`No fact with id "${keepId}".`, 'NOT_FOUND')
  if (indexOfId(facts, dropId) === -1) {
    throw new HarnessError(`No fact with id "${dropId}".`, 'NOT_FOUND')
  }
  const remaining = facts
    .filter((fact) => fact.id !== dropId)
    .map((fact) => (fact.possibleDuplicateOf === dropId ? { ...fact, possibleDuplicateOf: keepId } : fact))
  const keptIndex = indexOfId(remaining, keepId)
  const kept = { ...remaining[keptIndex], possibleDuplicateOf: null }
  remaining[keptIndex] = kept
  return { facts: remaining, kept }
}
