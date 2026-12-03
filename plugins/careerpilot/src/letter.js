/**
 * Soạn application letter (thư ứng tuyển) từ chính CV + JD.
 *
 * Thư chỉ được nhắc tới:
 *   - vai trò/công ty lấy từ JD,
 *   - kỹ năng khớp lấy từ CV,
 *   - 2-3 dòng thành tích **nguyên văn** từ CV,
 *   - khoảng trống (nếu có), nói thẳng.
 * Không có câu nào khẳng định kinh nghiệm mà CV không có.
 */

import { parseJd } from './jd-parse.js'
import { parseCv, cvFullText } from './cv-parse.js'
import { scoreMarkdownAgainstJd } from './score.js'
import { skillPresent, normalize } from './skills.js'
import { toPlainText, tidy } from './text.js'
import {
  GREETINGS,
  TONE_OPENERS,
  CLOSERS,
  SIGN_OFFS,
  fitSentence,
  gapSentence,
  companySuffix,
  LANGS,
} from './labels.js'

/** @typedef {import('./tailor.js').LetterResult} LetterResult */

/**
 * @param {{ cvText: string, jdText: string, options?: {
 *   targetRole?: string, tone?: string, recipientName?: string, companyName?: string, senderName?: string
 * } }} input
 * @returns {LetterResult}
 */
export function writeApplicationLetter({ cvText, jdText, options = {} }) {
  const cv = parseCv(cvText)
  const jd = parseJd(jdText)
  const tone = normalizeTone(options.tone)
  const role = options.targetRole ?? (jd.role === '' ? 'Software Engineer' : jd.role)
  const company = tidy(options.companyName ?? jd.company ?? '')
  const recipient = tidy(options.recipientName ?? '')
  const sender = tidy(options.senderName ?? cv.contact.name ?? '')
  const warnings = []

  const scoring = scoreMarkdownAgainstJd(toPlainText(cvText), jd)
  const highlights = pickHighlights(cv, jd)
  const cvLanguage = detectCvLanguage(cvText)

  if (highlights.length === 0) {
    warnings.push('CV không có dòng thành tích nào khớp kỹ năng của JD: thư chỉ nêu kỹ năng, không có ví dụ cụ thể.')
  }
  for (const lang of LANGS) {
    if (cvLanguage !== '' && cvLanguage !== lang && highlights.length > 0) {
      warnings.push(
        `Thư bản ${lang.toUpperCase()} chèn nguyên văn dòng thành tích từ CV (CV đang viết bằng ${cvLanguage.toUpperCase()}); hãy nhờ agent dịch lại nếu cần thuần một ngôn ngữ.`,
      )
    }
  }

  /** @type {Record<'en'|'vi', { markdown: string, title: string, slug: string }>} */
  const documents = /** @type {any} */ ({})
  /** @type {Record<'en'|'vi', string>} */
  const body = /** @type {any} */ ({})
  /** @type {Record<'en'|'vi', string>} */
  const subject = /** @type {any} */ ({})

  for (const lang of LANGS) {
    subject[lang] = lang === 'en'
      ? `Application for ${role}${company === '' ? '' : ` — ${company}`}${sender === '' ? '' : ` (${sender})`}`
      : `Ứng tuyển vị trí ${role}${company === '' ? '' : ` — ${company}`}${sender === '' ? '' : ` (${sender})`}`

    body[lang] = composeBody({ lang, tone, role, company, recipient, sender, cv, jd, highlights, scoring })
    documents[lang] = {
      markdown: `${lang === 'en' ? '**Subject:**' : '**Tiêu đề email:**'} ${subject[lang]}\n\n${body[lang]}\n`,
      title: lang === 'en' ? `Application letter — ${role}` : `Thư ứng tuyển — ${role}`,
      slug: 'letter',
    }
  }

  return {
    jd,
    subject,
    body,
    highlights: highlights.map((bullet) => bullet.text),
    gaps: scoring.missing,
    documents,
    warnings: [...new Set(warnings)],
  }
}

/** Chỉ chấp nhận ba giọng điệu đã khai báo. */
function normalizeTone(tone) {
  const value = tidy(tone ?? 'concise').toLowerCase()
  return ['concise', 'warm', 'formal'].includes(value) ? value : 'concise'
}

/**
 * Chọn 2-3 dòng thành tích khớp JD nhất, nguyên văn từ CV.
 * Không có dòng nào khớp thì lấy 2 bullet đầu tiên của kinh nghiệm/dự án đầu.
 */
function pickHighlights(cv, jd) {
  /** @type {{ text: string, relevance: number, index: number }[]} */
  const scored = []
  let index = 0
  for (const section of cv.sections) {
    if (section.kind !== 'experience' && section.kind !== 'projects') continue
    for (const item of section.items) {
      for (const bullet of item.bullets) {
        const text = normalize(bullet.text)
        let relevance = 0
        for (const entry of jd.mustHave) if (skillPresent(text, entry.canonical)) relevance += entry.mentions
        for (const entry of jd.niceToHave) if (skillPresent(text, entry.canonical)) relevance += 0.5 * entry.mentions
        scored.push({ text: bullet.text, relevance: Number(relevance.toFixed(2)), index })
        index += 1
      }
    }
  }

  const relevant = scored.filter((entry) => entry.relevance > 0).sort((a, b) => b.relevance - a.relevance || a.index - b.index)
  if (relevant.length > 0) return relevant.slice(0, 3)
  return scored.slice(0, 2)
}

/** Ghép nội dung thư cho một ngôn ngữ. */
function composeBody({ lang, tone, role, company, recipient, sender, cv, jd, highlights, scoring }) {
  const parts = []
  const greeting = recipient === ''
    ? GREETINGS[lang].unnamed
    : GREETINGS[lang].named.replace('{name}', recipient)
  parts.push(greeting)
  parts.push('')

  const opener = TONE_OPENERS[lang][tone]
    .replace('{role}', role)
    .replace('{suffix}', companySuffix(lang, company))
  parts.push(opener)

  parts.push(fitSentence(lang, { role, matchedSkills: scoring.matched }))

  if (highlights.length > 0) {
    parts.push('')
    parts.push(lang === 'en' ? 'A few concrete examples from my CV:' : 'Một vài ví dụ cụ thể trong CV của tôi:')
    for (const bullet of highlights) parts.push(`- ${tidy(bullet.text)}`)
  }

  const gap = gapSentence(lang, { missingSkills: scoring.missing })
  if (gap !== '') {
    parts.push('')
    parts.push(gap)
  }

  parts.push('')
  parts.push(CLOSERS[lang][tone])
  parts.push('')
  parts.push(SIGN_OFFS[lang][tone])
  if (sender !== '') parts.push(sender)
  else if (cv.contact.name !== '') parts.push(cv.contact.name)

  const contactBits = [cv.contact.email, cv.contact.phone, cv.contact.location].filter((bit) => bit !== '')
  if (contactBits.length > 0) parts.push(contactBits.join(' · '))

  return parts.join('\n')
}

/** Đoán ngôn ngữ CV bằng tỉ lệ ký tự có dấu tiếng Việt. */
export function detectCvLanguage(text) {
  const sample = toPlainText(text).slice(0, 20000)
  const vietnameseChars = (sample.match(/[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/gi) ?? []).length
  const letters = (sample.match(/[a-z]/gi) ?? []).length
  if (letters === 0) return ''
  const ratio = vietnameseChars / letters
  return ratio > 0.02 ? 'vi' : 'en'
}

/** Toàn bộ văn bản CV — BE dùng để kiểm tra nhanh. */
export { cvFullText }
