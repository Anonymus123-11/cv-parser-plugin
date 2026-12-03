/**
 * Điều chỉnh CV theo JD — **chỉ chọn, bỏ, đổi thứ tự và gắn nhãn**, không viết lại sự thật.
 *
 * Ba việc bộ máy làm, và mỗi việc đều để lại một `change` có bằng chứng:
 *   1. Đưa dự án/kinh nghiệm liên quan nhất lên trước (theo số lần JD nhắc tới kỹ năng trong bullet).
 *   2. Đưa kỹ năng mà JD cần — và CV **đã có** ở trong câu văn — lên dòng kỹ năng.
 *   3. Bỏ bớt bullet ít liên quan (chỉ khi bullet đó không chứa kỹ năng bắt buộc nào của JD).
 *
 * Không có bước nào thêm một kỹ năng hay một dự án mới. Đó là bất biến, có test riêng.
 */

import { parseJd } from './jd-parse.js'
import { parseCv, cvFullText, sectionKind } from './cv-parse.js'
import { scoreMarkdownAgainstJd } from './score.js'
import { aliasCount, normalize, skillPresent, SENIORITY_PATTERNS, SKILL_BY_CANONICAL, SKILLS } from './skills.js'
import { toPlainText, nonEmptyLines, tidy, stripInlineMarkdown } from './text.js'
import { SECTION_LABELS, summarySentence, LANGS } from './labels.js'

/** Số bullet tối đa giữ lại cho mỗi item, mặc định. */
export const DEFAULT_MAX_BULLETS = 5

/**
 * Mức phủ kỹ năng tối thiểu để bộ máy được phép sửa CV.
 * Dưới ngưỡng này, JD bị coi là khác chuyên môn và CV được giữ nguyên.
 */
const OFF_TARGET_COVERAGE = 0.4

/**
 * @typedef {{ kind: string, where: string, why: string, evidence: string }} Change
 * @typedef {{ skill: string, where: string }} Gap
 * @typedef {{
 *   jd: import('./jd-parse.js').JdProfile,
 *   score: { before: number, after: number },
 *   matchedSkills: string[], missingSkills: string[],
 *   changes: Change[], gaps: Gap[],
 *   documents: Record<'en'|'vi', { markdown: string, title: string, slug: string }>,
 *   warnings: string[]
 * }} TailorResult
 */

/**
 * @param {{ cvText: string, jdText: string, options?: { targetRole?: string, language?: string, maxBulletsPerRole?: number } }} input
 * @returns {TailorResult}
 */
