/**
 * Nhãn và câu mẫu song ngữ.
 *
 * Nguyên tắc: chỉ dịch **nhãn mục và câu do bộ máy tự sinh**. Nội dung do người dùng viết
 * (bullet kinh nghiệm, dòng học vấn) được giữ nguyên ngôn ngữ gốc — dịch máy mù sẽ làm sai
 * nghĩa CV, nên bộ máy không làm. Hạn chế này ghi rõ trong README.
 */

/** @typedef {'en'|'vi'} Lang */

export const LANGS = ['en', 'vi']

export const SECTION_LABELS = {
  en: {
    summary: 'Professional summary',
    skills: 'Core skills',
    experience: 'Work experience',
    projects: 'Projects',
    education: 'Education',
    certifications: 'Certifications & awards',
    languages: 'Languages',
    other: 'Additional information',
    jdAligned: 'Matched to this job',
    also: 'Also using',
    gaps: 'Not evidenced in the CV (be ready to discuss)',
  },
  vi: {
    summary: 'Tóm tắt chuyên môn',
    skills: 'Kỹ năng chính',
    experience: 'Kinh nghiệm làm việc',
    projects: 'Dự án',
    education: 'Học vấn',
    certifications: 'Chứng chỉ & giải thưởng',
    languages: 'Ngoại ngữ',
    other: 'Thông tin thêm',
    jdAligned: 'Khớp với vị trí này',
    also: 'Sử dụng thêm',
    gaps: 'Chưa có bằng chứng trong CV (cần chuẩn bị để trao đổi)',
  },
}

export const SENIORITY_WORD = {
  en: { intern: 'intern', fresher: 'fresh graduate', junior: 'junior', mid: 'mid-level', senior: 'senior', lead: 'lead' },
  vi: { intern: 'thực tập sinh', fresher: 'mới tốt nghiệp', junior: 'junior', mid: 'trung cấp', senior: 'senior', lead: 'trưởng nhóm' },
}

export const TONE_OPENERS = {
  en: {
    concise: 'I am writing to apply for the {role} position{suffix}.',
    warm: 'I was glad to see the {role} opening{suffix}, and I would like to apply.',
    formal: 'I respectfully submit my application for the {role} position{suffix}.',
  },
  vi: {
    concise: 'Tôi viết thư này để ứng tuyển vị trí {role}{suffix}.',
    warm: 'Tôi rất vui khi thấy tin tuyển dụng vị trí {role}{suffix} và mong muốn được ứng tuyển.',
    formal: 'Tôi trân trọng gửi hồ sơ ứng tuyển cho vị trí {role}{suffix}.',
  },
}

/**
 * Câu mở đầu CV, ghép từ **sự kiện có thật trong CV** (vai trò, số năm, kỹ năng khớp JD).
 * @param {Lang} lang
 * @param {{ role: string, seniority: string, years: number, topSkills: string[] }} facts
 */
export function summarySentence(lang, facts) {
  const { role, seniority, years, topSkills } = facts
  const roleText = role === '' ? (lang === 'en' ? 'Software engineer' : 'Kỹ sư phần mềm') : role
  const senior = SENIORITY_WORD[lang][seniority] ?? ''
  const skillsText = topSkills.slice(0, 4).join(', ')

  if (lang === 'en') {
    const lead = senior === '' ? roleText : `${senior.charAt(0).toUpperCase()}${senior.slice(1)} ${roleText.toLowerCase()}`
    const yearsPart = years > 0 ? ` with ${years}+ years of hands-on experience` : ''
    const skillsPart = skillsText === '' ? '' : ` Specialised in ${skillsText}.`
    return `${lead}${yearsPart}.${skillsPart}`.replace(/\s+/g, ' ').trim()
  }

  const lead = senior === '' ? roleText : `${roleText} ${senior}`
  const yearsPart = years > 0 ? ` với hơn ${years} năm kinh nghiệm thực chiến` : ''
  const skillsPart = skillsText === '' ? '' : ` Tập trung vào ${skillsText}.`
  return `${lead}${yearsPart}.${skillsPart}`.replace(/\s+/g, ' ').trim()
}

/**
 * Câu nêu vì sao phù hợp, chỉ dùng kỹ năng **đã có trong CV**.
 * @param {Lang} lang
 * @param {{ role: string, matchedSkills: string[] }} facts
 */
