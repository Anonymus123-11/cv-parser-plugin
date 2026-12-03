/**
 * Profile versioning: build the profile from facts, confirm it, keep it in step
 * with merged facts.
 *
 * @module careerpilot-profile/profile
 */

/**
 * Every fact id the profile claims as evidence.
 *
 * @param {{ skills: Array<{ name: string, factIds: string[] }> }} data
 * @param {Set<string>} knownIds
 * @returns {string[]} the ids that do not exist, in profile order
 */
export function unknownFactIds(data, knownIds) {
  const unknown = []
  for (const skill of data.skills) {
    for (const id of skill.factIds) {
      if (!knownIds.has(id) && !unknown.includes(id)) unknown.push(id)
    }
  }
  return unknown
}

/**
 * Write the profile data with the version rules of the brief:
 * none → version 1, unconfirmed; unconfirmed → overwrite at the same version;
 * confirmed → version + 1, unconfirmed.
 *
 * @param {object} options
 * @param {{ version: number, confirmedAt: string | null, data: object } | null} options.current
 * @param {object} options.data ProfileData
 * @returns {{ version: number, confirmedAt: string | null, data: object }}
 */
export function saveProfile({ current, data }) {
  if (current === null) return { version: 1, confirmedAt: null, data }
  if (current.confirmedAt === null) return { version: current.version, confirmedAt: null, data }
  return { version: current.version + 1, confirmedAt: null, data }
}

/**
 * Confirm the profile: stamp it, and confirm every pending fact.
 *
 * @param {object} options
 * @param {{ version: number, confirmedAt: string | null, data: object }} options.profile
 * @param {Array<object>} options.facts
 * @param {string} options.now ISO timestamp
 * @returns {{ profile: object, facts: Array<object> }}
 */
export function confirmProfile({ profile, facts, now }) {
  return {
    profile: { ...profile, confirmedAt: now },
    facts: facts.map((fact) => (fact.status === 'pending' ? { ...fact, status: 'confirmed' } : fact)),
  }
}

/**
 * Point a merged-away fact id at the kept one inside `skills[].factIds`.
 *
 * @param {{ version: number, confirmedAt: string | null, data: object } | null} profile
 * @param {string} dropId
 * @param {string} keepId
 * @returns {{ version: number, confirmedAt: string | null, data: object } | null}
 *        the updated profile, or null when nothing pointed at `dropId`
 */
export function repointProfileFactIds(profile, dropId, keepId) {
  if (profile === null) return null
  let changed = false
  const skills = profile.data.skills.map((skill) => {
    if (!skill.factIds.includes(dropId)) return skill
    changed = true
    const factIds = []
    for (const id of skill.factIds) {
      const next = id === dropId ? keepId : id
      if (!factIds.includes(next)) factIds.push(next)
    }
    return { ...skill, factIds }
  })
  if (!changed) return null
  return { ...profile, data: { ...profile.data, skills } }
}
