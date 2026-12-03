/**
 * Trích chữ từ PDF, không dùng thư viện ngoài (chỉ `node:zlib`).
 *
 * Vì sao phải tự viết: CV người dùng gửi cho agent thường là PDF do Word/Chrome/TopCV xuất, còn bộ
 * tách CV chỉ hiểu text. Đây là bộ trích **best-effort**:
 *
 * 1. đọc mọi luồng nội dung (`/FlateDecode` hoặc luồng thô);
 * 2. giải mã chuỗi glyph (`Tj`, `TJ`) bằng CMap `/ToUnicode` **của đúng font đang vẽ** — gộp chung
 *    mọi CMap sẽ làm chữ bị tráo, vì các font subset dùng lại cùng dải mã cho ký tự khác nhau;
 * 3. dùng vị trí (`Tm`, `Td`) và bề rộng glyph để biết đâu là xuống dòng, đâu là khoảng trắng của từ.
 *
 * Nếu PDF không kèm `/ToUnicode` hoặc là ảnh scan, hàm **nói thẳng là không trích được** thay vì trả
 * về chuỗi rác. Không xử lý PDF mã hoá (`/Encrypt`), không OCR.
 */

import { readStreamsWithOwners, buildFontCMaps, indexObjects } from './pdf-structure.js'

/** @typedef {{ text: string, pages: number, glyphStrings: number, unmapped: number, warnings: string[] }} PdfText */

/** Một toán tử trong luồng nội dung, theo thứ tự xuất hiện. */
const OP_RE = new RegExp(
  [
    String.raw`(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+Tm`,
    String.raw`(-?[\d.]+)\s+(-?[\d.]+)\s+(TD|Td)`,
    String.raw`\/([A-Za-z0-9#+._-]+)\s+([\d.]+)\s+Tf`,
    String.raw`(<[0-9A-Fa-f\s]*>)\s*Tj`,
    String.raw`(\((?:[^()\\]|\\.)*\))\s*Tj`,
    String.raw`\[((?:[^\][\\]|\\.)*)\]\s*TJ`,
    String.raw`(T\*)`,
  ].join('|'),
  'g',
)

/** Giải escape của chuỗi PDF `(...)`. */
function decodeLiteral(raw) {
  let out = ''
  for (let i = 0; i < raw.length; i += 1) {
    const char = raw[i]
    if (char !== '\\') {
      out += char
      continue
    }
    const next = raw[i + 1]
    if (next === undefined) break
    if (next === 'n') out += '\n'
    else if (next === 'r') out += '\r'
    else if (next === 't') out += '\t'
    else if (next === 'b') out += '\b'
    else if (next === 'f') out += '\f'
    else if (next === '(' || next === ')' || next === '\\') {
      out += next
      i += 1
    } else if (/[0-7]/.test(next)) {
      const octal = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] ?? ''
      out += String.fromCharCode(Number.parseInt(octal, 8))
      i += octal.length
    } else {
      out += next
      i += 1
    }
  }
  return out
}

/**
 * Ánh xạ chuỗi hex glyph qua CMap của font đang vẽ.
 *
 * @returns {{ text: string, unmapped: number, advance: number, lastCode: number|null }}
 */
function decodeHexString(hex, font, twoByte, size) {
  const clean = hex.replace(/[^0-9A-Fa-f]/g, '').toUpperCase()
  const step = twoByte ? 4 : 2
  let out = ''
  let unmapped = 0
  let advance = 0
  let lastCode = null
  for (let i = 0; i + step <= clean.length; i += step) {
    const key = clean.slice(i, i + step)
    const mapped = font.cmap.map.get(key)
    if (mapped !== undefined) out += mapped
    else unmapped += 1
    const code = Number.parseInt(key, 16)
    lastCode = code
    const declared = font.widths?.get(code)
    // Glyph thiếu bề rộng (hay gặp với chữ Việt có dấu) → dùng bề rộng trung vị của font, không đoán
    // một hằng số, để không sinh khoảng trắng giả giữa chữ.
    const width = declared !== undefined && declared > 0 ? declared : (font.medianWidth ?? 600)
    advance += (width / 1000) * size
  }
  return { text: out, unmapped, advance, lastCode }
}

/** CMap dùng 2 byte cho mỗi mã? (font Type0 / Identity-H) */
function isTwoByte(cmap) {
  if (cmap === null || cmap === undefined || cmap.sizes.size === 0) return true
  return [...cmap.sizes].some((size) => size >= 4)
}

/** Font dự phòng khi PDF không khai báo `/Resources /Font`. */
function fallbackFont(byName, fallback) {
  const first = byName.values().next()
  if (!first.done) return first.value
  return { cmap: fallback, widths: new Map(), defaultWidth: 500 }
}

