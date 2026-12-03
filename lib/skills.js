/**
 * Load `skills/<name>/SKILL.md` files into DSH skill objects.
 *
 * The YAML front matter of each file supplies `name` and `description`; the body
 * is the prompt the model loads on demand. The skill directory becomes the
 * resource base so relative links in the body keep resolving.
 *
 * @module careerpilot-profile/skills
 */

import fs from 'node:fs'
import path from 'node:path'

/**
 * @param {string} root directory holding one subdirectory per skill
 * @param {string} provider plugin name reported to the skill registry
 */
export function loadSkills(root, provider) {
  const skills = []
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const file = path.join(root, entry.name, 'SKILL.md')
    const raw = fs.readFileSync(file, 'utf8')
    const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?/.exec(raw)
    if (!m) throw new Error(`${file}: missing YAML front matter`)
    /** @type {Record<string, string>} */
    const meta = {}
    for (const line of m[1].split(/\r?\n/)) {
      const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
      if (kv) meta[kv[1]] = kv[2].trim().replace(/^(['"])(.*)\1$/, '$2')
    }
    if (!meta.name) throw new Error(`${file}: missing "name"`)
    if (!meta.description) throw new Error(`${file}: missing "description"`)
    skills.push({
      name: meta.name,
      description: meta.description,
      content: raw.slice(m[0].length).trim(),
      path: file,
      source: 'runtime',
      provider,
      resourceBase: { kind: 'directory', path: path.dirname(file) },
    })
  }
  return skills
}
