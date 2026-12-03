import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { isInsideDirectory, resolveExportDir, resolveExportFilePath } from '../src/export/paths.js'
import { postJson, startTestServer } from './helpers/harness.mjs'
import fakeCore from './fixtures/fake-core.mjs'

const APPLICATION_ID = 'app-demo-1'
const MARKDOWN = '# Nguyen Van A\n\nBackend Developer\n'

const DOCUMENTS = [
  { name: 'cv-en', markdown: MARKDOWN },
  { name: 'letter-vi', markdown: '# Ứng tuyển\n\nKính gửi quý công ty.\n' },
]

test('resolveExportFilePath stays inside the export root and rejects traversal', () => {
  const root = 'D:\\CareerPilot-plugin\\data\\runtime\\exports'

  const safe = resolveExportFilePath(root, APPLICATION_ID, 'cv-en.md')
  assert.equal(isInsideDirectory(resolveExportDir(root, APPLICATION_ID), safe), true)

  for (const filename of ['../package.json', '..\\package.json', '../../etc/passwd', '.', '..', 'a/b.md']) {
    assert.throws(
      () => resolveExportFilePath(root, APPLICATION_ID, filename),
      /may only contain|plain name/,
      `expected "${filename}" to be rejected`,
    )
  }

  for (const applicationId of ['..', '../..', 'a/b', '..\\..\\windows']) {
    assert.throws(
      () => resolveExportDir(root, applicationId),
      /may only contain|plain name/,
      `expected applicationId "${applicationId}" to be rejected`,
    )
  }
})

test('POST /api/export writes markdown and the download route serves it', async (t) => {
  const server = await startTestServer()
  t.after(() => server.close())

  const { status, json } = await postJson(server.baseUrl, '/api/export', {
    applicationId: APPLICATION_ID,
    format: 'markdown',
    documents: DOCUMENTS,
  })
  assert.equal(status, 200, `expected 200, body: ${JSON.stringify(json)}`)
  assert.deepEqual(Object.keys(json).sort(), ['dir', 'files', 'warnings'])

  const names = json.files.map((file) => file.name).sort()
  assert.deepEqual(names, ['cv-en.md', 'letter-vi.md'])
  for (const file of json.files) assert.ok(file.bytes > 0)

  assert.equal(isInsideDirectory(server.exportsDir, json.dir), true)
  const onDisk = join(server.exportsDir, APPLICATION_ID, 'cv-en.md')
  assert.equal(existsSync(onDisk), true)

  const download = await fetch(`${server.baseUrl}/api/export/${APPLICATION_ID}/cv-en.md`)
  assert.equal(download.status, 200)
  assert.match(String(download.headers.get('content-type')), /text\/markdown/)
  assert.match(String(download.headers.get('content-disposition')), /attachment; filename="cv-en\.md"/)
  assert.equal(await download.text(), MARKDOWN)
})

test('download route rejects every traversal attempt instead of resolving outside the root', async (t) => {
  const server = await startTestServer()
  t.after(() => server.close())

  await postJson(server.baseUrl, '/api/export', {
    applicationId: APPLICATION_ID,
    format: 'markdown',
    documents: DOCUMENTS,
  })

  const attempts = [
    `/api/export/${APPLICATION_ID}/${encodeURIComponent('../../package.json')}`,
    `/api/export/${APPLICATION_ID}/${encodeURIComponent('..\\..\\package.json')}`,
    `/api/export/${APPLICATION_ID}/%2e%2e%2f%2e%2e%2fpnpm-workspace.yaml`,
    `/api/export/${APPLICATION_ID}/..`,
    `/api/export/${APPLICATION_ID}/.`,
    `/api/export/${APPLICATION_ID}/CV-EN.MD`,
    `/api/export/${APPLICATION_ID}/cv%2F..%2F..%2Fconfig.json`,
    `/api/export/${encodeURIComponent('../..')}/package.json`,
    `/api/export/${APPLICATION_ID}/a/b`,
    `/api/export/${APPLICATION_ID}/${encodeURIComponent('C:\\Windows\\win.ini')}`,
  ]

  for (const path of attempts) {
    const response = await fetch(`${server.baseUrl}${path}`)
    const text = await response.text()
    assert.notEqual(response.status, 200, `${path} must not be served`)
    assert.ok([400, 404].includes(response.status), `${path} -> unexpected ${response.status}`)
    // Only the rejected name may be echoed back; never repository file content.
    assert.equal(/packages:|workspace:\*|\[tool\.pnpm\]/.test(text), false, `${path} leaked repository content`)
    const body = JSON.parse(text)
    assert.ok(['BAD_REQUEST', 'NOT_FOUND'].includes(body.error.code), `${path} -> ${body.error.code}`)
  }

  // A legitimate name that simply does not exist is a NOT_FOUND, never a crash.
  const missing = await fetch(`${server.baseUrl}/api/export/${APPLICATION_ID}/nope.md`)
  assert.equal(missing.status, 404)
  assert.equal((await missing.json()).error.code, 'NOT_FOUND')
})

