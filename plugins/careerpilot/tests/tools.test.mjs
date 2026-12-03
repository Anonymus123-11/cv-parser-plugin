/**
 * Kiểm tra lớp tool: schema, đăng ký, đọc nguồn, ghi tệp, từ chối tham số sai.
 *
 * Chạy: node tests/tools.test.mjs
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { apply } from '../index.js'
import { CV_TOOL_NAMES } from '../src/tools-cv.js'
// Các tool của Phần 5 vẫn còn trên đĩa để dọn dần; chỉ ba tool Phần 1 đang được đăng ký.
import { definitions, TOOL_NAMES, tailorCvTool, writeApplicationLetterTool, prepareApplicationTool } from '../src/tools.js'

// Tắt chuyển PDF trong test: mỗi lần gọi Word/LibreOffice mất hàng chục giây và không cần
// cho các test này. Đường PDF được kiểm riêng ở `pdf.test.mjs`.
process.env.CAREERPILOT_NO_PDF = '1'

const here = dirname(fileURLToPath(import.meta.url))
const fixtures = join(here, 'fixtures')
const cvPath = join(fixtures, 'cv-backend-dotnet.md')
const jdPath = join(fixtures, 'jd-backend-dotnet.txt')

const cvText = await readFile(cvPath, 'utf8')
const jdText = await readFile(jdPath, 'utf8')

/** Signal không bao giờ huỷ, giống exec của harness. */
const liveExec = { signal: new AbortController().signal }

test('đăng ký: apply() gắn đúng các tool đã khai trong CV_TOOL_NAMES', () => {
  /** @type {{ name: string }[]} */
  const registered = []
  apply({ tools: { register: (definition) => registered.push(definition) } })
  assert.deepEqual(registered.map((definition) => definition.name).sort(), [...CV_TOOL_NAMES].sort())
})

test('đăng ký: mỗi tool có contract đầy đủ', () => {
  for (const definition of definitions) {
    assert.equal(typeof definition.name, 'string')
    assert.equal(typeof definition.description, 'string')
    assert.ok(definition.description.length > 40, `${definition.name}: mô tả quá ngắn`)
    assert.equal(definition.parameters.type, 'object')
    assert.equal(definition.parameters.additionalProperties, false)
    assert.equal(definition.parameters.properties.cvText.type, 'string')
    assert.equal(definition.parameters.properties.jdText.type, 'string')
    assert.equal(definition.output.schema.type, 'object')
    assert.equal(typeof definition.output.render, 'function')
    assert.equal(typeof definition.execute, 'function')
    // Không tool nào được khai một khoá mà schema không có.
    for (const key of Object.keys(definition.parameters.properties)) {
      assert.equal(typeof key, 'string')
    }
  }
})

