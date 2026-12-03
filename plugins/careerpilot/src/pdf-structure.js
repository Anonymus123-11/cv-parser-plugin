/**
 * Đọc cấu trúc tệp PDF: luồng, vật thể (kể cả vật thể nén trong `/ObjStm`), font và CMap
 * `/ToUnicode` **theo từng font**, cùng bảng `/Resources /Font` để biết `/F6` là font nào.
 *
 * Vì sao cần: một tệp PDF hay có nhiều font subset, mỗi font dùng lại cùng dải mã glyph cho các ký tự
 * khác nhau. Gộp mọi CMap thành một bảng chung sẽ làm chữ bị tráo (đúng lỗi gặp với CV TopCV). Vì vậy
 * mỗi mã glyph phải được giải bằng CMap của chính font đang vẽ nó.
 */

import { inflateSync, inflateRawSync } from 'node:zlib'

/** Thử giải nén; trả `null` nếu không nén. */
export function inflateChunk(chunk) {
  for (const fn of [inflateSync, inflateRawSync]) {
    try {
      return fn(chunk)
    } catch {
      /* thử hàm tiếp theo */
    }
  }
  return null
}

/**
 * Cắt mọi luồng của tệp, kèm số hiệu vật thể gần nhất đứng trước nó.
 *
 * @returns {{ objNum: number|null, data: Buffer, text: string }[]}
 */
export function readStreamsWithOwners(buffer) {
  const latin = buffer.toString('latin1')
  const out = []
  const re = /(?<!end)stream(?:\r\n|\n|\r)/g
  let match
  while ((match = re.exec(latin)) !== null) {
    const start = match.index + match[0].length
    const end = latin.indexOf('endstream', start)
    if (end < 0) break
    const before = latin.slice(Math.max(0, match.index - 800), match.index)
    const owners = [...before.matchAll(/(\d+)\s+\d+\s+obj/g)]
    const objNum = owners.length > 0 ? Number(owners[owners.length - 1][1]) : null
    const data = buffer.subarray(start, end)
    const inflated = inflateChunk(data)
    out.push({ objNum, data, text: (inflated ?? data).toString('latin1') })
    re.lastIndex = end + 9
  }
  return out
}

/**
 * Lập chỉ mục vật thể: vật thể thường (`N 0 obj ... endobj`) và vật thể nén trong `/ObjStm`.
 *
 * @returns {Map<number, string>}
 */
export function indexObjects(buffer, streams) {
  const latin = buffer.toString('latin1')
  const objects = new Map()

  for (const match of latin.matchAll(/(\d+)\s+\d+\s+obj\b/g)) {
    const num = Number(match[1])
    const bodyStart = match.index + match[0].length
    const end = latin.indexOf('endobj', bodyStart)
    if (end < 0) continue
    const head = latin.slice(bodyStart, Math.min(end, bodyStart + 4000))
    const streamAt = head.indexOf('stream')
    objects.set(num, streamAt >= 0 ? head.slice(0, streamAt) : head)
  }

  // Vật thể nén: phần đầu là các cặp "số hiệu  độ lệch", phần sau (từ `/First`) là thân các vật thể.
  const streamByObj = new Map()
  for (const stream of streams) {
    if (stream.objNum !== null && !streamByObj.has(stream.objNum)) streamByObj.set(stream.objNum, stream.text)
  }
  for (const [objNum, body] of objects) {
    if (!/\/Type\s*\/ObjStm/.test(body)) continue
    const text = streamByObj.get(objNum)
    if (text === undefined) continue
    const count = Number(body.match(/\/N\s+(\d+)/)?.[1] ?? 0)
    const first = Number(body.match(/\/First\s+(\d+)/)?.[1] ?? 0)
    const header = text.slice(0, first > 0 ? first : text.indexOf('\n'))
    const numbers = [...header.matchAll(/\d+/g)].map((m) => Number(m[0]))
    const bodyText = text.slice(first > 0 ? first : header.length)
    const entries = []
    for (let i = 0; i + 1 < numbers.length; i += 2) {
      entries.push({ num: numbers[i], offset: numbers[i + 1] })
    }
    if (count > 0 && entries.length > count) entries.length = count
    entries.forEach((entry, index) => {
      const from = entry.offset
      const to = index + 1 < entries.length ? entries[index + 1].offset : bodyText.length
      if (from >= bodyText.length) return
      if (!objects.has(entry.num)) objects.set(entry.num, bodyText.slice(from, to))
    })
  }

  return objects
}

