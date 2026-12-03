/**
 * Tách một tin tuyển dụng (JD) thành hồ sơ có cấu trúc.
 *
 * Mục tiêu: biết JD **thực sự** đòi gì, cái nào là bắt buộc và cái nào chỉ là ưu tiên,
 * để phần điều chỉnh CV có căn cứ. Chỉ so khớp từ vựng — không suy diễn.
 */

import {
  SKILLS,
  ROLE_FAMILIES,
  SENIORITY_PATTERNS,
  LOCATIONS,
  LANGUAGE_REQUIREMENTS,
  normalize,
  aliasCount,
} from './skills.js'
import { toPlainText, nonEmptyLines, isBulletLine, markdownHeading, plainHeading, tidy } from './text.js'

/** Tiêu đề mục cho biết phần "ưu tiên / điểm cộng". */
const NICE_HEADING = /(nice to have|nice-to-have|preferred|bonus|plus|advantage|ưu tiên|điểm cộng|lợi thế|không bắt buộc|good to have)/i

/** Tiêu đề mục cho biết phần "bắt buộc". */
const MUST_HEADING = /(requirement|qualification|must have|must-have|skills?|kỹ năng|yêu cầu|chuyên môn|responsibilit|trách nhiệm|what you|bạn sẽ|mô tả công việc)/i

/**
 * @typedef {{ skill: string, canonical: string, mentions: number }} JdSkill
 * @typedef {{
 *   role: string, seniority: string, yearsRequired: number,
 *   mustHave: JdSkill[], niceToHave: JdSkill[], keywords: string[],
 *   languages: string[], locations: string[], company: string, contactEmail: string,
 *   title: string
 * }} JdProfile
 */

/**
 * @param {string} jdText
 * @returns {JdProfile}
 */
export function parseJd(jdText) {
  const plain = toPlainText(jdText)
  const lines = nonEmptyLines(plain)
  const norm = normalize(plain)

  const title = detectTitle(lines)
  const role = detectRole(title, norm)
  const seniority = detectSeniority(title, norm)
  const yearsRequired = detectYears(norm)
  const { mustText, niceText } = bucketByHeading(lines)
  const mustNorm = normalize(mustText)
  const niceNorm = normalize(niceText)

  /** @type {JdSkill[]} */
  const mustHave = []
  /** @type {JdSkill[]} */
  const niceToHave = []

  for (const skill of SKILLS) {
    let total = 0
    for (const alias of skill.aliases) total += aliasCount(norm, alias)
    if (total === 0) continue

    let inMust = 0
    for (const alias of skill.aliases) inMust += aliasCount(mustNorm, alias)
    let inNice = 0
    for (const alias of skill.aliases) inNice += aliasCount(niceNorm, alias)

    // Khi JD không chia mục rõ ràng, toàn văn được coi là phần bắt buộc.
    const entry = { skill: skill.canonical, canonical: skill.canonical, mentions: Math.max(1, total) }
    if (inMust > 0 || (inNice === 0 && mustNorm.trim() === '')) {
      mustHave.push(entry)
    } else if (inNice > 0) {
      niceToHave.push({ ...entry, mentions: Math.max(1, inNice) })
    } else {
      mustHave.push(entry)
    }
  }

  mustHave.sort((a, b) => b.mentions - a.mentions || a.skill.localeCompare(b.skill))
  niceToHave.sort((a, b) => b.mentions - a.mentions || a.skill.localeCompare(b.skill))

  const keywords = [...mustHave, ...niceToHave]
    .sort((a, b) => b.mentions - a.mentions || a.skill.localeCompare(b.skill))
    .map((entry) => entry.skill)
    .slice(0, 25)

  return {
    role,
    seniority,
    yearsRequired,
    mustHave,
    niceToHave,
    keywords,
    languages: detectFrom(LANGUAGE_REQUIREMENTS, norm),
    locations: detectFrom(LOCATIONS, norm),
    company: detectCompany(lines),
    contactEmail: detectEmail(plain),
    title,
  }
}

/** Dòng đầu tiên trông như chức danh. */
function detectTitle(lines) {
  for (const line of lines.slice(0, 8)) {
    const heading = markdownHeading(line)
    const candidate = tidy(heading === null ? plainHeading(line) ?? line : heading.title)
    const plain = tidy(candidate.replace(/^[-*+•]\s*/, ''))
    if (plain.length >= 4 && plain.length <= 120 && !/^(mô tả|job description|about us)/i.test(plain)) {
      return plain
    }
  }
  return ''
}

