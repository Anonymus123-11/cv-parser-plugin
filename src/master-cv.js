/**
 * Master CV JSON — nguồn dữ liệu duy nhất cho mọi bước sau (Job Hunter, Phần 1).
 *
 * Đúng 8 khoá: `name`, `contact`, `summary`, `skills`, `experience`, `education`, `projects`.
 * Hai khoá có tiền tố `_` là **metadata**, không thuộc Master CV: `_warnings` (chỗ không đọc được) và
 * `_stats` (số dòng/số bullet) — để agent biết dữ liệu nào thiếu thay vì tưởng CV sạch.
 *
 * Bất biến trung thực: không thêm chữ nào không có trong CV. Mỗi bullet giữ `sourceLine` để truy
 * nguyên về dòng gốc; phần nào không nhận dạng được thì nằm trong `_warnings`, không bị nuốt im lặng.
 */

import { parseCv, extractPeriod } from './cv-parse.js'
import { tidy } from './text.js'

/** @typedef {{ text: string, sourceLine: number }} MasterBullet */
/** @typedef {{ school: string, degree: string, period: string, details: string[] }} MasterEducation */
/** @typedef {{ name: string, title: string, period: string, bullets: MasterBullet[] }} MasterExperience */
/** @typedef {{ name: string, period: string, bullets: MasterBullet[] }} MasterProject */
/** @typedef {{ email: string, phone: string, location: string, links: string[] }} MasterContact */
/** @typedef {{
 *   name: string,
 *   contact: MasterContact,
 *   summary: string,
 *   skills: string[],
 *   experience: MasterExperience[],
 *   education: MasterEducation[],
 *   projects: MasterProject[]
 * }} MasterCv */

/** Bỏ phần thời gian khỏi dòng để lấy tên trường/công ty. */
function withoutPeriod(text) {
  const period = extractPeriod(text)
  const stripped = period === '' ? text : text.replace(period, ' ')
  return tidy(stripped).replace(/[(\[]\s*[)\]]/g, '').replace(/\s*[–—|]\s*$/, '').replace(/\s{2,}/g, ' ').trim()
}

/**
 * Ghép mục `education` (bộ tách CV chỉ giữ `lines` cho mục này) thành object.
 *
 * TopCV và phần lớn CV Việt Nam ghi mỗi trường trên một dòng: "Trường ĐH X — Chuyên ngành (2019-2023)".
 * Dòng không có tên trường rõ ràng vẫn được giữ, không đoán bừa.
 */
function buildEducation(section) {
  /** @type {MasterEducation[]} */
  const list = []
  const lines = [...section.lines.map((line) => tidy(line.replace(/^[-*+•]\s*/, '')))].filter((line) => line !== '')

  for (const line of lines) {
    const period = extractPeriod(line)
    const body = withoutPeriod(line)
    if (body === '') continue
    const parts = body.split(/\s*[|–—]\s*|\s+-\s+/).map(tidy).filter(Boolean)
    const school = parts[0] ?? body
    const degree = parts.slice(1).join(' — ')
    const last = list[list.length - 1]
    // Dòng phụ (không có tên trường riêng, ví dụ "GPA 3.2/4.0") được gắn vào mục ngay trước.
    if (last !== undefined && degree === '' && period === '') {
      last.details.push(body)
      continue
    }
    list.push({ school, degree, period, details: [] })
  }
  return list
}

/**
 * Chuyển `CvDoc` (bộ tách CV) thành Master CV JSON.
 *
 * @param {ReturnType<typeof parseCv>} doc
 * @returns {{ master: MasterCv, warnings: string[], stats: { lines: number, bullets: number, sections: number } }}
 */
