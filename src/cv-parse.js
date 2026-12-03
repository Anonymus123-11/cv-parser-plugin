/**
 * Tách CV (Markdown hoặc text thường) thành các mục có cấu trúc.
 *
 * Bộ tách này **không viết lại nội dung**: mỗi bullet giữ nguyên chữ của CV gốc, kèm chỉ số
 * dòng để phần điều chỉnh có thể truy nguyên từng câu (bất biến trung thực trong CONTRACT §4).
 */

import { toPlainText, nonEmptyLines, isBulletLine, stripBullet, markdownHeading, plainHeading, stripInlineMarkdown, tidy } from './text.js'

/** @typedef {{ text: string, index: number, sourceLine: number }} CvBullet */
/** @typedef {{ heading: string, org: string, period: string, bullets: CvBullet[] }} CvItem */
/** @typedef {{ kind: string, title: string, items: CvItem[], lines: string[] }} CvSection */
/** @typedef {{
 *   contact: { name: string, email: string, phone: string, location: string, links: string[] },
 *   sections: CvSection[], skills: string[], bulletCount: number, lineCount: number
 * }} CvDoc */

/**
 * Các mẫu tiêu đề mục. Mỗi mục có hai bộ mẫu: có dấu và **không dấu** — vì CV Việt Nam rất hay được
 * gõ không dấu ("Kinh nghiem:", "HOC VAN"), và nếu chỉ khớp tiêu đề có dấu thì cả khối nội dung bị
 * rơi khỏi kết quả (đúng lỗi agent kiểm tra phát hiện).
 */
const KIND_PATTERNS = [
  { kind: 'summary', re: /(summary|profile|objective|about me|giới thiệu|mục tiêu|tóm tắt|về bản thân)/i, plain: /(gioi thieu|muc tieu|tom tat|ban than)/i },
  { kind: 'skills', re: /(skill|kỹ năng|chuyên môn|technical|tech stack|công nghệ)/i, plain: /(ky nang|chuyen mon|cong nghe|technical)/i },
  { kind: 'experience', re: /(experience|employment|work history|kinh nghiệm|quá trình làm việc|làm việc)/i, plain: /(kinh nghiem|qua trinh lam viec|lam viec)/i },
  { kind: 'projects', re: /(project|dự án|sản phẩm|portfolio)/i, plain: /(du an|san pham|portfolio)/i },
  { kind: 'education', re: /(education|học vấn|học tập|bằng cấp|trình độ)/i, plain: /(hoc van|hoc tap|bang cap|trinh do)/i },
  { kind: 'certifications', re: /(certificat|chứng chỉ|giải thưởng|award|honor)/i, plain: /(chung chi|giai thuong|award|honor)/i },
  { kind: 'languages', re: /(language|ngoại ngữ|tiếng anh|english)/i, plain: /(ngoai ngu|tieng anh|language)/i },
]

/** Bỏ dấu tiếng Việt để so khớp tiêu đề gõ không dấu. */
export function deaccent(text) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
}

/** Suy ra loại mục từ tiêu đề. */
export function sectionKind(title) {
  const normalized = tidy(title)
  const plain = deaccent(normalized)
  for (const { kind, re, plain: plainRe } of KIND_PATTERNS) {
    if (re.test(normalized) || plainRe.test(plain)) return kind
  }
  return 'other'
}

/**
 * @param {string} cvText
 * @returns {CvDoc}
 */
