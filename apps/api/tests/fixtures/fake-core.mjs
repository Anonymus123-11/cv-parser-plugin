/**
 * TEST DOUBLE — not shipped, not imported by production code.
 *
 * A deliberately small, deterministic implementation of the shapes in
 * `docs/CONTRACT.md` §5. It exists so the HTTP layer, the tool-calling loop and
 * the mock path can be tested before `@local/careerpilot/core` lands. It makes
 * no claim to be the real engine: `tests/core-integration.test.mjs` exercises
 * the real package as soon as it is importable.
 */

const SKILLS = [
  'c#', '.net', 'asp.net core', 'entity framework', 'sql server', 'rest', 'microservices',
  'docker', 'kubernetes', 'redis', 'rabbitmq', 'azure devops', 'git', 'unit testing',
  'xunit', 'nunit', 'typescript', 'node.js', 'react', 'mongodb', 'postgresql', 'ci/cd',
]

function count(haystack, needle) {
  let total = 0
  let index = haystack.indexOf(needle)
  while (index !== -1) {
    total += 1
    index = haystack.indexOf(needle, index + needle.length)
  }
  return total
}

function lines(text) {
  return String(text ?? '').split(/\r?\n/)
}

function slugify(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'application'
}

export function parseJd(jdText) {
  const lower = String(jdText ?? '').toLowerCase()
  const mustHave = []
  const niceToHave = []
  for (const skill of SKILLS) {
    const mentions = count(lower, skill)
    if (mentions === 0) continue
    const entry = { skill, canonical: skill, mentions }
    if (mentions >= 2) mustHave.push(entry)
    else niceToHave.push(entry)
  }
  const keywords = [...mustHave, ...niceToHave].sort((a, b) => b.mentions - a.mentions).map((entry) => entry.canonical)
  const roleMatch = /for an? ([A-Za-z0-9./#+ -]{3,40}?)(?: to| who|\.|,)/i.exec(String(jdText ?? ''))
  const yearsMatch = /(\d+)\+?\s*years?/i.exec(String(jdText ?? ''))
  const emailMatch = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(String(jdText ?? ''))
  const companyMatch = /Company:\s*(.+)/i.exec(String(jdText ?? ''))
  return {
    role: roleMatch ? roleMatch[1].trim() : 'Backend Developer',
    seniority: /senior/i.test(lower) ? 'senior' : /junior/i.test(lower) ? 'junior' : 'mid',
    yearsRequired: yearsMatch ? Number.parseInt(yearsMatch[1], 10) : 0,
    mustHave,
    niceToHave,
    keywords,
    languages: /english/i.test(lower) ? ['English'] : [],
    locations: /ho chi minh/i.test(lower) ? ['Ho Chi Minh City'] : [],
    company: companyMatch ? companyMatch[1].trim() : 'Example Fintech',
    contactEmail: emailMatch ? emailMatch[0] : '',
  }
}

export function parseCv(cvText) {
  const rows = lines(cvText)
  const sections = []
  const skills = []
  let current = null
  let bulletCount = 0
  let item = null

  for (const raw of rows) {
    const line = raw.trimEnd()
    const heading = /^(#{2,3})\s+(.+)$/.exec(line)
    if (heading) {
      const level = heading[1].length
      const title = heading[2].trim()
      if (level === 2) {
        current = { kind: title.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, ''), title, items: [], lines: [] }
        sections.push(current)
        item = null
        continue
      }
      if (current) {
        item = { heading: title, org: '', period: '', bullets: [] }
        current.items.push(item)
        continue
      }
    }
    if (current && current.kind === 'skills' && line.trim().length > 0) {
      skills.push(...line.split(',').map((part) => part.trim()).filter(Boolean))
      current.lines.push(line)
      continue
    }
    if (item && /^\s*[-*]\s+/.test(raw)) {
      item.bullets.push({ text: line.replace(/^\s*[-*]\s+/, ''), index: bulletCount })
      bulletCount += 1
      continue
    }
    if (current) current.lines.push(line)
  }

  for (const section of sections) {
    if (!Array.isArray(section.items) || section.items.length === 0) delete section.items
  }

  const email = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(String(cvText ?? ''))
  const phone = /(0\d{9,10})/.exec(String(cvText ?? ''))
  return {
    contact: {
      name: 'Nguyen Van A',
      email: email ? email[0] : '',
      phone: phone ? phone[0] : '',
      location: 'Ho Chi Minh City',
      links: ['https://github.com/example'],
    },
    sections,
    skills,
    bulletCount,
  }
}

export function scoreCvAgainstJd(cvDoc, jdProfile) {
  const wanted = [...jdProfile.mustHave, ...jdProfile.niceToHave].map((entry) => entry.canonical)
  const have = (cvDoc.skills ?? []).map((skill) => skill.toLowerCase())
  const joined = have.join(' | ')
  const matched = wanted.filter((skill) => joined.includes(skill))
  const missing = wanted.filter((skill) => !joined.includes(skill))
  const coverage = wanted.length === 0 ? 0 : Math.round((matched.length / wanted.length) * 100)
  return { coverage, matched, missing }
}

function pickExperience(cvDoc) {
  return (cvDoc.sections ?? []).find((section) => section.kind === 'experience') ?? null
}

function renderDoc({ title, language, jd, items, gaps, skills }) {
  const heading = `# ${title}`
  const intro = language === 'en'
    ? `Target role: ${jd.role || 'the advertised role'}.`
    : `Vị trí mục tiêu: ${jd.role || 'vị trí đang tuyển'}.`
  const body = items.map((item) => {
    const bullets = item.bullets.map((bullet) => `- ${bullet.text}`).join('\n')
    return `### ${item.heading}${item.period ? ` (${item.period})` : ''}\n${bullets}`
  }).join('\n\n')
  const skillLine = `## ${language === 'en' ? 'Skills' : 'Kỹ năng'}\n${skills.join(', ')}`
  const gapLine = gaps.length === 0
    ? ''
    : `\n\n## ${language === 'en' ? 'Gap' : 'Khoảng trống'}\n${gaps.map((gap) => `- ${gap.skill} (${gap.where})`).join('\n')}`
  return { markdown: `${heading}\n\n${intro}\n\n${body}\n\n${skillLine}${gapLine}\n`, title, slug: slugify(title) }
}

export function tailorCv({ cvText, jdText, options = {} }) {
  const jd = parseJd(jdText)
  const cvDoc = parseCv(cvText)
  const before = scoreCvAgainstJd(cvDoc, jd)
  const experience = pickExperience(cvDoc)
  const keywords = jd.keywords

  const items = (experience?.items ?? []).map((item) => {
    const text = item.bullets.map((bullet) => bullet.text).join(' ').toLowerCase()
    const relevance = keywords.reduce((total, keyword) => total + (text.includes(keyword) ? 1 : 0), 0)
    const bullets = item.bullets
      .map((bullet) => ({
        text: bullet.text,
        index: bullet.index,
        relevance: keywords.reduce((total, keyword) => total + (bullet.text.toLowerCase().includes(keyword) ? 1 : 0), 0),
      }))
      .sort((a, b) => (b.relevance - a.relevance) || (a.index - b.index))
      .slice(0, options.maxBulletsPerRole ?? 5)
    return { heading: item.heading, org: item.org, period: item.period, bullets, relevance }
  }).sort((a, b) => b.relevance - a.relevance)

  const gaps = before.missing.map((skill) => ({ skill, where: 'skills' }))
  const title = `${cvDoc.contact.name} — ${jd.role || 'CV'}`
  const documents = {
    en: renderDoc({ title, language: 'en', jd, items, gaps, skills: cvDoc.skills }),
    vi: renderDoc({ title, language: 'vi', jd, items, gaps, skills: cvDoc.skills }),
  }
  const afterCoverage = Math.min(100, before.coverage + (items.length > 0 ? 12 : 0))

  return {
    jd,
    score: { before: before.coverage, after: afterCoverage },
    matchedSkills: before.matched,
    missingSkills: before.missing,
    changes: items.length > 0
      ? [{
          kind: 'reorder',
          where: `experience:${items[0].heading}`,
          why: `moved up because the JD mentions ${keywords.slice(0, 3).join(', ') || 'no shared keyword'}`,
          evidence: items[0].bullets.map((bullet) => bullet.index).join(','),
        }]
      : [],
    gaps,
    documents,
    warnings: keywords.length === 0 ? ['weak signal: the JD shares no known keyword with the CV.'] : [],
  }
}

export function writeApplicationLetter({ cvText, jdText, options = {} }) {
  const jd = parseJd(jdText)
  const cvDoc = parseCv(cvText)
  const experience = pickExperience(cvDoc)
  const highlights = (experience?.items ?? [])
    .flatMap((item) => item.bullets.slice(0, 1).map((bullet) => `${item.heading}: ${bullet.text}`))
    .slice(0, 3)
  const coverage = scoreCvAgainstJd(cvDoc, jd)
  const company = options.companyName ?? jd.company ?? 'your company'
  const recipient = options.recipientName ?? 'Hiring Manager'
  const tone = options.tone ?? 'concise'

  const subject = {
    en: `Application for ${jd.role || 'Backend Developer'}${company ? ` — ${company}` : ''}`,
    vi: `Ứng tuyển vị trí ${jd.role || 'Backend Developer'}${company ? ` — ${company}` : ''}`,
  }
  const body = {
    en: `Dear ${recipient},\n\nI would like to apply for the ${jd.role || 'Backend Developer'} position. `
      + `${highlights.join(' ')}\n\nI am confident these experiences match your requirements.\n\nBest regards,\n${cvDoc.contact.name}`,
    vi: `Kính gửi ${recipient},\n\nTôi muốn ứng tuyển vị trí ${jd.role || 'Backend Developer'}. `
      + `${highlights.join(' ')}\n\nTôi tin những kinh nghiệm trên phù hợp với yêu cầu của quý công ty.\n\nTrân trọng,\n${cvDoc.contact.name}`,
  }
  const documents = {
    en: { markdown: `# ${subject.en}\n\n${body.en}\n`, title: subject.en, slug: slugify(subject.en) },
    vi: { markdown: `# ${subject.vi}\n\n${body.vi}\n`, title: subject.vi, slug: slugify(subject.vi) },
  }

  return {
    jd,
    subject,
    body,
    highlights,
    gaps: coverage.missing,
    documents,
    warnings: tone === 'warm' ? [] : [],
  }
}

export function prepareApplication({ cvText, jdText, options = {} }) {
  const cv = tailorCv({ cvText, jdText, options })
  const letter = writeApplicationLetter({ cvText, jdText, options })
  return {
    cv,
    letter,
    files: { en: [], vi: [] },
    warnings: [...cv.warnings, ...letter.warnings],
  }
}

/** A fake DOCX "exporter" so the export writer's success path can be tested. */
export async function renderDocx(markdown, meta = {}) {
  return Buffer.from(`PK\u0003\u0004FAKE-DOCX:${meta.title ?? 'doc'}:${markdown.length}`)
}

export const TOOL_DEFINITIONS = []

export const core = {
  parseJd,
  parseCv,
  scoreCvAgainstJd,
  tailorCv,
  writeApplicationLetter,
  prepareApplication,
  renderDocx,
  TOOL_DEFINITIONS,
}

export default core
