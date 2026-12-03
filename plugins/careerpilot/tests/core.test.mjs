/**
 * Kiểm tra lõi: điểm số, bất biến trung thực, song ngữ, ghi tệp.
 *
 * Chạy: node tests/core.test.mjs  (hoặc node --test nếu sandbox cho phép)
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseCv } from '../src/cv-parse.js'
import { parseJd } from '../src/jd-parse.js'
import { scoreCvAgainstJd, scoreMarkdownAgainstJd } from '../src/score.js'
import { tailorCv } from '../src/tailor.js'
import { writeApplicationLetter } from '../src/letter.js'
import { prepareApplication } from '../src/prepare.js'
import { writeApplicationFiles, assertInside, safeFileName } from '../src/files.js'
import { markdownToDocx } from '../src/docx.js'

const here = dirname(fileURLToPath(import.meta.url))
const fixtures = join(here, 'fixtures')

const cvText = await readFile(join(fixtures, 'cv-backend-dotnet.md'), 'utf8')
const jdText = await readFile(join(fixtures, 'jd-backend-dotnet.txt'), 'utf8')
const offTargetJd = await readFile(join(fixtures, 'jd-marketing-offtarget.txt'), 'utf8')

/** Bỏ khoảng trắng thừa để so nguyên văn. */
const flat = (text) => String(text).replace(/\s+/g, ' ').trim()

/** Mọi dòng bullet trong Markdown, đã bỏ dấu `- `. */
function bulletLines(markdown) {
  return markdown
    .split('\n')
    .filter((line) => line.startsWith('- '))
    .map((line) => flat(line.slice(2)))
}

/** Hai dòng kỹ năng do plugin tự sinh, không phải câu của ứng viên. */
const GENERATED_PREFIXES = [
  '**Matched to this job:**',
  '**Also using:**',
  '**Khớp với vị trí này:**',
  '**Sử dụng thêm:**',
]

function isGeneratedBullet(line) {
  return GENERATED_PREFIXES.some((prefix) => line.startsWith(prefix))
}

test('parseCv: nhận đúng mục, liên hệ và bullet', () => {
  const cv = parseCv(cvText)
  assert.equal(cv.contact.name, 'Nguyễn Văn An')
  assert.equal(cv.contact.email, 'an.nguyen@example.com')
  assert.equal(cv.contact.location, 'Hồ Chí Minh')
  const kinds = cv.sections.map((section) => section.kind)
  for (const kind of ['summary', 'skills', 'experience', 'projects', 'education']) {
    assert.ok(kinds.includes(kind), `thiếu mục ${kind}`)
  }
  const experience = cv.sections.find((section) => section.kind === 'experience')
  assert.equal(experience.items.length, 2)
  assert.equal(experience.items[0].org, 'Công ty TNHH ABC')
  assert.equal(experience.items[0].heading, 'Backend Developer')
  assert.ok(cv.bulletCount >= 10)
})

test('parseJd: tách được bắt buộc và điểm cộng', () => {
  const jd = parseJd(jdText)
  assert.equal(jd.role, 'Backend Developer')
  assert.equal(jd.company, 'Công ty TNHH Công nghệ Sao Mai')
  assert.equal(jd.contactEmail, 'hr@saomai.example.com')
  const must = jd.mustHave.map((entry) => entry.skill)
  const nice = jd.niceToHave.map((entry) => entry.skill)
  assert.ok(must.includes('.NET'))
  assert.ok(must.includes('Docker'))
  assert.ok(!must.includes('Kubernetes'), 'Kubernetes là điểm cộng, không phải bắt buộc')
  assert.ok(nice.includes('Kubernetes'))
  assert.ok(nice.includes('Japanese'))
})

test('điểm số: CV gốc đã khớp một phần, không phải 0', () => {
  const jd = parseJd(jdText)
  const scored = scoreCvAgainstJd(parseCv(cvText), jd)
  assert.ok(scored.score > 20, `điểm quá thấp: ${scored.score}`)
  assert.ok(scored.matched.includes('.NET'))
  assert.ok(scored.matched.includes('English'), 'TOEIC 700 phải được tính là English')
  assert.ok(scored.missing.includes('Kubernetes'))
})