export function parseCv(cvText) {
  const plain = toPlainText(cvText)
  const rawLines = plain.split('\n')
  /** @type {CvSection[]} */
  const sections = []
  /** @type {CvSection} */
  let current = { kind: 'header', title: 'Header', items: [], lines: [] }
  sections.push(current)
  let currentLevel = 0
  let bulletIndex = 0

  for (let i = 0; i < rawLines.length; i += 1) {
    const raw = rawLines[i]
    const line = raw.trim()
    if (line === '') continue

    const md = markdownHeading(line)
    const plainTitle = md === null ? plainHeading(line) : null
    const headingTitle = md !== null ? md.title : plainTitle

    if (headingTitle !== null && !isBulletLine(line)) {
      const kind = sectionKind(headingTitle)
      const inItemSection = current.kind === 'experience' || current.kind === 'projects'
      const level = md === null ? 2 : md.level

      // `### Công ty A — Backend Developer (2022-2024)` bên trong mục kinh nghiệm
      // là tiêu đề của một item, không phải mục mới. Tiêu đề con cùng loại
      // (`### Tên dự án` trong `## Dự án`) cũng là item.
      const isItem = inItemSection && (kind === 'other' || (kind === current.kind && level > currentLevel))
      if (isItem) {
        const parsed = parseItemHeading(headingTitle, current.kind)
        current.items.push({ ...parsed, bullets: [] })
        continue
      }
      // Tiêu đề cấp 1 đầu CV (tên người) chưa có mục nào: giữ làm dòng liên hệ.
      if (kind === 'other' && current.kind === 'header' && sections.length === 1) {
        current.lines.push(tidy(headingTitle))
        continue
      }
      current = { kind, title: tidy(headingTitle), items: [], lines: [] }
      currentLevel = level
      sections.push(current)
      continue
    }

    if (isBulletLine(line)) {
      const text = tidy(stripBullet(line))
      if (text === '') continue
      const needsItem = current.kind === 'experience' || current.kind === 'projects'
      if (needsItem) {
        if (current.items.length === 0) current.items.push({ heading: '', org: '', period: '', bullets: [] })
        const item = current.items[current.items.length - 1]
        item.bullets.push({ text, index: bulletIndex, sourceLine: i + 1 })
        bulletIndex += 1
      } else {
        current.lines.push(`- ${text}`)
      }
      continue
    }

    // Dòng thường trong mục kinh nghiệm/dự án → tiêu đề item mới, hoặc dòng bị ngắt của bullet trước.
    if (current.kind === 'experience' || current.kind === 'projects') {
      if (looksLikeItemHeading(line)) {
        const parsed = parseItemHeading(line, current.kind)
        current.items.push({ ...parsed, bullets: [] })
        continue
      }
      const text = tidy(stripInlineMarkdown(stripBullet(line)))
      if (text === '') continue
      if (current.items.length === 0) current.items.push({ heading: '', org: '', period: '', bullets: [] })
      const item = current.items[current.items.length - 1]
      const last = item.bullets[item.bullets.length - 1]
      // PDF/Word tự ngắt dòng giữa câu: bullet trước chưa kết thúc bằng dấu câu thì nối lại, tránh
      // biến mỗi dòng ngắt thành một "bullet" giả và tránh làm mất mạch câu.
      if (last !== undefined && !/[.:;!?]$/.test(last.text)) {
        last.text = tidy(`${last.text} ${text}`)
        continue
      }
      item.bullets.push({ text, index: bulletIndex, sourceLine: i + 1 })
      bulletIndex += 1
      continue
    }

    current.lines.push(line)
  }

  // Bỏ các mục rỗng sinh ra do tiêu đề không có nội dung.
  const cleaned = sections.filter((section) => section.lines.length > 0 || section.items.length > 0 || section.kind === 'header')
  const skills = collectSkills([...sections, ...cleaned])
  const headerSection = cleaned.find((section) => section.kind === 'header')

  return {
    contact: parseContact(plain, headerSection),
    sections: cleaned,
    skills,
    bulletCount: bulletIndex,
    lineCount: nonEmptyLines(plain).length,
  }
}

/**
 * Tách khoảng thời gian trong một dòng: "2021 - 2023", "2024 - Nay", "T8-2026 - T12-2026", "(2022)".
 *
 * Hỗ trợ cả dạng tháng-năm vì CV Việt Nam hay ghi "T8-2026" hoặc "8/2026" cho dự án ngắn hạn.
 */