export function tailorCv({ cvText, jdText, options = {} }) {
  const cv = parseCv(cvText)
  const jd = parseJd(jdText)
  const maxBullets = clampInt(options.maxBulletsPerRole, 2, 8, DEFAULT_MAX_BULLETS)
  const warnings = []

  if (jd.mustHave.length === 0) {
    warnings.push('Không nhận diện được kỹ năng nào trong JD: điểm khớp chỉ mang tính tham khảo, CV được sắp xếp lại rất ít.')
  }
  if (cv.bulletCount === 0) {
    warnings.push('CV không có bullet mô tả kinh nghiệm/dự án: chỉ điều chỉnh được phần kỹ năng và thứ tự mục.')
  }

  const fullText = normalize(cvFullText(cv))
  const structuredSkills = cv.skills

  const beforeMarkdown = toPlainText(cvText)
  const before = scoreMarkdownAgainstJd(beforeMarkdown, jd)

  /**
   * Tin tuyển dụng khác chuyên môn: mức phủ kỹ năng quá thấp thì **không sửa CV**.
   * Cắt bớt dòng và đổi thứ tự lúc này chỉ làm hồ sơ xấu đi, và dễ khiến điểm khớp
   * tăng ảo trên một JD mà ứng viên gần như không khớp.
   */
  const offTarget = before.coverage < OFF_TARGET_COVERAGE
  const verbatim = offTarget

  /** @type {Change[]} */
  const changes = []
  const aligned = verbatim ? [] : buildAlignedSkills(jd, structuredSkills, fullText, changes)
  const also = verbatim
    ? structuredSkills
    : structuredSkills.filter((skill) => !aligned.some((canonical) => sameSkill(skill, canonical)))

  const plan = planSections(cv, jd, maxBullets, changes, verbatim)
  const years = detectCvYears(toPlainText(cvText), cv)
  const facts = {
    role: options.targetRole ?? (jd.role === '' ? detectCvRole(cv) : jd.role),
    seniority: resolveSeniority(jd, cv, years),
    years,
  }

  if (verbatim) {
    warnings.push(
      `Tin tuyển dụng khác chuyên môn với CV (chỉ khớp ${Math.round(before.coverage * 100)}% yêu cầu kỹ năng): `
      + 'CV được giữ nguyên, không cắt bớt hay đổi thứ tự. Hãy kiểm tra lại xem đây có đúng vị trí bạn muốn ứng tuyển.',
    )
  }

  /** @type {Record<'en'|'vi', { markdown: string, title: string, slug: string }>} */
  const documents = /** @type {any} */ ({})
  for (const lang of LANGS) {
    documents[lang] = {
      markdown: renderCvMarkdown({ lang, cv, facts, aligned, also, plan, verbatim }),
      title: facts.role === '' ? 'CV' : `CV — ${facts.role}`,
      slug: 'cv',
    }
  }

  if (facts.years === 0) {
    warnings.push('Không tìm thấy số năm kinh nghiệm trong CV: câu tóm tắt không nêu con số nào để tránh suy diễn.')
  }

  const after = scoreMarkdownAgainstJd(documents.en.markdown, jd)

  return {
    jd,
    score: { before: before.score, after: after.score },
    matchedSkills: after.matched,
    missingSkills: after.missing,
    changes,
    gaps: after.missing.map((skill) => ({ skill, where: 'không có trong CV gốc' })),
    documents,
    warnings,
  }
}

function clampInt(value, min, max, fallback) {
  if (value === undefined || value === null) return fallback
  const num = Number(value)
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new Error(`\`maxBulletsPerRole\` phải là số nguyên trong khoảng ${min}-${max}.`)
  }
  return num
}

/**
 * Kỹ năng JD cần mà CV **đã có** — dù chỉ được nhắc trong câu văn — được đưa lên dòng kỹ năng.
 * Đây vẫn là dữ kiện có thật của CV, nhưng giúp ATS đọc được; mỗi lần nâng đều ghi `changes[]`.
 */
function buildAlignedSkills(jd, structuredSkills, normalizedCvText, changes) {
  const structuredNorm = normalize(structuredSkills.join(', '))
  const ordered = [...jd.mustHave, ...jd.niceToHave].map((entry) => entry.canonical)
  const aligned = []
  for (const canonical of ordered) {
    if (aligned.includes(canonical)) continue
    const inStructured = skillPresent(structuredNorm, canonical)
    const inCv = skillPresent(normalizedCvText, canonical)
    if (!inCv) continue
    aligned.push(canonical)
    if (!inStructured) {
      changes.push({
        kind: 'promote-skill',
        where: 'skills',
        why: `JD cần ${canonical}; CV chỉ nhắc kỹ năng này trong phần mô tả nên được đưa lên dòng kỹ năng để ATS đọc được.`,
        evidence: `kỹ năng "${canonical}" có trong CV gốc nhưng không nằm ở mục kỹ năng`,
      })
    }
  }
  return aligned
}

/** Kỹ năng `text` có nêu `canonical` không (so theo mọi alias). */
function sameSkill(left, right) {
  if (normalize(left) === normalize(right)) return true
  return skillPresent(normalize(left), right) || skillPresent(normalize(right), left)
}