test('tailor: điểm sau cao hơn điểm trước', () => {
  const result = tailorCv({ cvText, jdText })
  assert.ok(
    result.score.after > result.score.before,
    `điểm phải tăng: ${result.score.before} → ${result.score.after}`,
  )
  assert.ok(result.changes.length > 0, 'phải có ít nhất một thay đổi được ghi lại')
})

test('tailor: bất biến trung thực — không bịa thêm câu nào', () => {
  const result = tailorCv({ cvText, jdText })
  const original = flat(cvText)
  for (const lang of ['en', 'vi']) {
    const bullets = bulletLines(result.documents[lang].markdown).filter((line) => !isGeneratedBullet(line))
    assert.ok(bullets.length > 0)
    for (const bullet of bullets) {
      const stem = bullet.replace(/\*\*/g, '')
      assert.ok(original.includes(stem), `câu không có trong CV gốc (${lang}): ${stem}`)
    }
  }
})

test('tailor: kỹ năng thiếu không bị chèn vào CV', () => {
  const result = tailorCv({ cvText, jdText })
  assert.ok(result.missingSkills.includes('Kubernetes'))
  for (const lang of ['en', 'vi']) {
    const skillsZone = result.documents[lang].markdown
      .split('\n')
      .filter((line) => line.startsWith('- **'))
      .join('\n')
    assert.ok(!/Kubernetes/.test(skillsZone), `Kubernetes bị chèn vào dòng kỹ năng (${lang})`)
    assert.ok(!/microservices/i.test(skillsZone) || /microservices/i.test(cvText), 'Microservices bị chèn vào CV')
  }
})

test('tailor: dự án khớp JD được đẩy lên đầu mục dự án', () => {
  const result = tailorCv({ cvText, jdText })
  const markdown = result.documents.vi.markdown
  const projectBlock = markdown.slice(markdown.indexOf('## Dự án') === -1 ? markdown.indexOf('## Projects') : markdown.indexOf('## Dự án'))
  const dotnet = projectBlock.indexOf('Hệ thống quản lý kho')
  const php = projectBlock.indexOf('Website bán sách')
  assert.ok(dotnet >= 0 && php >= 0)
  assert.ok(dotnet < php, 'dự án .NET phải đứng trước dự án PHP')
  assert.ok(
    result.changes.some((change) => change.kind === 'reorder' && /quản lý kho/.test(change.where + change.why)),
    'phải ghi lại lần đảo thứ tự dự án',
  )
})

