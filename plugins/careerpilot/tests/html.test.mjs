/**
 * Kiểm HTML dùng cho PDF: escape, tiêu đề, bullet.
 * Chạy: node tests/html.test.mjs
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import { markdownToHtml, escapeHtml } from '../src/html.js'
import { markdownToDocx } from '../src/docx.js'

const sample = `# Nguyễn Văn An

an@example.com · Hà Nội

## Kinh nghiệm

### Backend Developer — Công ty ABC (2022–2024)

- Xây dựng API bằng **C#** và .NET Core
- Tối ưu truy vấn SQL Server
`

test('escape: không cho thẻ HTML lọt qua', () => {
  assert.equal(escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;')
  const html = markdownToHtml('- <img src=x onerror=alert(1)>')
  assert.ok(!html.includes('<img'), 'thẻ do người dùng nhập không được là HTML thật')
  assert.ok(html.includes('&lt;img'))
})

test('headings: mỗi cấp ra đúng thẻ', () => {
  const html = markdownToHtml(sample, { title: 'CV' })
  assert.ok(html.includes('<h1>Nguyễn Văn An</h1>'))
  assert.ok(html.includes('<h2>Kinh nghiệm</h2>'))
  assert.ok(html.includes('<h3>Backend Developer — Công ty ABC (2022–2024)</h3>'))
})

test('bullet và đậm: thành ul/li/strong, có đóng thẻ', () => {
  const html = markdownToHtml(sample)
  assert.ok(html.includes('<ul>'))
  assert.ok(html.includes('</ul>'))
  assert.equal((html.match(/<li>/g) ?? []).length, 2)
  assert.ok(html.includes('<strong>C#</strong>'))
})

test('trang HTML: có charset, CSS in và tiêu đề', () => {
  const html = markdownToHtml(sample, { title: 'CV .NET' })
  assert.ok(html.startsWith('<!DOCTYPE html>'))
  assert.ok(html.includes('<meta charset="utf-8">'))
  assert.ok(html.includes('@page { size: A4'))
  assert.ok(html.includes('<title>CV .NET</title>'))
})

test('docx và html dùng cùng nội dung: không mất dòng nào', () => {
  const docx = markdownToDocx(sample).toString('utf8')
  const html = markdownToHtml(sample)
  for (const line of ['Nguyễn Văn An', 'Kinh nghiệm', 'Tối ưu truy vấn SQL Server']) {
    assert.ok(docx.includes(line), `DOCX thiếu: ${line}`)
    assert.ok(html.includes(line), `HTML thiếu: ${line}`)
  }
})
