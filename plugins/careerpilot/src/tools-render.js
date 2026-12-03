/**
 * Dựng giá trị trả về và bản render tiếng Việt cho ba tool.
 *
 * Tách khỏi `tools.js` để phần kiểm tra đầu vào/ghi tệp không lẫn với phần trình bày.
 * Mọi con số ở đây đều lấy từ lõi, không tự tính lại.
 */

/** Rút gọn hồ sơ JD cho vừa mắt model, giữ đủ thông tin quyết định. */
function slimJd(jd) {
  return {
    title: jd.title,
    role: jd.role,
    seniority: jd.seniority,
    yearsRequired: jd.yearsRequired,
    company: jd.company,
    contactEmail: jd.contactEmail,
    locations: jd.locations,
    languages: jd.languages,
    mustHave: jd.mustHave.map((entry) => entry.skill),
    niceToHave: jd.niceToHave.map((entry) => entry.skill),
  }
}

/** Các dòng mô tả trong block render. */
function changesLines(changes) {
  if (changes.length === 0) return ['(không có thay đổi nào — CV vốn đã khớp thứ tự với JD)']
  return changes.map((change, index) => `${index + 1}. [${change.kind}] ${change.where}: ${change.why}`)
}

/** Đoạn văn bản mô tả điểm số. */
function scoreLine(score) {
  const delta = score.after - score.before
  const deltaText = delta === 0 ? 'không đổi' : delta > 0 ? `+${delta}` : String(delta)
  return `Điểm khớp ATS: ${score.before} → ${score.after} (${deltaText})`
}

/** Gom cảnh báo, thêm cảnh báo khi không ghi được tệp. */
function collectWarnings(resultWarnings, writeWarnings, files) {
  const all = [...resultWarnings, ...writeWarnings]
  const wrote = files.en.length + files.vi.length
  if (wrote === 0) all.push('Không có tệp nào được ghi ra đĩa.')
  return [...new Set(all)]
}

/** Tài liệu đã chọn ngôn ngữ, kèm đường dẫn tệp tương ứng. */
function pickDocuments(documents, langs, files) {
  const out = {}
  for (const lang of langs) {
    const doc = documents[lang]
    if (doc === undefined) continue
    out[lang] = {
      title: doc.title,
      slug: doc.slug,
      markdown: doc.markdown,
      paths: files[lang] ?? [],
    }
  }
  return out
}

/** Payload cho `tailor_cv`. */
export function tailorPayload({ result, langs, files, writeWarnings, dir }) {
  return {
    ok: true,
    tool: 'tailor_cv',
    summary: [
      `Vị trí: ${result.jd.role === '' ? '(JD không nêu)' : result.jd.role}`,
      scoreLine(result.score),
      `Kỹ năng khớp: ${result.matchedSkills.join(', ') || 'không có'}`,
      `Kỹ năng thiếu: ${result.missingSkills.join(', ') || 'không có'}`,
      `Thay đổi: ${result.changes.length}`,
    ].join('\n'),
    jd: slimJd(result.jd),
    score: result.score,
    matchedSkills: result.matchedSkills,
    missingSkills: result.missingSkills,
    changes: result.changes,
    gaps: result.gaps,
    documents: pickDocuments(result.documents, langs, files),
    files,
    outputDir: dir,
    warnings: collectWarnings(result.warnings, writeWarnings, files),
  }
}

/** Payload cho `write_application_letter`. */
export function letterPayload({ result, langs, files, writeWarnings, dir }) {
  return {
    ok: true,
    tool: 'write_application_letter',
    summary: [
      `Vị trí: ${result.jd.role === '' ? '(JD không nêu)' : result.jd.role}`,
      `Công ty: ${result.jd.company === '' ? '(JD không nêu)' : result.jd.company}`,
      `Tiêu đề email (EN): ${result.subject.en}`,
      `Thành tích dẫn từ CV: ${result.highlights.length}`,
      `Khoảng trống đã nêu: ${result.gaps.join(', ') || 'không có'}`,
    ].join('\n'),
    jd: slimJd(result.jd),
    subject: result.subject,
    body: result.body,
    highlights: result.highlights,
    gaps: result.gaps,
    documents: pickDocuments(result.documents, langs, files),
    files,
    outputDir: dir,
    warnings: collectWarnings(result.warnings, writeWarnings, files),
  }
}