export function extractPeriod(text) {
  const range = /\(?\b((?:19|20)\d{2})\s*(?:[-–—]|to|tới|đến)\s*((?:19|20)\d{2}|nay|now|hiện tại)\b\)?/i.exec(text)
  if (range !== null) return range[0].replace(/^\(|\)$/g, '').trim()
  const monthRange = /\(?\b((?:T|tháng\s*)?\d{1,2}\s*[-/]\s*(?:19|20)\d{2})\s*(?:[-–—]|to|tới|đến)\s*((?:T|tháng\s*)?\d{1,2}\s*[-/]\s*(?:19|20)\d{2}|nay|now|hiện tại)\b\)?/i.exec(text)
  if (monthRange !== null) return monthRange[0].replace(/^\(|\)$/g, '').trim()
  const single = /\b((?:19|20)\d{2})\b/.exec(text)
  return single === null ? '' : single[1]
}

/**
 * Dòng này có phải tiêu đề của một item (công ty / dự án) không?
 *
 * Cố ý **chặt**: chỉ nhận dòng có dấu phân cách (`|`, `–`, `—`) hoặc có mốc thời gian. Bản cũ nhận cả
 * dòng bắt đầu bằng chữ hoa, nên mọi dòng bị PDF ngắt giữa câu đều thành "công ty" giả — một item
 * 72 ký tự với 14 bullet.
 */
function looksLikeItemHeading(line) {
  const text = tidy(stripInlineMarkdown(line))
  if (text === '' || text.length > 200) return false
  if (/[|–—]/.test(text)) return true
  if (/^(19|20)\d{2}\b/.test(text)) return true
  if (/^(T|tháng\s*)\d{1,2}\s*[-/]\s*(?:19|20)\d{2}/i.test(text)) return true
  return /\b(19|20)\d{2}\s*(?:[-–—]|to|tới|đến)\s*(?:(?:19|20)\d{2}|nay|now|hiện tại)\b/i.test(text)
}

/** Tách "2024 - Nay Công ty A | Vị trí" thành heading, org, period. */
function parseItemHeading(line, kind = 'experience') {
  const text = tidy(stripInlineMarkdown(line))
  const period = extractPeriod(text)
  // Bỏ luôn cặp ngoặc rỗng còn lại sau khi lấy thời gian: "( )" trong "Backend Developer ( )".
  const withoutPeriod = period === ''
    ? text
    : tidy(text.replace(period, ' ').replace(/[(\[]\s*[)\]]/g, ' ').replace(/\s{2,}/g, ' '))
  const parts = withoutPeriod.split(/\s*[|–—]\s*|\s+at\s+/i).map(tidy).filter(Boolean)

  if (parts.length >= 2) {
    // Kinh nghiệm: "Công ty — Vị trí". Dự án: "Tên dự án — Loại dự án".
    // Cả hai đều đưa "cái gì" vào `heading` và "ở đâu/loại gì" vào `org`.
    const [first, ...rest] = parts
    return kind === 'projects'
      ? { heading: first, org: rest.join(' — '), period }
      : { heading: rest.join(' — '), org: first, period }
  }
  return { heading: withoutPeriod, org: '', period }
}

/** Gom danh sách kỹ năng từ các mục có loại `skills`. */
function collectSkills(sections) {
  /** @type {string[]} */
  const found = []
  const seen = new Set()
  for (const section of sections) {
    if (section.kind !== 'skills') continue
    for (const line of section.lines) {
      const cleaned = tidy(stripInlineMarkdown(line.replace(/^[-*+•●▪◦‣]\s*/, '')))
      for (const token of cleaned.split(/\s*[,;|/•●▪◦‣·]\s*/)) {
        const value = tidy(token.replace(/^(và|and)\s+/i, '').replace(/^[-*+•●▪◦‣]\s*/, ''))
        if (value.length < 2 || value.length > 40) continue
        const key = value.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        found.push(value)
      }
    }
  }
  return found
}