test('tailor: song ngữ — hai bản khác nhau và đều có nội dung', () => {
  const result = tailorCv({ cvText, jdText })
  const en = result.documents.en.markdown
  const vi = result.documents.vi.markdown
  assert.ok(en.trim().length > 200)
  assert.ok(vi.trim().length > 200)
  assert.notEqual(en, vi)
  assert.match(en, /## Professional summary/)
  assert.match(vi, /## Tóm tắt/)
})

test('tailor: JD lệch ngành không làm điểm tăng', () => {
  const result = tailorCv({ cvText, jdText: offTargetJd })
  assert.ok(
    result.score.after <= result.score.before,
    `JD lệch ngành không được nâng điểm: ${result.score.before} → ${result.score.after}`,
  )
  assert.ok(result.matchedSkills.length <= 2, 'JD marketing gần như không khớp CV backend')
})

test('letter: có tiêu đề, thân thư, thành tích nguyên văn', () => {
  const result = writeApplicationLetter({ cvText, jdText })
  for (const lang of ['en', 'vi']) {
    assert.ok(result.subject[lang].trim() !== '')
    assert.ok(result.body[lang].trim().length > 200)
    assert.match(result.documents[lang].markdown, /---|Kính gửi|Dear/)
  }
  assert.notEqual(result.body.en, result.body.vi)
  const original = flat(cvText)
  for (const highlight of result.highlights) {
    const stem = flat(highlight).replace(/\*\*/g, '')
    assert.ok(original.includes(stem), `thành tích không có trong CV: ${stem}`)
  }
  assert.ok(/Sao Mai/.test(result.body.vi), 'thư phải nêu tên công ty lấy từ JD')
})

test('prepare: trả cả CV và thư, là hàm thuần (không ghi tệp)', () => {
  const result = prepareApplication({ cvText, jdText })
  assert.equal(result.files.en.length, 0)
  assert.equal(result.files.vi.length, 0)
  assert.ok(result.cv.documents.en.markdown.length > 200)
  assert.ok(result.letter.documents.vi.markdown.length > 200)
  assert.ok(result.summary.includes('Backend Developer'))
})

test('files: chặn đường dẫn thoát khỏi thư mục đích', () => {
  assert.throws(() => assertInside('/a/b', '/a/bc/d'), /ngoài thư mục/)
  assert.throws(() => assertInside('/a/b', '/a/b/../../etc'), /ngoài thư mục/)
  assert.doesNotThrow(() => assertInside('/a/b', '/a/b/c/d.md'))
  assert.equal(safeFileName('../../x'), 'x')
  assert.equal(safeFileName('Tên CV (VI)'), 'ten-cv-vi')
})

test('files: ghi .md và .docx thật, DOCX là zip hợp lệ', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'careerpilot-test-'))
  try {
    const result = prepareApplication({ cvText, jdText })
    const written = await writeApplicationFiles({
      outputDir: dir,
      applicationId: 'test-app',
      documents: [
        { docKind: 'cv', lang: 'en', markdown: result.cv.documents.en.markdown, name: 'cv-en' },
        { docKind: 'letter', lang: 'vi', markdown: result.letter.documents.vi.markdown, name: 'letter-vi' },
      ],
      formats: ['md', 'docx'],
    })
    const names = written.files.map((file) => file.name).sort()
    assert.deepEqual(names, ['cv-en.docx', 'cv-en.md', 'letter-vi.docx', 'letter-vi.md'])
    for (const file of written.files) assert.ok(file.bytes > 100, `${file.name} rỗng`)

    const docx = await readFile(join(written.dir, 'cv-en.docx'))
    assert.equal(docx.subarray(0, 2).toString('latin1'), 'PK', 'DOCX phải là zip')
    assert.ok(docx.includes(Buffer.from('word/document.xml')), 'DOCX thiếu word/document.xml')

    const listed = await readdir(written.dir)
    assert.equal(listed.length, 4)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('files: định dạng lạ bị từ chối', async () => {
  await assert.rejects(
    writeApplicationFiles({
      outputDir: tmpdir(),
      documents: [{ docKind: 'cv', lang: 'en', markdown: '# x', name: 'x' }],
      formats: ['exe'],
    }),
    /Định dạng không hỗ trợ/,
  )
})

test('files: huỷ tác vụ thì không ghi tệp', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'careerpilot-abort-'))
  try {
    const controller = new AbortController()
    controller.abort()
    await assert.rejects(
      writeApplicationFiles({
        outputDir: dir,
        applicationId: 'aborted',
        documents: [{ docKind: 'cv', lang: 'en', markdown: '# x', name: 'x' }],
        formats: ['md'],
        signal: controller.signal,
      }),
      /huỷ/,
    )
    const leftover = await readdir(join(dir, 'aborted')).catch(() => [])
    assert.deepEqual(leftover, [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('docx: Markdown có tiêu đề, bullet, đậm được dịch sang OOXML', () => {
  const buffer = markdownToDocx('# Tên\n\n## Mục\n\n- **Đậm:** nội dung\n- dòng hai\n')
  const xml = buffer.toString('latin1')
  assert.match(xml, /<w:p>/)
  assert.match(xml, /<w:b\/>/)
  assert.ok(buffer.includes(Buffer.from('•', 'utf8')), 'bullet phải là ký tự •')
  assert.ok(!xml.includes('## '), 'không được để lọt cú pháp Markdown')
  assert.ok(!xml.includes('**'), 'không được để lọt dấu đậm Markdown')
})

test('score: bản Markdown đã tối ưu cao điểm hơn bản gốc', () => {
  const jd = parseJd(jdText)
  const result = tailorCv({ cvText, jdText })
  const before = scoreMarkdownAgainstJd(cvText, jd).score
  const after = scoreMarkdownAgainstJd(result.documents.en.markdown, jd).score
  assert.ok(after > before, `${before} → ${after}`)
  assert.ok(after <= 100 && before >= 0)
})