export function fitSentence(lang, facts) {
  const tech = facts.matchedSkills.filter((skill) => !SOFT_SKILLS.has(skill))
  const chosen = (tech.length > 0 ? tech : facts.matchedSkills).slice(0, 6)
  const role = facts.role === '' ? (lang === 'en' ? 'this role' : 'vị trí này') : facts.role
  if (chosen.length === 0) {
    return lang === 'en'
      ? `My background is a close match for ${role}, and the details are in the attached CV.`
      : `Kinh nghiệm của tôi phù hợp với ${role}, chi tiết có trong CV đính kèm.`
  }
  const list = joinList(displaySkills(chosen, lang), lang)
  return lang === 'en'
    ? `The posting calls for ${list}, which is exactly the stack I have used in production.`
    : `Tin tuyển dụng yêu cầu ${list} — đúng bộ công nghệ tôi đã dùng trong công việc thực tế.`
}

/**
 * Câu nói thẳng về khoảng trống, để không hứa điều CV không chứng minh.
 * @param {Lang} lang
 * @param {{ missingSkills: string[] }} facts
 */
export function gapSentence(lang, facts) {
  const gap = facts.missingSkills.slice(0, 3)
  if (gap.length === 0) return ''
  const list = joinList(displaySkills(gap, lang), lang)
  return lang === 'en'
    ? `I have not yet worked with ${list} in a professional setting; I am actively closing that gap and would welcome the chance to discuss it.`
    : `Tôi chưa có kinh nghiệm thực tế với ${list}; tôi đang chủ động bổ sung và sẵn sàng trao đổi thẳng thắn về điểm này.`
}

export const CLOSERS = {
  en: {
    concise: 'I would welcome the opportunity to discuss how I can contribute. My CV is attached.',
    warm: 'I would be glad to talk through how I can help the team. My CV is attached for the details.',
    formal: 'I would appreciate the opportunity to discuss my application further. My CV is attached for your review.',
  },
  vi: {
    concise: 'Tôi mong có cơ hội trao đổi thêm về cách tôi có thể đóng góp. CV của tôi được đính kèm.',
    warm: 'Tôi rất mong được trao đổi thêm về cách tôi có thể hỗ trợ đội ngũ. Chi tiết có trong CV đính kèm.',
    formal: 'Rất mong nhận được cơ hội trao đổi thêm về hồ sơ của tôi. CV đính kèm để quý công ty tham khảo.',
  },
}

export const SIGN_OFFS = {
  en: { concise: 'Best regards,', warm: 'Kind regards,', formal: 'Yours sincerely,' },
  vi: { concise: 'Trân trọng,', warm: 'Trân trọng cảm ơn,', formal: 'Kính thư,' },
}

export const GREETINGS = {
  en: { named: 'Dear {name},', unnamed: 'Dear Hiring Manager,' },
  vi: { named: 'Kính gửi {name},', unnamed: 'Kính gửi Anh/Chị phụ trách tuyển dụng,' },
}

/**
 * Tên hiển thị cho vài kỹ năng mà máy dịch sẽ ra câu vô nghĩa
 * ("chưa có kinh nghiệm với Japanese"). Còn lại giữ nguyên tên công nghệ.
 */
export const SKILL_DISPLAY = {
  English: { en: 'English', vi: 'tiếng Anh' },
  Japanese: { en: 'Japanese', vi: 'tiếng Nhật' },
  Korean: { en: 'Korean', vi: 'tiếng Hàn' },
  Chinese: { en: 'Chinese', vi: 'tiếng Trung' },
  Teamwork: { en: 'teamwork', vi: 'làm việc nhóm' },
  Communication: { en: 'communication', vi: 'giao tiếp' },
  'Problem Solving': { en: 'problem solving', vi: 'giải quyết vấn đề' },
}

/** Kỹ năng thuộc nhóm mềm: không gọi là "bộ công nghệ". */
export const SOFT_SKILLS = new Set(Object.keys(SKILL_DISPLAY))

/** Tên hiển thị của một kỹ năng. */
export function displaySkill(canonical, lang) {
  const entry = SKILL_DISPLAY[canonical]
  return entry === undefined ? canonical : entry[lang]
}

/** Tên hiển thị của một danh sách kỹ năng. */
export function displaySkills(list, lang) {
  return list.map((skill) => displaySkill(skill, lang))
}

/** Nối danh sách kiểu tự nhiên: "A, B và C" / "A, B and C". */
export function joinList(items, lang) {
  const list = items.filter((item) => typeof item === 'string' && item !== '')
  if (list.length === 0) return ''
  if (list.length === 1) return list[0]
  const head = list.slice(0, -1).join(', ')
  return `${head}${lang === 'en' ? ' and ' : ' và '}${list[list.length - 1]}`
}

/** Hậu tố " tại {company}" / " at {company}". */
export function companySuffix(lang, company) {
  if (company === '') return ''
  return lang === 'en' ? ` at ${company}` : ` tại ${company}`
}