/**
 * Đọc một luồng nội dung thành dãy "mẩu chữ kèm vị trí", giải mã bằng CMap của font hiện hành.
 *
 * @returns {{ fragments: { text: string, x: number, y: number, size: number, gap: number, advance: number, lastCode: number|null, fontKey: string }[], unmapped: number, glyphStrings: number }}
 */
export function readFragments(content, fontCMaps) {
  const fragments = []
  let unmapped = 0
  let glyphStrings = 0

  let size = 12
  let x = 0
  let y = 0
  let gapX = 0
  let font = fallbackFont(fontCMaps.byName, fontCMaps.fallback)
  let fontKey = '?'
  let twoByte = isTwoByte(font.cmap)

  const push = (text, advance, lastCode = null) => {
    if (text === '') return
    fragments.push({ text, x, y, size, gap: gapX, advance, lastCode, fontKey })
    glyphStrings += 1
    gapX = 0
  }

  OP_RE.lastIndex = 0
  let match
  while ((match = OP_RE.exec(content)) !== null) {
    const [, a, b, c, d, e, f, tx, ty, tdOp, fontName, fontArg, hexTj, litTj, arrayTj, star] = match
    if (a !== undefined) {
      // Tm: đặt vị trí tuyệt đối
      x = Number(e)
      y = Number(f)
      gapX = 0
      continue
    }
    if (tx !== undefined) {
      // Td/TD: dịch tương đối trong không gian text
      const nx = Number(tx)
      const ny = Number(ty)
      if (Math.abs(ny) > 0.5) {
        x = 0
        y += ny
      } else {
        x += nx
        gapX += nx
      }
      continue
    }
    if (fontName !== undefined) {
      size = Number(fontArg) || size
      fontKey = fontName
      const resolved = fontCMaps.byName.get(fontName)
      if (resolved !== undefined) {
        font = resolved
        twoByte = isTwoByte(font.cmap)
      }
      continue
    }
    if (hexTj !== undefined) {
      const decoded = decodeHexString(hexTj.slice(1, -1), font, twoByte, size)
      if (decoded.text === '' && decoded.unmapped > 0) {
        const backup = { cmap: fontCMaps.fallback, widths: font.widths, defaultWidth: font.defaultWidth }
        const retry = decodeHexString(hexTj.slice(1, -1), backup, twoByte, size)
        unmapped += retry.unmapped
        push(retry.text, retry.advance, retry.lastCode)
      } else {
        unmapped += decoded.unmapped
        push(decoded.text, decoded.advance, decoded.lastCode)
      }
      continue
    }
    if (litTj !== undefined) {
      push(decodeLiteral(litTj.slice(1, -1)), 0)
      continue
    }
    if (arrayTj !== undefined) {
      const parts = [...arrayTj.matchAll(/<([0-9A-Fa-f\s]+)>|\(((?:[^()\\]|\\.)*)\)|(-?[\d.]+)/g)]
      for (const part of parts) {
        if (part[3] !== undefined) {
          // Số trong TJ là điều chỉnh kerning (1/1000 em); số âm lớn thường là khoảng trắng của từ.
          gapX += (Math.abs(Number(part[3])) / 1000) * size
          continue
        }
        if (part[1] !== undefined) {
          const decoded = decodeHexString(part[1], font, twoByte, size)
          unmapped += decoded.unmapped
          push(decoded.text, decoded.advance, decoded.lastCode)
        } else {
          push(decodeLiteral(part[2] ?? ''), 0)
        }
      }
      continue
    }
    if (star !== undefined) {
      y += size
      x = 0
      gapX = 0
    }
  }

  return { fragments, unmapped, glyphStrings }
}

/** Trung vị (dùng khi không có thông tin bề rộng nào). */
function median(values) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((left, right) => left - right)
  return sorted[Math.floor(sorted.length / 2)]
}

/**
 * Ghép các mẩu chữ thành text có xuống dòng và khoảng trắng.
 *
 * Dùng **toạ độ x tuyệt đối** chứ không dùng khoảng nhảy `Td`: giữa hai glyph của cùng một từ, luồng
 * nội dung vẫn có thể chèn `Tm` sang chỗ khác rồi quay lại, khiến tổng `Td` phình lên vô nghĩa (đo
 * được tới 144 đơn vị cho một bước nhảy thật chỉ 14). Còn `x` thì luôn đúng.
 *
 * Khoảng trắng của từ = phần dư so với `x + bề rộng glyph` trước đó, lớn hơn ~0,18 em.
 */
export function assemble(fragments) {
  if (fragments.length === 0) return ''
  const advances = fragments.filter((f) => f.advance > 0).map((f) => f.advance)
  const advance = median(advances) || 0

  let out = ''
  let lastY = null
  let previous = null
  for (const fragment of fragments) {
    if (lastY !== null && Math.abs(fragment.y - lastY) > 1.2) {
      out += '\n'
    } else if (previous !== null && out !== '' && !out.endsWith(' ') && !out.endsWith('\n')) {
      const width = previous.advance > 0 ? previous.advance : advance
      const extra = fragment.x - (previous.x + width)
      if (extra > Math.max(fragment.size * 0.18, 1)) out += ' '
    }
    out += fragment.text
    lastY = fragment.y
    previous = fragment
  }
  return out
}