/** Bậc kinh nghiệm: JD nói gì thì theo đó, không thì suy từ phần tóm tắt của CV. */
function resolveSeniority(jd, cv, years) {
  if (jd.seniority !== '') return jd.seniority
  const summaryText = cv.sections
    .filter((section) => section.kind === 'summary' || section.kind === 'header')
    .flatMap((section) => section.lines)
    .join('\n')
  const level = detectCvSeniority(summaryText)
  // "3 năm kinh nghiệm" và "thực tập sinh" không thể cùng đúng: bỏ bậc không đáng tin.
  if (years >= 2 && (level === 'intern' || level === 'fresher')) return ''
  return level
}

/**
 * Sắp xếp các mục và chọn bullet.
 * Trả về thứ tự render + nội dung từng item đã chọn bullet.
 */
function planSections(cv, jd, maxBullets, changes, verbatim) {
  /** @type {{ order: string[], projects: any[], experience: any[], others: any[] }} */
  const plan = { order: [], projects: [], experience: [], others: [] }

  for (const section of cv.sections) {
    if (section.kind === 'experience' || section.kind === 'projects') {
      const items = section.items.map((item, index) => ({
        ...item,
        originalIndex: index,
        relevance: verbatim ? 0 : itemRelevance(item, jd),
        bullets: verbatim ? item.bullets : selectBullets(item, jd, maxBullets, changes, section.kind),
      }))
      const sorted = verbatim ? items : [...items].sort((a, b) => b.relevance - a.relevance || a.originalIndex - b.originalIndex)
      if (section.kind === 'projects') plan.projects = sorted
      else plan.experience = sorted
    } else {
      plan.others.push(section)
    }
  }

  // Đổi thứ tự item trong dự án khi có chênh lệch rõ ràng.
  if (!verbatim && plan.projects.length > 1) {
    const first = plan.projects[0]
    const originalFirst = plan.projects.find((item) => item.originalIndex === 0)
    if (originalFirst !== undefined && first.originalIndex !== 0 && first.relevance > originalFirst.relevance) {
      changes.push({
        kind: 'reorder',
        where: 'projects',
        why: `Dự án "${first.heading}" khớp JD hơn (${first.relevance} điểm liên quan so với ${originalFirst.relevance}) nên được đưa lên đầu.`,
        evidence: first.bullets.map((bullet) => bullet.text).join(' | ').slice(0, 300),
      })
    }
  }

  // Đưa mục dự án lên trước kinh nghiệm khi dự án khớp JD hơn hẳn.
  const projectsScore = sectionRelevance(plan.projects)
  const experienceScore = sectionRelevance(plan.experience)
  const projectsFirst = !verbatim && plan.projects.length > 0 && projectsScore > experienceScore && projectsScore > 0
  if (projectsFirst && plan.experience.length > 0) {
    changes.push({
      kind: 'reorder',
      where: 'sections',
      why: `Mục dự án liên quan tới JD hơn mục kinh nghiệm (${projectsScore} so với ${experienceScore}) nên được đặt trước.`,
      evidence: plan.projects.slice(0, 2).map((item) => item.heading || item.bullets[0]?.text || '').join(' | '),
    })
  }

  plan.order = ['summary', 'skills']
  if (projectsFirst) plan.order.push('projects', 'experience')
  else plan.order.push('experience', 'projects')
  plan.order.push('education', 'certifications', 'languages', 'other')

  return plan
}

/** Độ liên quan trung bình của một mục: mục dự án thường ít dòng hơn mục kinh nghiệm. */
function sectionRelevance(items) {
  if (items.length === 0) return 0
  const total = items.reduce((sum, item) => sum + item.relevance, 0)
  return Number((total / items.length).toFixed(2))
}

/** Độ liên quan của một item: tổng trọng số các kỹ năng JD xuất hiện trong bullet của nó. */
function itemRelevance(item, jd) {
  const text = normalize([item.heading, item.org, ...item.bullets.map((bullet) => bullet.text)].join(' '))
  let score = 0
  for (const entry of jd.mustHave) {
    if (skillPresent(text, entry.canonical)) score += entry.mentions
  }
  for (const entry of jd.niceToHave) {
    if (skillPresent(text, entry.canonical)) score += 0.5 * entry.mentions
  }
  return Number(score.toFixed(2))
}

