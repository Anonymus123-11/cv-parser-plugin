/**
 * Xuất DOCX không cần thư viện ngoài.
 *
 * Một tệp .docx chỉ là một ZIP chứa vài tệp XML. Ở đây ZIP được ghi ở chế độ **stored**
 * (không nén) và DOCX dùng định dạng trực tiếp trên run thay vì styles.xml, nên không có
 * phụ thuộc nào và Word/Microsoft 365 mở được ngay.
 *
 * Giới hạn có chủ ý: chỉ hỗ trợ tập con Markdown mà plugin tự sinh ra
 * (`#`, `##`, `###`, bullet `- `, đậm `**...**`, dòng trống). Đây không phải bộ chuyển
 * Markdown tổng quát.
 */

/** Bảng CRC32 dựng một lần. */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let value = i
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) !== 0 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[i] = value >>> 0
  }
  return table
})()

/** CRC32 của một Buffer. */
function crc32(buffer) {
  let crc = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buffer[i]) & 0xff]
  }
  return (crc ^ 0xffffffff) >>> 0
}

/**
 * Ghi một ZIP không nén từ danh sách tệp.
 * @param {{ name: string, data: Buffer }[]} entries
 * @returns {Buffer}
 */
export function buildStoredZip(entries) {
  const chunks = []
  const central = []
  let offset = 0

  // Thời gian cố định (1980-01-01) để đầu ra tất định, dễ so sánh trong test.
  const dosTime = 0
  const dosDate = 33

  for (const entry of entries) {
    const nameBuffer = Buffer.from(entry.name, 'utf8')
    const data = entry.data
    const crc = crc32(data)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4) // version needed
    local.writeUInt16LE(0x0800, 6) // UTF-8 flag
    local.writeUInt16LE(0, 8) // stored
    local.writeUInt16LE(dosTime, 10)
    local.writeUInt16LE(dosDate, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuffer.length, 26)
    local.writeUInt16LE(0, 28)

    chunks.push(local, nameBuffer, data)

    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0)
    centralHeader.writeUInt16LE(20, 4) // version made by
    centralHeader.writeUInt16LE(20, 6) // version needed
    centralHeader.writeUInt16LE(0x0800, 8)
    centralHeader.writeUInt16LE(0, 10)
    centralHeader.writeUInt16LE(dosTime, 12)
    centralHeader.writeUInt16LE(dosDate, 14)
    centralHeader.writeUInt32LE(crc, 16)
    centralHeader.writeUInt32LE(data.length, 20)
    centralHeader.writeUInt32LE(data.length, 24)
    centralHeader.writeUInt16LE(nameBuffer.length, 28)
    centralHeader.writeUInt16LE(0, 30)
    centralHeader.writeUInt16LE(0, 32)
    centralHeader.writeUInt16LE(0, 34)
    centralHeader.writeUInt16LE(0, 36)
    centralHeader.writeUInt32LE(0, 38)
    centralHeader.writeUInt32LE(offset, 42)

    central.push(centralHeader, nameBuffer)
    offset += local.length + nameBuffer.length + data.length
  }

  const centralBuffer = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(0, 4)
  end.writeUInt16LE(0, 6)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralBuffer.length, 12)
  end.writeUInt32LE(offset, 16)
  end.writeUInt16LE(0, 20)

  return Buffer.concat([...chunks, centralBuffer, end])
}

/** Escape XML. */
function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Tách một dòng có đậm `**...**` thành các run.
 * @param {string} text
 * @param {{ bold?: boolean, size?: number }} base
 */
function runsFor(text, base = {}) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter((part) => part !== '')
  const runs = []
  for (const part of parts) {
    const isBold = /^\*\*[^*]+\*\*$/.test(part)
    const value = isBold ? part.slice(2, -2) : part
    if (value === '') continue
    const props = []
    if (base.bold === true || isBold) props.push('<w:b/>')
    if (base.size !== undefined) props.push(`<w:sz w:val="${base.size}"/>`)
    const rPr = props.length > 0 ? `<w:rPr>${props.join('')}</w:rPr>` : ''
    runs.push(`<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(value)}</w:t></w:r>`)
  }
  return runs.join('')
}

/** Một đoạn văn. */
function paragraph(text, options = {}) {
  const { heading = 0, bullet = false, spaceAfter = 120 } = options
  const pPr = []
  // Ghi cả `w:pStyle` như Word thật, để bộ đọc DOCX nhận lại đúng cấp tiêu đề.
  if (heading > 0) pPr.push(`<w:pStyle w:val="Heading${heading}"/>`)
  if (heading === 1) pPr.push('<w:spacing w:after="240"/>')
  else pPr.push(`<w:spacing w:after="${spaceAfter}"/>`)
  if (bullet) pPr.push('<w:ind w:left="360" w:hanging="200"/>')
  const size = heading === 1 ? 32 : heading === 2 ? 27 : heading === 3 ? 24 : 22
  const bold = heading > 0
  const body = runsFor(bullet ? `• ${text}` : text, { bold, size })
  return `<w:p><w:pPr>${pPr.join('')}</w:pPr>${body}</w:p>`
}

/** Nội dung `word/document.xml` từ Markdown tối giản. */
export function markdownToDocumentXml(markdown) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n')
  const paragraphs = []
  for (const raw of lines) {
    const line = raw.trim()
    if (line === '') {
      paragraphs.push('<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>')
      continue
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading !== null) {
      const level = Math.min(3, heading[1].length)
      paragraphs.push(paragraph(heading[2].trim(), { heading: level }))
      continue
    }
    if (/^[-*+•]\s+/.test(line)) {
      paragraphs.push(paragraph(line.replace(/^[-*+•]\s+/, ''), { bullet: true }))
      continue
    }
    if (/^\d+[.)]\s+/.test(line)) {
      paragraphs.push(paragraph(line, { bullet: true }))
      continue
    }
    paragraphs.push(paragraph(line))
  }

  const sectPr = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
    + '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>'
    + '</w:sectPr>'

  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    + `<w:body>${paragraphs.join('')}${sectPr}</w:body></w:document>`
}

const CONTENT_TYPES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
  + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
  + '<Default Extension="xml" ContentType="application/xml"/>'
  + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
  + '</Types>'

const ROOT_RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
  + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
  + '</Relationships>'

/**
 * Markdown → Buffer của tệp .docx.
 * @param {string} markdown
 * @returns {Buffer}
 */
export function markdownToDocx(markdown) {
  return buildStoredZip([
    { name: '[Content_Types].xml', data: Buffer.from(CONTENT_TYPES, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(ROOT_RELS, 'utf8') },
    { name: 'word/document.xml', data: Buffer.from(markdownToDocumentXml(markdown), 'utf8') },
  ])
}