export function masterCvFromDoc(doc) {
  /** @type {string[]} */
  const warnings = []
  const sections = doc.sections

  /** @type {MasterExperience[]} */
  const experience = []
  /** @type {MasterProject[]} */
  const projects = []
  /** @type {MasterEducation[]} */
  const education = []
  /** @type {string[]} */
  const summaryParts = []
  /** @type {string[]} */
  const skills = []

  const seenSkill = new Set()
  for (const skill of doc.skills) {
    const key = skill.toLowerCase()
    if (seenSkill.has(key)) continue
    seenSkill.add(key)
    skills.push(skill)
  }

  for (const section of sections) {
    if (section.kind === 'summary') {
      for (const line of section.lines) summaryParts.push(tidy(line.replace(/^[-*+•]\s*/, '')))
      for (const item of section.items) {
        for (const bullet of item.bullets) summaryParts.push(bullet.text)
        if (item.heading !== '') summaryParts.push(item.heading)
      }
      continue
    }

    if (section.kind === 'experience') {
      for (const item of section.items) {
        // TopCV ghi "Công ty — Vị trí"; bộ tách đặt `org` = công ty, `heading` = vị trí.
        experience.push({
          name: item.org !== '' ? item.org : item.heading,
          title: item.org !== '' ? item.heading : '',
          period: item.period,
          bullets: item.bullets.map((bullet) => ({ text: bullet.text, sourceLine: bullet.sourceLine })),
        })
      }
      // Dòng không thành item (CV viết dạng đoạn) vẫn được giữ, không mất nội dung.
      for (const line of section.lines) {
        const text = tidy(line.replace(/^[-*+•]\s*/, ''))
        if (text === '') continue
        experience.push({ name: '', title: '', period: extractPeriod(text), bullets: [{ text, sourceLine: 0 }] })
      }
      if (experience.length === 0) warnings.push('Mục kinh nghiệm làm việc rỗng sau khi tách.')
      continue
    }

    if (section.kind === 'projects') {
      for (const item of section.items) {
        projects.push({
          name: item.heading !== '' ? item.heading : item.org,
          period: item.period,
          bullets: item.bullets.map((bullet) => ({ text: bullet.text, sourceLine: bullet.sourceLine })),
        })
      }
      for (const line of section.lines) {
        const text = tidy(line.replace(/^[-*+•]\s*/, ''))
        if (text === '') continue
        projects.push({ name: text, period: extractPeriod(text), bullets: [] })
      }
      continue
    }

    if (section.kind === 'education') {
      education.push(...buildEducation(section))
      continue
    }

    if (section.kind === 'skills') continue

    if (section.kind === 'other' && section.title !== 'Header') {
      // Không nhận dạng được tiêu đề mục → nói ra, để người dùng biết dữ liệu nào chưa vào Master CV.
      const lineCount = section.lines.length + section.items.length
      warnings.push(`Mục "${section.title}" chưa được ánh xạ (${lineCount} khối) — nội dung vẫn còn trong CV gốc.`)
    }
  }

  if (experience.length === 0) warnings.push('Không tìm thấy mục kinh nghiệm làm việc — kiểm tra lại tiêu đề mục trong CV.')
  if (education.length === 0) warnings.push('Không tìm thấy mục học vấn.')
  if (skills.length === 0) warnings.push('Không tìm thấy mục kỹ năng.')

  const summary = tidy(summaryParts.join(' ')).replace(/\s{2,}/g, ' ')
  if (summary === '') warnings.push('Không tìm thấy mục tóm tắt/mục tiêu nghề nghiệp.')

  /** @type {MasterCv} */
  const master = {
    name: tidy(doc.contact.name),
    contact: {
      email: doc.contact.email,
      phone: doc.contact.phone,
      location: doc.contact.location,
      links: doc.contact.links,
    },
    summary,
    skills,
    experience,
    education,
    projects,
  }

  if (master.name === '') warnings.push('Không tìm thấy tên ứng viên ở phần đầu CV.')
  if (master.contact.email === '' && master.contact.phone === '') warnings.push('Không tìm thấy email hoặc số điện thoại.')

  return {
    master,
    warnings,
    stats: { lines: doc.lineCount, bullets: doc.bulletCount, sections: sections.length },
  }
}

/**
 * Text CV (Markdown hoặc text thường) → Master CV JSON.
 *
 * @param {string} cvText
 */
export function parseMasterCv(cvText) {
  return masterCvFromDoc(parseCv(cvText))
}

/** Đếm số bullet trong Master CV (dùng cho thống kê và test). */
export function countMasterBullets(master) {
  let total = 0
  for (const item of master.experience) total += item.bullets.length
  for (const item of master.projects) total += item.bullets.length
  for (const item of master.education) total += item.details.length
  return total
}