/**
 * Chọn bullet giữ lại: ưu tiên bullet chứa kỹ năng JD, không bao giờ bỏ bullet chứa kỹ năng
 * bắt buộc khi vẫn còn ngân sách, và ghi lại mọi bullet bị bỏ.
 */
function selectBullets(item, jd, maxBullets, changes, sectionKindName) {
  const scored = item.bullets.map((bullet, index) => {
    const text = normalize(bullet.text)
    let relevance = 0
    let hasMust = false
    for (const entry of jd.mustHave) {
      if (skillPresent(text, entry.canonical)) {
        relevance += entry.mentions
        hasMust = true
      }
    }
    for (const entry of jd.niceToHave) {
      if (skillPresent(text, entry.canonical)) relevance += 0.5 * entry.mentions
    }
    return { ...bullet, relevance: Number(relevance.toFixed(2)), hasMust, originalIndex: index }
  })

  if (scored.length <= maxBullets) {
    const sorted = [...scored].sort((a, b) => b.relevance - a.relevance || a.originalIndex - b.originalIndex)
    if (sorted.some((bullet, index) => bullet.originalIndex !== index) && sorted.some((bullet) => bullet.relevance > 0)) {
      changes.push({
        kind: 'reorder',
        where: `${sectionKindName}: ${item.heading || '(không tên)'}`,
        why: 'Các dòng mô tả liên quan tới JD được đưa lên trước trong cùng một mục.',
        evidence: sorted[0]?.text.slice(0, 200) ?? '',
      })
    }
    return sorted
  }

  const kept = []
  for (const bullet of [...scored].sort((a, b) => b.relevance - a.relevance || a.originalIndex - b.originalIndex)) {
    if (kept.length < maxBullets && (bullet.relevance > 0 || bullet.hasMust || kept.length < 2)) kept.push(bullet)
  }
  // Không bỏ bullet chứa kỹ năng bắt buộc nếu vẫn còn chỗ, và luôn giữ tối thiểu 2 dòng.
  for (const bullet of scored) {
    if (kept.includes(bullet)) continue
    if (bullet.hasMust && kept.length < maxBullets + 2) kept.push(bullet)
  }

  const dropped = scored.filter((bullet) => !kept.includes(bullet))
  if (dropped.length > 0) {
    changes.push({
      kind: 'trim',
      where: `${sectionKindName}: ${item.heading || '(không tên)'}`,
      why: `Bỏ ${dropped.length} dòng ít liên quan tới JD khỏi bản chính (nội dung vẫn còn trong CV gốc).`,
      evidence: dropped.map((bullet) => bullet.text.slice(0, 120)).join(' | '),
    })
  }

  return kept.sort((a, b) => b.relevance - a.relevance || a.originalIndex - b.originalIndex)
}