/** Họ vị trí: ưu tiên tiêu đề, sau đó tới toàn văn. */
function detectRole(title, norm) {
  const normTitle = normalize(title)
  for (const family of ROLE_FAMILIES) {
    for (const pattern of family.patterns) {
      if (normTitle.includes(normalize(pattern))) return family.label
    }
  }
  for (const family of ROLE_FAMILIES) {
    for (const pattern of family.patterns) {
      if (norm.includes(normalize(pattern))) return family.label
    }
  }
  // Không khớp họ nào: dùng chính tiêu đề nếu nó là chức danh.
  const guess = /\b(developer|engineer|tester|analyst|architect|specialist|programmer|intern)\b/i.exec(title)
  return guess === null ? '' : tidy(title).slice(0, 80)
}

/** Bậc kinh nghiệm: tiêu đề trước, toàn văn sau. */
function detectSeniority(title, norm) {
  const normTitle = normalize(title)
  for (const rule of SENIORITY_PATTERNS) {
    for (const pattern of rule.patterns) {
      if (normTitle.includes(normalize(pattern))) return rule.level
    }
  }
  for (const rule of SENIORITY_PATTERNS) {
    for (const pattern of rule.patterns) {
      if (norm.includes(normalize(pattern))) return rule.level
    }
  }
  return ''
}

/** Số năm kinh nghiệm JD yêu cầu; 0 nghĩa là không nêu. */
function detectYears(norm) {
  const patterns = [
    /(\d{1,2})\s*\+?\s*(?:nam|year)s?\b/,
    /(?:it nhat|toi thieu|at least|minimum)\s*(\d{1,2})\s*(?:nam|year)/,
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(norm)
    if (match !== null) {
      const value = Number.parseInt(match[1], 10)
      if (Number.isFinite(value) && value > 0 && value <= 30) return value
    }
  }
  return 0
}

/** Chia các dòng thành hai nhóm: bắt buộc và ưu tiên, theo tiêu đề mục. */
function bucketByHeading(lines) {
  /** @type {string[]} */
  const mustLines = []
  /** @type {string[]} */
  const niceLines = []
  /** @type {'must'|'nice'|null} */
  let mode = null

  for (const line of lines) {
    // JD Việt Nam thường viết tiêu đề mục không có dấu `#` và không viết hoa toàn bộ
    // ("Yêu cầu bắt buộc", "Điểm cộng"), nên nhận trực tiếp theo từ khoá của tiêu đề.
    const looksLikeHeading = !isBulletLine(line) && line.length <= 80
    if (looksLikeHeading && NICE_HEADING.test(line)) {
      mode = 'nice'
      niceLines.push(line)
      continue
    }
    if (looksLikeHeading && MUST_HEADING.test(line)) {
      mode = 'must'
      mustLines.push(line)
      continue
    }
    if (mode === 'nice') niceLines.push(line)
    else if (mode === 'must') mustLines.push(line)
  }

  const mustText = mustLines.join('\n')
  return {
    mustText,
    niceText: niceLines.join('\n'),
  }
}

/** Tìm các canonical khớp với danh sách mẫu. */
function detectFrom(table, norm) {
  const found = []
  for (const entry of table) {
    if (entry.patterns.some((pattern) => aliasCount(norm, pattern) > 0)) found.push(entry.canonical)
  }
  return found
}

/** Tên công ty, nếu JD có ghi. */
function detectCompany(lines) {
  for (const line of lines) {
    const labelled = /^(?:công ty|company|employer|tổ chức)\s*[:：]\s*(.+)$/i.exec(tidy(line))
    if (labelled !== null) return tidy(labelled[1]).slice(0, 120)
  }
  for (const line of lines) {
    if (/\b(công ty|jsc|ltd|inc|corp|corporation|pte\.? ltd)\b/i.test(line) && line.length <= 120) {
      return tidy(line.replace(/^[-*+•]\s*/, '')).slice(0, 120)
    }
  }
  return ''
}

/** Email liên hệ đầu tiên trong JD. */
function detectEmail(text) {
  const match = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.exec(text)
  return match === null ? '' : match[0]
}