/** Trung vị của một dãy số. */
function median(values) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((left, right) => left - right)
  return sorted[Math.floor(sorted.length / 2)]
}

/** UTF-16BE hex → chuỗi. */
function hexToUnicode(hex) {
  const clean = hex.replace(/[^0-9A-Fa-f]/g, '')
  let out = ''
  for (let i = 0; i + 4 <= clean.length; i += 4) {
    out += String.fromCharCode(Number.parseInt(clean.slice(i, i + 4), 16))
  }
  if (out === '' && clean.length >= 2) {
    for (let i = 0; i + 2 <= clean.length; i += 2) {
      out += String.fromCharCode(Number.parseInt(clean.slice(i, i + 2), 16))
    }
  }
  return out
}

/**
 * Phân tích một CMap `/ToUnicode` thành `{ map, sizes }`.
 *
 * @param {string} text
 */
export function parseCMap(text) {
  const map = new Map()
  const sizes = new Set()

  for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      const key = pair[1].toUpperCase()
      sizes.add(key.length)
      map.set(key, hexToUnicode(pair[2]))
    }
  }

  for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const body = block[1]
    for (const arr of body.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([\s\S]*?)\]/g)) {
      const width = arr[1].length
      sizes.add(width)
      const from = Number.parseInt(arr[1], 16)
      const targets = [...arr[3].matchAll(/<([0-9A-Fa-f]+)>/g)].map((m) => hexToUnicode(m[1]))
      targets.forEach((target, offset) => {
        map.set((from + offset).toString(16).toUpperCase().padStart(width, '0'), target)
      })
    }
    for (const range of body.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      const width = range[1].length
      sizes.add(width)
      const from = Number.parseInt(range[1], 16)
      const to = Number.parseInt(range[2], 16)
      const base = hexToUnicode(range[3])
      const startCode = base.length === 1 ? base.charCodeAt(0) : null
      for (let code = from; code <= to && code - from < 4096; code += 1) {
        const key = code.toString(16).toUpperCase().padStart(width, '0')
        if (map.has(key)) continue
        map.set(key, startCode === null ? base : String.fromCharCode(startCode + (code - from)))
      }
    }
  }

  return { map, sizes }
}

/**
 * Đọc bảng bề rộng glyph (`/W`) của font CID.
 *
 * Dạng 1: `<mã đầu> [w1 w2 ...]`  Dạng 2: `<mã đầu> <mã cuối> w`
 * Bề rộng tính theo 1/1000 em, đúng như PDF quy định.
 *
 * @param {string} body thân vật thể font con (/CIDFontType2 …)
 * @returns {{ widths: Map<number, number>, default: number }}
 */
export function parseWidths(body) {
  const widths = new Map()
  const defaultWidth = Number(body.match(/\/DW\s+([\d.]+)/)?.[1] ?? 1000)
  const start = body.indexOf('/W')
  if (start < 0) return { widths, default: defaultWidth }
  const arrayStart = body.indexOf('[', start)
  if (arrayStart < 0) return { widths, default: defaultWidth }

  // Quét cân bằng ngoặc: `/W [ ... ]` có thể chứa nhiều mảng con, không thể cắt bằng `]` đầu tiên.
  let depth = 0
  let end = arrayStart
  for (let i = arrayStart; i < body.length; i += 1) {
    if (body[i] === '[') depth += 1
    else if (body[i] === ']') {
      depth -= 1
      if (depth === 0) {
        end = i
        break
      }
    }
  }
  const outer = body.slice(arrayStart + 1, end)

  /** @type {{ kind: 'num'|'array', value: number|number[] }[]} */
  const tokens = []
  for (let i = 0; i < outer.length; i += 1) {
    const char = outer[i]
    if (char === '[') {
      const close = outer.indexOf(']', i)
      const inner = outer.slice(i + 1, close < 0 ? outer.length : close)
      tokens.push({ kind: 'array', value: [...inner.matchAll(/-?[\d.]+/g)].map((m) => Number(m[0])) })
      i = close < 0 ? outer.length : close
      continue
    }
    const num = outer.slice(i).match(/^-?[\d.]+/)
    if (num !== null) {
      tokens.push({ kind: 'num', value: Number(num[0]) })
      i += num[0].length - 1
    }
  }

  let index = 0
  while (index < tokens.length) {
    const head = tokens[index]
    if (head.kind !== 'num') {
      index += 1
      continue
    }
    const code = Number(head.value)
    const next = tokens[index + 1]
    if (next === undefined) break
    if (next.kind === 'array') {
      const values = next.value
      values.forEach((value, offset) => widths.set(code + offset, value))
      index += 2
      continue
    }
    const last = Number(next.value)
    const value = tokens[index + 2]?.kind === 'num' ? Number(tokens[index + 2].value) : defaultWidth
    for (let target = code; target <= last && target - code < 65536; target += 1) widths.set(target, value)
    index += 3
  }

  return { widths, default: defaultWidth }
}

