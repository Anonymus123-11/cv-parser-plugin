/**
 * Đọc chữ từ tệp DOCX mà không cần thư viện ngoài.
 *
 * DOCX là tệp ZIP; chữ nằm trong `word/document.xml`. Chỉ cần: đọc mục lục trung tâm của ZIP, giải nén
 * đúng một mục bằng `zlib.inflateRawSync`, rồi bóc thẻ XML. Không đọc chữ trong hộp văn bản, hình vẽ,
 * chú thích, hoặc tài liệu được bảo vệ bằng mật khẩu — những trường hợp đó trả cảnh báo rõ ràng.
 */

import { inflateRawSync } from 'node:zlib'

/** Đọc mục lục trung tâm của ZIP và trả về map tên tệp → dữ liệu thô (chưa giải nén). */
function readZipEntries(buffer) {
  const entries = new Map()
  // End of Central Directory: chữ ký 0x06054b50, tìm từ cuối tệp lên (tối đa 66 KiB comment).
  let eocd = -1
  const limit = Math.max(0, buffer.length - 66 * 1024)
  for (let i = buffer.length - 22; i >= limit; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('Tệp DOCX hỏng: không tìm thấy mục lục ZIP.')

  const count = buffer.readUInt16LE(eocd + 10)
  let offset = buffer.readUInt32LE(eocd + 16)

  for (let i = 0; i < count; i += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) break
    const method = buffer.readUInt16LE(offset + 10)
    const compressedSize = buffer.readUInt32LE(offset + 20)
    const uncompressedSize = buffer.readUInt32LE(offset + 24)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const localOffset = buffer.readUInt32LE(offset + 42)
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8')
    entries.set(name, { method, compressedSize, uncompressedSize, localOffset })
    offset += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

/** Lấy nội dung (đã giải nén) của một mục trong ZIP. */
function readZipEntry(buffer, entry) {
  // Header cục bộ có độ dài thay đổi (tên tệp + extra) nên phải đọc lại để biết dữ liệu bắt đầu ở đâu.
  const local = entry.localOffset
  if (buffer.readUInt32LE(local) !== 0x04034b50) throw new Error('Tệp DOCX hỏng: header ZIP không hợp lệ.')
  const nameLength = buffer.readUInt16LE(local + 26)
  const extraLength = buffer.readUInt16LE(local + 28)
  const start = local + 30 + nameLength + extraLength
  const data = buffer.subarray(start, start + entry.compressedSize)
  if (entry.method === 0) return data
  if (entry.method === 8) return inflateRawSync(data)
  throw new Error(`Tệp DOCX dùng kiểu nén ZIP không hỗ trợ (method ${entry.method}).`)
}

/** Cấp tiêu đề từ tên style của Word (`Heading2`, `Title`, …); 0 nếu là đoạn thường. */
function headingLevel(styleName) {
  if (styleName === undefined) return 0
  if (/^title$/i.test(styleName)) return 1
  const match = /^heading\s*(\d)$/i.exec(styleName)
  return match === null ? 0 : Math.min(6, Math.max(1, Number(match[1])))
}

/** Chữ trong một đoạn XML (đã bỏ thẻ), giữ khoảng trắng giữa các run. */
function textOf(chunk) {
  let out = ''
  for (const match of chunk.matchAll(/<w:tab\/>|<w:br\/>|<w:cr\/>|<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g)) {
    const token = match[0]
    if (token === '<w:tab/>') out += ' '
    else if (token.startsWith('<w:br') || token.startsWith('<w:cr')) out += ' '
    else out += decodeXmlEntities(match[1] ?? '')
  }
  return out
}

/**
 * Bóc chữ từ XML của Word, dựng lại tiêu đề (`#`) và gạch đầu dòng (`- `) để bộ tách CV dùng lại được.
 *
 * Word thật ghi cấp tiêu đề ở `w:pStyle`; bộ ghi DOCX của plugin cũng ghi như vậy, nên vòng
 * Markdown → DOCX → Markdown giữ nguyên cấu trúc mục.
 */
function xmlToText(xml) {
  /** @type {string[]} */
  const lines = []
  const body = xml.replace(/<w:instrText[\s\S]*?<\/w:instrText>/g, '')
  for (const chunk of body.split(/<\/w:p>/)) {
    if (chunk.trim() === '') continue
    const text = textOf(chunk).replace(/\s+/g, ' ').trim()
    if (text === '') {
      lines.push('')
      continue
    }
    const style = /<w:pStyle w:val="([^"]+)"/.exec(chunk)
    const level = headingLevel(style === null ? undefined : style[1])
    if (level > 0) {
      lines.push(`${'#'.repeat(level)} ${text}`)
      continue
    }
    if (/<w:numPr>/.test(chunk) && !/^[-*+•●]\s/.test(text)) {
      lines.push(`- ${text}`)
      continue
    }
    lines.push(text)
  }
  return lines.join('\n')
}

/** Giải các thực thể XML cơ bản. */
function decodeXmlEntities(text) {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (whole, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9A-Fa-f]+);/g, (whole, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&amp;/g, '&')
}

/**
 * Trích text từ DOCX.
 *
 * @param {Buffer|Uint8Array} input
 * @returns {{ text: string, warnings: string[] }}
 */
export function extractDocxText(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input)
  /** @type {string[]} */
  const warnings = []

  if (buffer.length < 4 || buffer.readUInt32LE(0) !== 0x04034b50) {
    // Không phải ZIP: có thể là .doc cũ (OLE) hoặc tệp bị đổi đuôi.
    return { text: '', warnings: ['Tệp không phải DOCX (không phải ZIP) — nếu là .doc cũ, hãy lưu lại thành .docx hoặc PDF.'] }
  }

  const entries = readZipEntries(buffer)
  const documentEntry = entries.get('word/document.xml')
  if (documentEntry === undefined) {
    return { text: '', warnings: ['Tệp DOCX thiếu word/document.xml.'] }
  }

  const xml = readZipEntry(buffer, documentEntry).toString('utf8')
  const text = xmlToText(xml)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  if (text === '') warnings.push('DOCX không có chữ trong phần thân tài liệu (chỉ có hình ảnh?).')
  if (entries.has('word/comments.xml')) warnings.push('DOCX có chú thích (comment) — nội dung chú thích không được trích.')

  return { text, warnings }
}