/** Dọn text: bỏ dòng trắng, gộp khoảng trắng thừa, giữ xuống dòng. */
export function tidyPdfText(text) {
  const rawLines = text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())

  /** @type {string[]} */
  const out = []
  let pendingBullet = false
  for (const line of rawLines) {
    if (line === '') continue
    // Ký hiệu đầu dòng đứng một mình ("●") là do PDF vẽ dấu bullet ở ô riêng: chuyển nó thành
    // dấu bullet của dòng kế tiếp, thay vì để lại một dòng rác.
    if (/^[•●▪◦‣·⁃]+$/.test(line)) {
      pendingBullet = true
      continue
    }
    // Dòng không có chữ/số nào (icon liên hệ, đường kẻ) không mang nội dung.
    if (!/[\p{L}\p{N}]/u.test(line)) continue
    // Chân trang do công cụ tạo CV chèn vào.
    if (/^©/.test(line)) continue
    if (pendingBullet && !/^[•●▪◦‣·\-*+]/.test(line)) {
      out.push(`• ${line}`)
      pendingBullet = false
      continue
    }
    pendingBullet = false
    out.push(line)
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * Trích text từ một tệp PDF.
 *
 * @param {Buffer|Uint8Array} input
 * @returns {PdfText}
 */
export function extractPdfText(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input)
  const warnings = []

  if (buffer.subarray(0, 1024).toString('latin1').indexOf('%PDF-') < 0) {
    return { text: '', pages: 0, glyphStrings: 0, unmapped: 0, warnings: ['Tệp không phải PDF (thiếu header %PDF-).'] }
  }

  const latin = buffer.toString('latin1')
  if (latin.includes('/Encrypt')) warnings.push('PDF có mật khẩu/mã hoá (/Encrypt): không trích được chữ.')

  const streams = readStreamsWithOwners(buffer)
  const fontCMaps = buildFontCMaps(buffer, streams)
  // Không có `/ToUnicode` chưa chắc là lỗi: PDF dùng bảng mã chuẩn (WinAnsi) vẫn đọc được. Chỉ cảnh
  // báo nếu chữ trích ra thật sự không đọc được — nói ở dưới, sau khi đã có text.
  const hasCMap = fontCMaps.byName.size > 0 || fontCMaps.fallback.map.size > 0

  let all = ''
  let glyphStrings = 0
  let unmapped = 0
  for (const stream of streams) {
    if (!/\bTj\b|\bTJ\b/.test(stream.text)) continue
    const part = readFragments(stream.text, fontCMaps)
    glyphStrings += part.glyphStrings
    unmapped += part.unmapped
    if (part.fragments.length > 0) all += `${assemble(part.fragments)}\n`
  }

  // Số trang: đếm `/Type /Page` trong **mọi** vật thể, kể cả vật thể nằm trong luồng `/ObjStm`
  // (`indexObjects` đã gộp sẵn), vì phần lớn PDF hiện đại nén cả trang.
  const objects = indexObjects(buffer, streams)
  let pages = 0
  for (const [, body] of objects) {
    if (/\/Type\s*\/Page(?![s\w])/.test(body)) pages += 1
  }
  if (pages === 0) pages = (latin.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length
  const text = tidyPdfText(all)

  if (text === '' && glyphStrings === 0) {
    warnings.push('Không tìm thấy luồng chữ nào — nhiều khả năng PDF là ảnh scan (cần OCR) hoặc mã hoá.')
  } else if (!hasCMap && !looksLikeReadableText(text)) {
    warnings.push('PDF không kèm bảng mã /ToUnicode và chữ trích ra không đọc được.')
  } else if (unmapped > Math.max(glyphStrings * 0.5, 5)) {
    warnings.push(`Phần lớn glyph không ánh xạ được (${unmapped}/${glyphStrings}): chữ trích ra không đáng tin.`)
  }

  return { text, pages, glyphStrings, unmapped, warnings }
}

/** Text trích ra có "đọc được" không: đủ chữ, đủ dòng, tỷ lệ chữ/số hợp lý. */
export function looksLikeReadableText(text) {
  const visible = text.replace(/\s/g, '')
  if (visible.length < 60) return false
  const letters = (text.match(/[\p{L}\p{N}]/gu) ?? []).length
  const ratio = letters / Math.max(visible.length, 1)
  const lines = text.split('\n').filter((line) => line.trim().length > 0).length
  return ratio > 0.55 && lines >= 3
}