/** Payload cho `prepare_application`. */
export function preparePayload({ result, langs, files, writeWarnings, dir }) {
  return {
    ok: true,
    tool: 'prepare_application',
    summary: result.summary,
    jd: slimJd(result.cv.jd),
    score: result.cv.score,
    matchedSkills: result.cv.matchedSkills,
    missingSkills: result.cv.missingSkills,
    changes: result.cv.changes,
    gaps: result.cv.gaps,
    subject: result.letter.subject,
    highlights: result.letter.highlights,
    cv: {
      documents: pickDocuments(result.cv.documents, langs, files),
      changes: result.cv.changes,
      score: result.cv.score,
    },
    letter: {
      documents: pickDocuments(result.letter.documents, langs, files),
      subject: result.letter.subject,
      body: result.letter.body,
    },
    files,
    outputDir: dir,
    warnings: collectWarnings(result.warnings, writeWarnings, files),
  }
}

/** Khối text của một tài liệu. */
function documentBlock(title, markdown) {
  return `\n----- ${title} -----\n${markdown}`
}

function filesBlock(files) {
  const all = [...files.en, ...files.vi]
  if (all.length === 0) return 'Tệp: (không ghi tệp nào)'
  return ['Tệp đã ghi:', ...all.map((path) => `- ${path}`)].join('\n')
}

function warningsBlock(warnings) {
  if (warnings.length === 0) return ''
  return ['', 'Cảnh báo:', ...warnings.map((warning) => `- ${warning}`)].join('\n')
}

/** Render cho `tailor_cv`. */
export function renderTailor(_args, result) {
  const text = [
    `CV đã điều chỉnh — ${result.jd.role === '' ? 'vị trí theo JD' : result.jd.role}`,
    scoreLine(result.score),
    '',
    `Kỹ năng khớp: ${result.matchedSkills.join(', ') || 'không có'}`,
    `Kỹ năng thiếu (không được thêm vào CV): ${result.missingSkills.join(', ') || 'không có'}`,
    '',
    'Thay đổi và lý do:',
    ...changesLines(result.changes),
    '',
    filesBlock(result.files),
    warningsBlock(result.warnings),
  ]
  for (const [lang, doc] of Object.entries(result.documents)) {
    text.push(documentBlock(`${doc.title} (${lang.toUpperCase()})`, doc.markdown))
  }
  return [{ type: 'text', text: text.join('\n') }]
}

/** Render cho `write_application_letter`. */
export function renderLetter(_args, result) {
  const text = [
    'Application letter đã soạn',
    `Công ty: ${result.jd.company === '' ? '(JD không nêu)' : result.jd.company}`,
    '',
    'Thành tích lấy nguyên văn từ CV:',
    ...result.highlights.map((highlight) => `- ${highlight}`),
    '',
    `Khoảng trống đã nêu trong thư: ${result.gaps.join(', ') || 'không có'}`,
    '',
    filesBlock(result.files),
    warningsBlock(result.warnings),
  ]
  for (const [lang, doc] of Object.entries(result.documents)) {
    text.push(documentBlock(`${doc.title} (${lang.toUpperCase()})`, doc.markdown))
  }
  return [{ type: 'text', text: text.join('\n') }]
}

/** Render cho `prepare_application`. */
export function renderPrepare(_args, result) {
  const text = [
    'Hồ sơ ứng tuyển đã chuẩn bị',
    result.summary,
    '',
    'Thay đổi trong CV và lý do:',
    ...changesLines(result.changes),
    '',
    'Thành tích dẫn trong thư:',
    ...(result.highlights.length === 0 ? ['(không có)'] : result.highlights.map((highlight) => `- ${highlight}`)),
    '',
    filesBlock(result.files),
    warningsBlock(result.warnings),
  ]
  for (const [lang, doc] of Object.entries(result.cv.documents)) {
    text.push(documentBlock(`CV (${lang.toUpperCase()})`, doc.markdown))
  }
  for (const [lang, doc] of Object.entries(result.letter.documents)) {
    text.push(documentBlock(`Thư ứng tuyển (${lang.toUpperCase()})`, doc.markdown))
  }
  return [{ type: 'text', text: text.join('\n') }]
}

/** Gom các hàm dựng payload/render để `tools.js` import một chỗ. */
export const finish = {
  tailorPayload,
  letterPayload,
  preparePayload,
  renderTailor,
  renderLetter,
  renderPrepare,
}