/**
 * Ghép tên tài nguyên font (`/F6`) với CMap **và bảng bề rộng** của chính font đó.
 *
 * Đường đi: `/Resources /Font << /F6 12 0 R >>` → vật thể 12 là font → `/ToUnicode 34 0 R` (CMap) và
 * `/DescendantFonts [ ... ]` → `/W` (bề rộng). Bề rộng là thứ duy nhất cho biết khoảng nhảy `Td` nào
 * là khoảng trắng thật của từ, thay vì đoán theo trung vị.
 *
 * @returns {{ byName: Map<string, { cmap: { map: Map<string, string>, sizes: Set<number> }, widths: Map<number, number>, defaultWidth: number, medianWidth: number }>, fallback: { map: Map<string, string>, sizes: Set<number> } }}
 */
export function buildFontCMaps(buffer, streams) {
  const objects = indexObjects(buffer, streams)
  const streamByObj = new Map()
  for (const stream of streams) {
    if (stream.objNum !== null && !streamByObj.has(stream.objNum)) streamByObj.set(stream.objNum, stream.text)
  }

  const cmapByObj = new Map()
  for (const [objNum, body] of objects) {
    const text = streamByObj.get(objNum)
    if (text === undefined) continue
    if (!text.includes('beginbfchar') && !text.includes('beginbfrange')) continue
    cmapByObj.set(objNum, parseCMap(text))
  }

  /** số hiệu vật thể font → { cmap, widths, defaultWidth } */
  const fontByObj = new Map()
  for (const [objNum, body] of objects) {
    if (!/\/Type\s*\/Font/.test(body)) continue
    const toUnicode = body.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/)
    const cmap = toUnicode === null ? undefined : cmapByObj.get(Number(toUnicode[1]))
    if (cmap === undefined) continue

    let widths = { widths: new Map(), default: 1000 }
    const descendant = body.match(/\/DescendantFonts\s*\[\s*(\d+)\s+\d+\s+R/)
    if (descendant !== null) {
      const child = objects.get(Number(descendant[1]))
      if (child !== undefined) widths = parseWidths(child)
    }
    // Glyph không khai báo trong `/W` (rất hay gặp với chữ Việt có dấu) thì ước lượng bằng bề rộng
    // trung vị của chính font đó — sát thực tế hơn nhiều so với một hằng số.
    const declared = [...widths.widths.values()].filter((value) => value > 0)
    const medianWidth = declared.length === 0 ? 600 : median(declared)
    fontByObj.set(objNum, { cmap, widths: widths.widths, defaultWidth: widths.default, medianWidth })
  }

  /** tên tài nguyên → font (CMap + bề rộng) */
  const byName = new Map()
  const scan = (text) => {
    for (const block of text.matchAll(/\/Font\s*<<([\s\S]{0,4000}?)>>/g)) {
      for (const ref of block[1].matchAll(/\/([A-Za-z0-9#+._-]+)\s+(\d+)\s+\d+\s+R/g)) {
        const font = fontByObj.get(Number(ref[2]))
        if (font !== undefined && !byName.has(ref[1])) byName.set(ref[1], font)
      }
    }
  }
  scan(buffer.toString('latin1'))
  for (const [, body] of objects) scan(body)

  // Phương án dự phòng: gộp mọi CMap (chỉ dùng khi không xác định được font đang vẽ).
  const fallback = { map: new Map(), sizes: new Set() }
  for (const [, cmap] of cmapByObj) {
    for (const [key, value] of cmap.map) if (!fallback.map.has(key)) fallback.map.set(key, value)
    for (const size of cmap.sizes) fallback.sizes.add(size)
  }

  return { byName, fallback }
}
