/**
 * Kiểm tra Phần 1 của plugin CareerPilot: `parse_cv`, `save_profile`, `get_profile`.
 *
 * Chạy: node tests/cv-part1.test.mjs
 *
 * Toàn bộ fixture được **sinh tại chỗ**, không kèm CV thật của ai: PDF dựng tay bằng cú pháp PDF tối
 * giản, DOCX dựng bằng chính bộ ghi DOCX của plugin, phần còn lại là Markdown.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile, readdir, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { apply } from '../index.js'
import { cvToolDefinitions, CV_TOOL_NAMES, parseCvTool, saveProfileTool, getProfileTool } from '../src/tools-cv.js'
import { markdownToDocx } from '../src/docx.js'
import { saveProfile, getProfile, profileId, profilesDir } from '../src/profile-store.js'

const here = dirname(fileURLToPath(import.meta.url))

/** Signal không bao giờ huỷ, giống exec của harness. */
const liveExec = { signal: new AbortController().signal }

/** PDF tối giản một trang, font Helvetica, không nén — đủ để bộ trích chữ đọc được. */
function buildPdf(lines) {
  const content = ['BT', '/F1 11 Tf', '72 780 Td', '14 TL']
  for (const line of lines) content.push(`(${line.replace(/([\\()])/g, '\\$1')}) Tj`, 'T*')
  content.push('ET')
  const stream = content.join('\n')

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ]

  let out = '%PDF-1.4\n'
  const offsets = []
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(out, 'latin1'))
    out += `${index + 1} 0 obj\n${body}\nendobj\n`
  })
  const xrefOffset = Buffer.byteLength(out, 'latin1')
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

/** Nội dung CV tổng hợp — không có dữ liệu của người thật. */
const PDF_LINES = [
  'NGUYEN VAN TEST',
  'Backend Developer',
  'nguyenvantest@example.com | 0901234567 | TP. Ho Chi Minh',
  'MUC TIEU NGHE NGHIEP',
  'Backend developer voi 4 nam kinh nghiem .NET va SQL Server.',
  'KINH NGHIEM LAM VIEC',
  '2022 - 2025 Cong ty ABC | Backend Developer',
  '- Xay dung API cho he thong thanh toan.',
  '- Toi uu truy van SQL, giam thoi gian phan hoi 40%.',
  'HOC VAN',
  '2016 - 2020 Dai hoc Bach Khoa | Ky thuat phan mem',
  'KY NANG',
  'C#, .NET, SQL Server, Docker',
]

const MARKDOWN_CV = [
  '# TRAN THI TEST',
  'Frontend Developer · tranthitest@example.com · 0912345678 · Ha Noi',
  '',
  '## Mục tiêu nghề nghiệp',
  'Frontend developer 3 năm kinh nghiệm với React và TypeScript.',
  '',
  '## Kinh nghiệm làm việc',
  '### Công ty XYZ | Frontend Developer (2021 - 2024)',
  '- Xây dựng dashboard quản trị bằng React và TypeScript.',
  '- Giảm thời gian tải trang đầu từ 4,2s xuống 1,6s.',
  '',
  '## Học vấn',
  '2017 - 2021 Đại học Quốc gia | Công nghệ thông tin',
  '',
  '## Kỹ năng',
  '- React, TypeScript, Vite, Testing Library',
].join('\n')