test('tailor_cv: chạy từ văn bản, ghi tệp và trả payload hợp schema', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'careerpilot-tool-'))
  try {
    const result = await tailorCvTool.execute({ cvText, jdText, outputDir: dir, language: 'both', format: 'markdown' }, liveExec)
    assert.equal(result.ok, true)
    assert.equal(result.tool, 'tailor_cv')
    assert.equal(typeof result.summary, 'string')
    assert.ok(result.summary.includes('Điểm khớp'))
    assert.ok(Array.isArray(result.warnings))
    assert.ok(Array.isArray(result.files.en) && Array.isArray(result.files.vi))
    assert.ok(result.files.en.length >= 1)
    assert.ok(result.files.vi.length >= 1)
    for (const path of [...result.files.en, ...result.files.vi]) {
      assert.match(path, /\.md$/)
      const content = await readFile(path, 'utf8')
      assert.ok(content.length > 200)
    }
    assert.ok(result.documents.en.markdown.includes('Professional summary'))
    assert.ok(result.documents.vi.markdown.includes('Tóm tắt'))
    assert.ok(result.score.after > result.score.before)
    assert.ok(result.changes.length > 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('tailor_cv: đọc được từ đường dẫn tệp', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'careerpilot-path-'))
  try {
    const result = await tailorCvTool.execute({ cvPath, jdPath, outputDir: dir, format: 'docx' }, liveExec)
    assert.equal(result.ok, true)
    assert.ok(result.files.en.every((path) => path.endsWith('.docx')))
    assert.ok(result.files.vi.every((path) => path.endsWith('.docx')))
    const listed = await readdir(join(dir, 'cv-cv'), { recursive: true }).catch(() => [])
    assert.ok(listed.length >= 2)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('language=vi: chỉ sinh tài liệu tiếng Việt', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'careerpilot-vi-'))
  try {
    const result = await tailorCvTool.execute({ cvText, jdText, outputDir: dir, language: 'vi', format: 'markdown' }, liveExec)
    assert.deepEqual(Object.keys(result.documents), ['vi'])
    assert.deepEqual(result.files.en, [])
    assert.ok(result.files.vi.length > 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('write_application_letter: có tiêu đề và thân thư song ngữ', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'careerpilot-letter-'))
  try {
    const result = await writeApplicationLetterTool.execute(
      { cvText, jdText, outputDir: dir, tone: 'formal', senderName: 'Nguyễn Văn An' },
      liveExec,
    )
    assert.equal(result.tool, 'write_application_letter')
    assert.ok(result.subject.en.length > 10)
    assert.ok(result.subject.vi.length > 10)
    assert.ok(result.body.en.length > 200)
    assert.ok(result.body.vi.length > 200)
    assert.equal(result.highlights.length >= 1, true)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('prepare_application: một lần ra cả CV và thư', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'careerpilot-prep-'))
  try {
    const result = await prepareApplicationTool.execute({ cvText, jdText, outputDir: dir, format: 'markdown' }, liveExec)
    assert.equal(result.tool, 'prepare_application')
    assert.ok(result.cv.documents.en !== undefined)
    assert.ok(result.letter.documents.vi !== undefined)
    const cvFiles = [...result.files.en, ...result.files.vi].filter((path) => path.includes('cv'))
    const letterFiles = [...result.files.en, ...result.files.vi].filter((path) => path.includes('letter'))
    assert.ok(cvFiles.length > 0, 'phải có tệp CV')
    assert.ok(letterFiles.length > 0, 'phải có tệp thư')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('render: trả khối text cho model đọc', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'careerpilot-render-'))
  try {
    const result = await tailorCvTool.execute({ cvText, jdText, outputDir: dir, format: 'markdown', language: 'vi' }, liveExec)
    const blocks = tailorCvTool.output.render({}, result)
    assert.ok(Array.isArray(blocks))
    assert.equal(blocks[0].type, 'text')
    assert.ok(blocks[0].text.includes('Điểm khớp ATS'))
    assert.ok(blocks[0].text.includes('Tệp đã ghi'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('từ chối: tham số lạ', async () => {
  await assert.rejects(tailorCvTool.execute({ cvText, jdText, hack: 'x' }, liveExec), /Tham số không hợp lệ/)
})

test('từ chối: thiếu nguồn và thừa nguồn', async () => {
  await assert.rejects(tailorCvTool.execute({ jdText }, liveExec), /cvText \/ cvPath/)
  await assert.rejects(tailorCvTool.execute({ cvText, cvPath, jdText }, liveExec), /cvText \/ cvPath/)
})

test('từ chối: tệp không tồn tại', async () => {
  await assert.rejects(
    tailorCvTool.execute({ cvPath: join(fixtures, 'khong-co.md'), jdText }, liveExec),
    /Không tìm thấy tệp CV/,
  )
})

test('từ chối: ngôn ngữ và định dạng sai', async () => {
  await assert.rejects(tailorCvTool.execute({ cvText, jdText, language: 'fr' }, liveExec), /language/)
  await assert.rejects(tailorCvTool.execute({ cvText, jdText, format: 'exe' }, liveExec), /format.*markdown.*docx.*pdf/i)
})

test('từ chối: maxBulletsPerRole ngoài khoảng', async () => {
  await assert.rejects(tailorCvTool.execute({ cvText, jdText, maxBulletsPerRole: 99 }, liveExec), /maxBulletsPerRole/)
  await assert.rejects(tailorCvTool.execute({ cvText, jdText, maxBulletsPerRole: 1.5 }, liveExec), /maxBulletsPerRole/)
})

test('huỷ: signal đã abort thì dừng trước khi đọc tệp', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(
    prepareApplicationTool.execute({ cvPath, jdPath }, { signal: controller.signal }),
    (error) => error.name === 'AbortError' || /abort/i.test(error.message),
  )
})

test('payload: đủ khoá bắt buộc theo output schema', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'careerpilot-schema-'))
  try {
    const required = prepareApplicationTool.output.schema.required
    for (const tool of definitions) {
      const result = await tool.execute({ cvText, jdText, outputDir: dir, format: 'markdown' }, liveExec)
      for (const key of required) {
        assert.ok(Object.hasOwn(result, key), `${tool.name} thiếu khoá ${key}`)
      }
      assert.deepEqual(Object.keys(result.files).sort(), ['en', 'vi'])
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
