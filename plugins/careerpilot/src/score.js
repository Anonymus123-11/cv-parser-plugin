/**
 * Chấm một tài liệu CV theo hồ sơ JD — cùng một công thức cho bản gốc và bản đã điều chỉnh.
 *
 * Công thức (giải thích được, không có trọng số bí mật):
 *   với mỗi kỹ năng JD yêu cầu, trọng số w = số lần JD nhắc tới
 *   giá trị = 1.0 nếu kỹ năng nằm ở vùng có cấu trúc (mục kỹ năng, tóm tắt, tiêu đề item)
 *             0.5 nếu chỉ nằm trong câu văn (bullet)
 *             0    nếu không có trong CV
 *   coverage = Σ(w × giá trị) / Σ(w)
 *   placement = Σ(w × [kỹ năng xuất hiện trong 15 dòng đầu]) / Σ(w)
 *   score = round(100 × (0.65 × coverage + 0.35 × placement))
 *
 * `placement` là phần thưởng cho việc đưa nội dung liên quan lên đầu tài liệu — đúng thứ mà
 * nhà tuyển dụng và ATS đọc trước. Nó không thưởng cho việc bịa thêm kỹ năng.
 */

import { normalize, skillPresent } from './skills.js'
import { cvFullText } from './cv-parse.js'
import { nonEmptyLines, markdownHeading, plainHeading } from './text.js'

/** Số dòng đầu được coi là "vùng ưu tiên". */
export const PRIORITY_LINES = 15

/**
 * @typedef {{ skill: string, weight: number, value: number, inPriorityZone: boolean }} SkillScore
 * @typedef {{
 *   score: number, coverage: number, placement: number,
 *   matched: string[], missing: string[], details: SkillScore[]
 * }} ScoreResult
 */

/**
 * Chấm một tài liệu.
 * @param {{ jd: import('./jd-parse.js').JdProfile, structuredText: string, fullText: string, priorityText: string }} input
 * @returns {ScoreResult}
 */
export function scoreDocument({ jd, structuredText, fullText, priorityText }) {
  const structured = normalize(structuredText)
  const full = normalize(fullText)
  const priority = normalize(priorityText)

  /** @type {SkillScore[]} */
  const details = []
  let weightTotal = 0
  let weightedCoverage = 0
  let weightedPlacement = 0

  for (const entry of jd.mustHave) {
    const weight = Math.max(1, entry.mentions)
    weightTotal += weight
    const inStructured = skillPresent(structured, entry.canonical)
    const inFull = skillPresent(full, entry.canonical)
    const inPriorityZone = skillPresent(priority, entry.canonical)
    const value = inStructured ? 1 : inFull ? 0.5 : 0
    weightedCoverage += weight * value
    if (inPriorityZone && value > 0) weightedPlacement += weight
    details.push({ skill: entry.skill, weight, value, inPriorityZone })
  }

  // Kỹ năng "ưu tiên" chỉ có trọng số bằng nửa, và không bao giờ tạo ra điểm ảo.
  for (const entry of jd.niceToHave) {
    const weight = Math.max(1, entry.mentions) * 0.5
    weightTotal += weight
    const inFull = skillPresent(full, entry.canonical)
    const inPriorityZone = skillPresent(priority, entry.canonical)
    const value = inFull ? 1 : 0
    weightedCoverage += weight * value
    if (inPriorityZone && value > 0) weightedPlacement += weight
    details.push({ skill: entry.skill, weight, value, inPriorityZone })
  }

  const coverage = weightTotal === 0 ? 0 : weightedCoverage / weightTotal
  const placement = weightTotal === 0 ? 0 : weightedPlacement / weightTotal
  const score = Math.round(100 * (0.65 * coverage + 0.35 * placement))

  const matched = details.filter((detail) => detail.value > 0).map((detail) => detail.skill)
  const missing = details.filter((detail) => detail.value === 0).map((detail) => detail.skill)

  return { score, coverage, placement, matched, missing, details }
}

/**
 * Chấm một CV đã tách cấu trúc.
 * @param {import('./cv-parse.js').CvDoc} cvDoc
 * @param {import('./jd-parse.js').JdProfile} jd
 */
export function scoreCvAgainstJd(cvDoc, jd) {
  return scoreDocument({
    jd,
    structuredText: structuredZoneOf(cvDoc),
    fullText: cvFullText(cvDoc),
    priorityText: priorityZoneFromLines(nonEmptyLines(cvFullText(cvDoc))),
  })
}

/**
 * Chấm một tài liệu Markdown đã render (dùng cho điểm "sau khi điều chỉnh").
 * @param {string} markdown
 * @param {import('./jd-parse.js').JdProfile} jd
 */
export function scoreMarkdownAgainstJd(markdown, jd) {
  const lines = nonEmptyLines(markdown)
  return scoreDocument({
    jd,
    structuredText: structuredZoneFromMarkdown(lines),
    fullText: lines.join('\n'),
    priorityText: priorityZoneFromLines(lines),
  })
}

/** Vùng có cấu trúc của một CvDoc: mục kỹ năng + tóm tắt + tiêu đề item. */
export function structuredZoneOf(cvDoc) {
  const parts = []
  for (const section of cvDoc.sections) {
    if (section.kind === 'skills' || section.kind === 'summary') {
      parts.push(section.title, ...section.lines)
    }
    for (const item of section.items) {
      parts.push(item.heading, item.org)
    }
  }
  return parts.join('\n')
}

/** Vùng có cấu trúc của một Markdown: mọi dòng thuộc mục Kỹ năng/Tóm tắt và mọi tiêu đề. */
export function structuredZoneFromMarkdown(lines) {
  const parts = []
  /** @type {string|null} */
  let currentKind = null
  for (const line of lines) {
    const heading = markdownHeading(line)?.title ?? plainHeading(line)
    if (heading !== null && heading !== undefined) {
      currentKind = /(skill|kỹ năng|chuyên môn|technical|tech stack)/i.test(heading)
        ? 'skills'
        : /(summary|profile|objective|tóm tắt|giới thiệu|mục tiêu)/i.test(heading)
          ? 'summary'
          : 'other'
      parts.push(heading)
      continue
    }
    if (currentKind === 'skills' || currentKind === 'summary') parts.push(line)
    else if (!/^\s*(?:[-*+•]|\d+[.)])\s+/.test(line)) parts.push(line)
  }
  return parts.join('\n')
}

/** 15 dòng nội dung đầu tiên. */
export function priorityZoneFromLines(lines) {
  return lines.slice(0, PRIORITY_LINES).join('\n')
}