/** Render CV theo một ngôn ngữ. */
function renderCvMarkdown({ lang, cv, facts, aligned, also, plan, verbatim }) {
  const labels = SECTION_LABELS[lang]
  const lines = []

  const title = cv.contact.name === '' ? (facts.role === '' ? 'CV' : facts.role) : cv.contact.name
  lines.push(`# ${title}`)
  const contactBits = [cv.contact.email, cv.contact.phone, cv.contact.location, ...cv.contact.links].filter((bit) => bit !== '')
  if (contactBits.length > 0) lines.push('', contactBits.join(' · '))
  lines.push('')

  for (const key of plan.order) {
    if (key === 'summary') {
      const summarySection = cv.sections.find((section) => section.kind === 'summary')
      const originalLines = summarySection === undefined ? [] : summarySection.lines.map((line) => tidy(stripInlineMarkdown(line.replace(/^[-*+•]\s*/, ''))))
      lines.push(`## ${labels.summary}`, '')
      if (!verbatim) lines.push(summarySentence(lang, { ...facts, topSkills: aligned }), '')
      if (originalLines.length > 0) lines.push(...originalLines, '')
      if (verbatim && originalLines.length === 0) lines.push('—', '')
      continue
    }

    if (key === 'skills') {
      lines.push(`## ${labels.skills}`, '')
      if (verbatim) {
        // Giữ nguyên từng dòng kỹ năng như CV gốc: không gộp, không đổi nhãn.
        const skillSection = cv.sections.find((section) => section.kind === 'skills')
        const raw = skillSection === undefined ? [] : skillSection.lines
        for (const line of raw) lines.push(line.startsWith('- ') ? line : `- ${tidy(stripInlineMarkdown(line))}`)
        if (raw.length === 0) lines.push('- —')
        lines.push('')
        continue
      }
      if (aligned.length > 0) lines.push(`- **${labels.jdAligned}:** ${aligned.join(', ')}`)
      if (also.length > 0) lines.push(`- **${labels.also}:** ${also.join(', ')}`)
      if (aligned.length === 0 && also.length === 0) lines.push('- —')
      lines.push('')
      continue
    }

    if (key === 'projects' || key === 'experience') {
      const items = key === 'projects' ? plan.projects : plan.experience
      if (items.length === 0) continue
      lines.push(`## ${labels[key]}`, '')
      for (const item of items) {
        const head = [item.heading, item.org].filter((part) => part !== '').join(' — ')
        const heading = item.period === '' ? head : `${head} (${item.period})`
        if (heading !== '') lines.push(`### ${heading}`)
        for (const bullet of item.bullets) lines.push(`- ${bullet.text}`)
        lines.push('')
      }
      continue
    }

    const section = plan.others.find((candidate) => candidate.kind === key)
    if (section === undefined) continue
    const label = labels[key] ?? labels.other
    lines.push(`## ${label}`, '')
    for (const line of section.lines) lines.push(line.startsWith('- ') ? line : `- ${tidy(stripInlineMarkdown(line))}`)
    lines.push('')
  }

  return `${nonEmptyLines(lines.join('\n')).join('\n')}\n`
}

/** Vai trò suy ra từ chính CV khi JD không nêu. */
function detectCvRole(cv) {
  const text = toPlainText(cvFullText(cv))
  const firstLine = nonEmptyLines(text)[0] ?? ''
  return tidy(firstLine.replace(/^#+\s*/, '')).slice(0, 80)
}

/** Bậc kinh nghiệm suy ra từ chính CV. */
function detectCvSeniority(text) {
  const norm = normalize(text)
  for (const rule of SENIORITY_PATTERNS) {
    for (const pattern of rule.patterns) {
      if (aliasCount(norm, pattern) > 0) return rule.level
    }
  }
  return ''
}

/** Số năm kinh nghiệm suy ra từ CV: ưu tiên khoảng thời gian, sau đó tới câu "X năm". */
export function detectCvYears(text, cv) {
  const stated = /(\d{1,2})\s*\+?\s*(?:năm|years?)\s*(?:kinh nghiệm|experience)?/i.exec(text)
  if (stated !== null) {
    const value = Number.parseInt(stated[1], 10)
    if (Number.isFinite(value) && value > 0 && value <= 45) return value
  }

  let earliest = Number.POSITIVE_INFINITY
  let latest = 0
  for (const section of cv.sections) {
    for (const item of section.items) {
      const matches = item.period.match(/(?:19|20)\d{2}/g)
      if (matches === null) continue
      for (const year of matches) {
        const value = Number.parseInt(year, 10)
        earliest = Math.min(earliest, value)
        latest = Math.max(latest, value)
      }
    }
  }
  if (!Number.isFinite(earliest) || latest === 0 || latest < earliest) return 0
  const span = latest - earliest
  return span > 0 && span <= 45 ? span : 0
}

/** Danh sách canonical của toàn bộ từ vựng — dùng cho test và cho BE gợi ý. */
export const KNOWN_SKILLS = SKILLS.map((skill) => skill.canonical)

/** Tiện cho BE: loại mục của một tiêu đề. */
export { sectionKind }