/** Thư mục tạm làm workspace cho các test có ghi tệp. */
async function withTempWorkspace(run) {
  const dir = await mkdtemp(join(tmpdir(), 'careerpilot-part1-'))
  const previous = process.cwd()
  process.chdir(dir)
  try {
    await run(dir)
  } finally {
    process.chdir(previous)
    await rm(dir, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------------------
// Đăng ký và hợp đồng
// ---------------------------------------------------------------------------

test('đăng ký: apply() chỉ gắn ba tool của Phần 1', () => {
  /** @type {{ name: string }[]} */
  const registered = []
  apply({ tools: { register: (definition) => registered.push(definition) } })
  assert.deepEqual(registered.map((definition) => definition.name).sort(), [...CV_TOOL_NAMES].sort())
  assert.deepEqual(CV_TOOL_NAMES, ['parse_cv', 'save_profile', 'get_profile'])
})

test('hợp đồng: mỗi tool có mô tả, schema tham số đóng, có render và execute', () => {
  for (const definition of cvToolDefinitions) {
    assert.equal(typeof definition.name, 'string')
    assert.ok(definition.description.length > 60, `${definition.name}: mô tả quá ngắn`)
    assert.equal(definition.parameters.type, 'object')
    assert.equal(definition.parameters.additionalProperties, false)
    assert.equal(definition.output.schema.type, 'object')
    assert.equal(typeof definition.output.render, 'function')
    assert.equal(typeof definition.execute, 'function')
    assert.equal(definition.output.schema.additionalProperties, true)
  }
})

test('hợp đồng: Master CV đúng tám khoá, contact đúng bốn khoá', () => {
  const master = parseCvTool.output.schema.properties.masterCv
  assert.deepEqual(
    [...master.required].sort(),
    ['contact', 'education', 'experience', 'name', 'projects', 'skills', 'summary'],
  )
  assert.equal(master.additionalProperties, false)
  assert.deepEqual([...master.properties.contact.required].sort(), ['email', 'links', 'location', 'phone'])
  assert.equal(master.properties.contact.additionalProperties, false)
})

// ---------------------------------------------------------------------------
// parse_cv
// ---------------------------------------------------------------------------

test('parse_cv: đọc PDF tổng hợp thành Master CV đầy đủ', async () => {
  await withTempWorkspace(async () => {
    const path = join(process.cwd(), 'cv.pdf')
    await writeFile(path, buildPdf(PDF_LINES))

    const result = await parseCvTool.execute({ cvPath: path }, liveExec)

    assert.equal(result.ok, true)
    assert.equal(result.format, 'pdf')
    assert.equal(result.pages, 1)
    assert.deepEqual(Object.keys(result.masterCv).sort(), [
      'contact', 'education', 'experience', 'name', 'projects', 'skills', 'summary',
    ])

    const master = result.masterCv
    assert.equal(master.name, 'NGUYEN VAN TEST')
    assert.equal(master.contact.email, 'nguyenvantest@example.com')
    assert.equal(master.contact.phone, '0901234567')
    assert.equal(master.contact.location, 'Hồ Chí Minh')
    assert.match(master.summary, /4 nam kinh nghiem/)
    assert.deepEqual(master.skills, ['C#', '.NET', 'SQL Server', 'Docker'])
    assert.equal(master.experience.length, 1)
    assert.equal(master.experience[0].name, 'Cong ty ABC')
    assert.equal(master.experience[0].title, 'Backend Developer')
    assert.equal(master.experience[0].period, '2022 - 2025')
    assert.equal(master.experience[0].bullets.length, 2)
    assert.equal(master.education.length, 1)
    assert.equal(master.education[0].school, 'Dai hoc Bach Khoa')
    assert.deepEqual(master.projects, [])
    assert.deepEqual(result.warnings, [])
  })
})

test('parse_cv: mọi dòng giữ nguyên văn bản CV, không thêm chữ', async () => {
  await withTempWorkspace(async () => {
    const path = join(process.cwd(), 'cv.pdf')
    await writeFile(path, buildPdf(PDF_LINES))
    const result = await parseCvTool.execute({ cvPath: path }, liveExec)

    for (const item of [...result.masterCv.experience, ...result.masterCv.projects]) {
      for (const bullet of item.bullets) {
        // Nguyên văn (bỏ bullet "•"/"-") phải nằm trong một dòng của PDF gốc.
        const body = bullet.text.replace(/^[-*+•●]\s*/, '')
        assert.ok(
          PDF_LINES.some((line) => line.includes(body)),
          `bullet không truy nguyên được về PDF gốc: ${body}`,
        )
      }
    }
  })
})

test('parse_cv: đọc DOCX', async () => {
  await withTempWorkspace(async () => {
    const path = join(process.cwd(), 'cv.docx')
    await writeFile(path, markdownToDocx(MARKDOWN_CV))

    const result = await parseCvTool.execute({ cvPath: path }, liveExec)
    assert.equal(result.format, 'docx')
    assert.equal(result.masterCv.name, 'TRAN THI TEST')
    assert.equal(result.masterCv.contact.email, 'tranthitest@example.com')
    assert.equal(result.masterCv.contact.location, 'Hà Nội')
    assert.deepEqual(result.masterCv.skills, ['React', 'TypeScript', 'Vite', 'Testing Library'])
    assert.equal(result.masterCv.experience[0].name, 'Công ty XYZ')
    assert.equal(result.masterCv.experience[0].bullets.length, 2)
    assert.equal(result.masterCv.education[0].school, 'Đại học Quốc gia')
  })
})

test('parse_cv: đọc Markdown, kể cả tiêu đề mục gõ không dấu', async () => {
  await withTempWorkspace(async () => {
    const unaccented = MARKDOWN_CV
      .replace('## Mục tiêu nghề nghiệp', '## MUC TIEU NGHE NGHIEP')
      .replace('## Kinh nghiệm làm việc', '## KINH NGHIEM LAM VIEC')
      .replace('## Học vấn', '## HOC VAN')
      .replace('## Kỹ năng', '## KY NANG')
    const path = join(process.cwd(), 'cv.md')
    await writeFile(path, unaccented, 'utf8')

    const result = await parseCvTool.execute({ cvPath: path }, liveExec)
    assert.equal(result.format, 'md')
    assert.match(result.masterCv.summary, /React và TypeScript/)
    assert.equal(result.masterCv.experience.length, 1)
    assert.equal(result.masterCv.education.length, 1)
    assert.equal(result.masterCv.skills.length, 4)
  })
})

test('parse_cv: nhận cvText trực tiếp', async () => {
  const result = await parseCvTool.execute({ cvText: MARKDOWN_CV }, liveExec)
  assert.equal(result.format, 'text')
  assert.equal(result.masterCv.name, 'TRAN THI TEST')
})

test('parse_cv: từ chối đầu vào sai', async () => {
  const both = await parseCvTool.execute({ cvText: MARKDOWN_CV, cvPath: 'x.md' }, liveExec).catch((error) => error)
  assert.match(both.message, /đúng một trong cvText \/ cvPath/)

  const neither = await parseCvTool.execute({}, liveExec).catch((error) => error)
  assert.match(neither.message, /đúng một trong cvText \/ cvPath/)

  const unknown = await parseCvTool.execute({ cvText: MARKDOWN_CV, jdPath: 'x.txt' }, liveExec).catch((error) => error)
  assert.match(unknown.message, /Tham số không hợp lệ: jdPath/)

  await withTempWorkspace(async () => {
    const missing = await parseCvTool.execute({ cvPath: join(process.cwd(), 'khong-co.pdf') }, liveExec).catch((error) => error)
    assert.match(missing.message, /Không tìm thấy tệp CV/)

    const empty = join(process.cwd(), 'rong.txt')
    await writeFile(empty, '   \n', 'utf8')
    const emptyResult = await parseCvTool.execute({ cvPath: empty }, liveExec).catch((error) => error)
    assert.match(emptyResult.message, /rỗng|Không trích được/)

    const pdfLike = join(process.cwd(), 'anh.pdf')
    await writeFile(pdfLike, Buffer.from('%PDF-1.4\nkhong phai pdf that\n%%EOF\n', 'latin1'))
    const brokenResult = await parseCvTool.execute({ cvPath: pdfLike }, liveExec).catch((error) => error)
    assert.ok(brokenResult instanceof Error, 'PDF không có lớp chữ phải bị từ chối rõ ràng')
  })
})

// ---------------------------------------------------------------------------
// save_profile / get_profile
// ---------------------------------------------------------------------------

const MASTER_SAMPLE = {
  name: 'NGUYEN VAN TEST',
  contact: { email: 'nguyenvantest@example.com', phone: '0901234567', location: 'Hồ Chí Minh', links: [] },
  summary: 'Backend developer voi 4 nam kinh nghiem.',
  skills: ['C#', '.NET'],
  experience: [{ name: 'Cong ty ABC', title: 'Backend Developer', period: '2022 - 2025', bullets: [{ text: 'Xay dung API.', sourceLine: 8 }] }],
  education: [{ school: 'Dai hoc Bach Khoa', degree: 'Ky thuat phan mem', period: '2016 - 2020', details: [] }],
  projects: [],
}

test('save_profile + get_profile: ghi JSON và đọc lại đúng Master CV', async () => {
  await withTempWorkspace(async (dir) => {
    const saved = await saveProfileTool.execute({ masterCv: MASTER_SAMPLE, label: 'CV test' }, liveExec)
    assert.equal(saved.ok, true)
    assert.equal(saved.id, 'nguyen-van-test')
    assert.ok(saved.file.endsWith('.json'))
    assert.ok(saved.file.startsWith(profilesDir()))

    const onDisk = JSON.parse(await readFile(saved.file, 'utf8'))
    assert.equal(onDisk.masterCv.name, 'NGUYEN VAN TEST')
    assert.equal(onDisk.label, 'CV test')

    const index = JSON.parse(await readFile(join(dir, 'data', 'profiles', 'index.json'), 'utf8'))
    assert.equal(index.profiles.length, 1)
    assert.equal(index.profiles[0].id, 'nguyen-van-test')

    const loaded = await getProfileTool.execute({}, liveExec)
    assert.equal(loaded.ok, true)
    assert.equal(loaded.found, true)
    assert.deepEqual(loaded.masterCv, MASTER_SAMPLE)
  })
})

test('save_profile: trùng id thì thêm hậu tố, overwrite thì ghi đè', async () => {
  await withTempWorkspace(async () => {
    const first = await saveProfileTool.execute({ masterCv: MASTER_SAMPLE }, liveExec)
    const second = await saveProfileTool.execute({ masterCv: MASTER_SAMPLE }, liveExec)
    assert.equal(first.id, 'nguyen-van-test')
    assert.equal(second.id, 'nguyen-van-test-2')
    assert.equal(second.replaced, false)

    const over = await saveProfileTool.execute({ masterCv: MASTER_SAMPLE, id: 'nguyen-van-test', overwrite: true }, liveExec)
    assert.equal(over.replaced, true)
    assert.equal(over.id, 'nguyen-van-test')
  })
})

test('save_profile: id độc hại không thoát được khỏi data/profiles', async () => {
  await withTempWorkspace(async (dir) => {
    const saved = await saveProfileTool.execute({ masterCv: MASTER_SAMPLE, id: '../../thoat-ra-ngoai' }, liveExec)
    const inside = profilesDir()
    assert.ok(saved.file.startsWith(`${inside}${sep}`), `tệp phải nằm trong ${inside}, nhận: ${saved.file}`)
    assert.equal(saved.file.includes('thoat-ra-ngoai'), true)
    const up = join(dir, '..', 'thoat-ra-ngoai.json')
    await assert.rejects(readFile(up, 'utf8'))
  })
})

test('save_profile: từ chối masterCv thiếu khoá hoặc sai kiểu', async () => {
  const missing = await saveProfileTool.execute({ masterCv: { name: 'X' } }, liveExec).catch((error) => error)
  assert.match(missing.message, /thiếu khoá bắt buộc/)

  const none = await saveProfileTool.execute({}, liveExec).catch((error) => error)
  assert.match(none.message, /Thiếu `masterCv`/)

  const unknown = await saveProfileTool.execute({ masterCv: MASTER_SAMPLE, extra: 1 }, liveExec).catch((error) => error)
  assert.match(unknown.message, /Tham số không hợp lệ: extra/)
})

test('get_profile: chưa có profile nào thì trả found=false kèm hướng dẫn', async () => {
  await withTempWorkspace(async () => {
    const result = await getProfileTool.execute({}, liveExec)
    assert.equal(result.found, false)
    assert.deepEqual(result.available, [])
    assert.match(result.warnings.join(' '), /Chưa có profile nào/)
  })
})

test('get_profile: id sai thì liệt kê profile đang có', async () => {
  await withTempWorkspace(async () => {
    await saveProfileTool.execute({ masterCv: MASTER_SAMPLE }, liveExec)
    const result = await getProfileTool.execute({ id: 'khong-ton-tai' }, liveExec)
    assert.equal(result.found, false)
    assert.match(result.warnings.join(' '), /Đang có: nguyen-van-test/)
    assert.equal(result.available.length, 1)
  })
})

test('profile-store: index hỏng thì tự dựng lại từ các tệp profile', async () => {
  await withTempWorkspace(async (dir) => {
    const saved = await saveProfile({ masterCv: MASTER_SAMPLE, label: 'bị mất index' })
    await writeFile(join(dir, 'data', 'profiles', 'index.json'), 'không phải json', 'utf8')
    const loaded = await getProfile({})
    assert.equal(loaded.found, true)
    assert.equal(loaded.id, saved.id)
    assert.equal(loaded.masterCv.name, 'NGUYEN VAN TEST')
  })
})

test('profile-store: profileId chuẩn hoá id', () => {
  assert.equal(profileId('Nguyễn Văn Test'), 'nguyen-van-test')
  assert.equal(profileId(''), 'profile')
  assert.equal(profileId('../../etc/passwd'), 'etc-passwd')
  assert.ok(profileId('a'.repeat(200)).length <= 80)
})

test('ổ đĩa: data/profiles nằm trong workspace và được bỏ qua bởi git', async () => {
  await withTempWorkspace(async () => {
    await saveProfileTool.execute({ masterCv: MASTER_SAMPLE }, liveExec)
    const names = await readdir(profilesDir())
    assert.ok(names.includes('index.json'))

    const ignore = await readFile(join(here, '..', '..', '..', '.gitignore'), 'utf8').catch(() => '')
    assert.match(ignore, /data\/profiles/)
  })
})