/** Lấy thông tin liên hệ: ưu tiên khối đầu CV, sau đó quét toàn văn. */
function parseContact(plain, headerSection) {
  const headerLines = headerSection === undefined ? [] : headerSection.lines
  const email = firstMatch(plain, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)
  const phone = firstMatch(plain, /(?:\+?84|0)\d{8,10}\b|(?:\+\d{1,3}[\s.-]?)?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}/)
  // CV Việt Nam thường ghi link không có scheme ("facebook.com/abc", "linkedin.com/in/x").
  const emailDomain = email.includes('@') ? email.split('@')[1].toLowerCase() : ''
  const links = Array.from(plain.matchAll(/(?:https?:\/\/[^\s)>\]]+|\b(?:[a-z0-9-]+\.)+(?:com|vn|io|dev|net|org|me)(?:\/[^\s)>\]]*)?)/gi))
    .map((match) => match[0].replace(/[.,;:]+$/, ''))
    .filter((url) => !url.includes('@') && !/^[\d.]+$/.test(url) && !/\.[a-z]{2,4}\/.*\.(png|jpg|jpeg|svg)$/i.test(url))
    // "gmail.com" chỉ là miền của email, không phải liên kết hồ sơ.
    .filter((url) => emailDomain === '' || url.toLowerCase().replace(/\/$/, '') !== emailDomain)
    .filter((url, index, all) => all.indexOf(url) === index)
    .slice(0, 5)

  let name = ''
  for (const line of headerLines.slice(0, 5)) {
    const candidate = tidy(stripInlineMarkdown(line.replace(/^[-*+•●]\s*/, '')))
    if (candidate === '' || candidate.length > 60) continue
    if (candidate.includes('@') || /https?:\/\//.test(candidate) || /^\d/.test(candidate)) continue
    name = candidate
    break
  }

  let location = ''
  for (const line of headerLines.slice(0, 14)) {
    const candidate = tidy(line.replace(/^[-*+•●]\s*/, ''))
    const match = /(hồ chí minh|ho chi minh|tp\.?hcm|tphcm|hcm|hà nội|ha noi|đà nẵng|da nang|cần thơ|binh duong|bình dương|remote|hybrid)/i.exec(candidate)
    if (match !== null) {
      location = canonicalLocation(match[1])
      break
    }
  }

  return { name, email, phone, location, links }
}

/** Đưa tên thành phố về một cách viết thống nhất. */
function canonicalLocation(value) {
  const norm = value.toLowerCase()
  if (/minh|hcm/.test(norm)) return 'Hồ Chí Minh'
  if (/hà nội|ha noi/.test(norm)) return 'Hà Nội'
  if (/đà nẵng|da nang/.test(norm)) return 'Đà Nẵng'
  if (/cần thơ/.test(norm)) return 'Cần Thơ'
  if (/bình dương|binh duong/.test(norm)) return 'Bình Dương'
  if (/remote/.test(norm)) return 'Remote'
  return 'Hybrid'
}

/** Chuỗi khớp đầu tiên hoặc chuỗi rỗng. */
function firstMatch(text, re) {
  const match = re.exec(text)
  return match === null ? '' : tidy(match[0])
}

/** Trả về toàn bộ bullet của CV theo thứ tự xuất hiện. */
export function flattenBullets(cvDoc) {
  /** @type {{ text: string, sectionKind: string, sectionTitle: string, itemHeading: string, index: number }[]} */
  const all = []
  for (const section of cvDoc.sections) {
    for (const item of section.items) {
      for (const bullet of item.bullets) {
        all.push({
          text: bullet.text,
          sectionKind: section.kind,
          sectionTitle: section.title,
          itemHeading: item.heading,
          index: bullet.index,
        })
      }
    }
  }
  return all
}

/** Toàn bộ văn bản của CV dưới dạng một chuỗi (dùng để so khớp kỹ năng). */
export function cvFullText(cvDoc) {
  const parts = []
  for (const section of cvDoc.sections) {
    parts.push(section.title)
    parts.push(...section.lines)
    for (const item of section.items) {
      parts.push(item.heading, item.org, item.period)
      for (const bullet of item.bullets) parts.push(bullet.text)
    }
  }
  return parts.join('\n')
}