test('POST /api/export rejects unsafe document names and unknown fields', async (t) => {
  const server = await startTestServer()
  t.after(() => server.close())

  for (const name of ['../evil', '..', 'Cv EN', 'CV-EN']) {
    const bad = await postJson(server.baseUrl, '/api/export', {
      applicationId: APPLICATION_ID,
      documents: [{ name, markdown: MARKDOWN }],
    })
    assert.equal(bad.status, 400, `expected 400 for name "${name}"`)
    assert.equal(bad.json.error.code, 'BAD_REQUEST')
  }

  const duplicate = await postJson(server.baseUrl, '/api/export', {
    applicationId: APPLICATION_ID,
    documents: [{ name: 'cv-en', markdown: MARKDOWN }, { name: 'cv-en', markdown: MARKDOWN }],
  })
  assert.equal(duplicate.status, 400)
  assert.match(duplicate.json.error.message, /duplicated/)

  const unknownField = await postJson(server.baseUrl, '/api/export', {
    applicationId: APPLICATION_ID,
    documents: [{ name: 'cv-en', markdown: MARKDOWN, path: '/tmp/x' }],
  })
  assert.equal(unknownField.status, 400)

  const emptyDocuments = await postJson(server.baseUrl, '/api/export', {
    applicationId: APPLICATION_ID,
    documents: [],
  })
  assert.equal(emptyDocuments.status, 400)
})

test('a requested format that the core cannot produce yields a warning, never a silent skip', async (t) => {
  const coreWithoutExporters = { ...fakeCore, renderDocx: undefined }
  const server = await startTestServer({ core: coreWithoutExporters })
  t.after(() => server.close())

  const { status, json } = await postJson(server.baseUrl, '/api/export', {
    applicationId: 'app-no-exporters',
    format: 'all',
    documents: DOCUMENTS,
  })
  assert.equal(status, 200)
  const names = json.files.map((file) => file.name).sort()
  assert.deepEqual(names, ['cv-en.md', 'letter-vi.md'], 'markdown is always written')

  const warnings = json.warnings.join('\n')
  assert.match(warnings, /DOCX_NOT_PRODUCED/)
  assert.match(warnings, /PDF_NOT_PRODUCED/)
})

test('when the core exposes a DOCX exporter the file is written too', async (t) => {
  const server = await startTestServer()
  t.after(() => server.close())

  const { status, json } = await postJson(server.baseUrl, '/api/export', {
    applicationId: 'app-with-docx',
    format: 'docx',
    documents: [{ name: 'cv-en', markdown: MARKDOWN }],
  })
  assert.equal(status, 200)
  const names = json.files.map((file) => file.name).sort()
  assert.deepEqual(names, ['cv-en.docx', 'cv-en.md'])

  const download = await fetch(`${server.baseUrl}/api/export/app-with-docx/cv-en.docx`)
  assert.equal(download.status, 200)
  assert.match(String(download.headers.get('content-type')), /wordprocessingml/)
  assert.ok((await download.arrayBuffer()).byteLength > 0)
})
