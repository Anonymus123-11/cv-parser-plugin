/**
 * Markdown → HTML để in PDF bằng Chromium headless.
 *
 * Cố tình nhỏ: chỉ dịch đúng những cú pháp mà plugin tự sinh ra (`#`, `##`, `###`, bullet,
 * `**đậm**`, dòng trống). Mọi ký tự HTML trong nội dung đều được escape.
 */

/** Escape ký tự HTML. */
export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** In đậm trong dòng: `**chữ**`. */
function inline(text) {
  return escapeHtml(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
}

/** CSS in A4, font hệ thống đọc tốt cho CV. */
const PRINT_CSS = `
  @page { size: A4; margin: 18mm 16mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "Segoe UI", "Helvetica Neue", Arial, "Noto Sans", sans-serif;
    font-size: 10.5pt;
    line-height: 1.45;
    color: #1d2129;
    margin: 0;
  }
  h1 { font-size: 18pt; margin: 0 0 4pt; letter-spacing: -0.01em; }
  h2 {
    font-size: 12pt;
    margin: 14pt 0 5pt;
    padding-bottom: 2pt;
    border-bottom: 1px solid #d5d9e0;
    text-transform: none;
  }
  h3 { font-size: 11pt; margin: 9pt 0 3pt; }
  p { margin: 0 0 5pt; }
  ul { margin: 0 0 6pt; padding-left: 15pt; }
  li { margin: 0 0 2.5pt; }
  strong { font-weight: 600; }
  hr { border: 0; border-top: 1px solid #d5d9e0; margin: 10pt 0; }
  a { color: #1a4f9c; text-decoration: none; }
`

/**
 * Dịch Markdown sang một trang HTML hoàn chỉnh.
 * @param {string} markdown
 * @param {{ title?: string }} [options]
 */
export function markdownToHtml(markdown, options = {}) {
  const lines = String(markdown ?? '').split(/\r?\n/)
  const body = []
  let inList = false

  const closeList = () => {
    if (inList) {
      body.push('</ul>')
      inList = false
    }
  }

  for (const raw of lines) {
    const line = raw.trimEnd()
    if (line.trim() === '') {
      closeList()
      continue
    }

    const bullet = /^[-*+]\s+(.*)$/.exec(line)
    if (bullet !== null) {
      if (!inList) {
        body.push('<ul>')
        inList = true
      }
      body.push(`<li>${inline(bullet[1])}</li>`)
      continue
    }

    closeList()

    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading !== null) {
      const level = heading[1].length
      body.push(`<h${level}>${inline(heading[2])}</h${level}>`)
      continue
    }

    if (/^[-*_]{3,}$/.test(line.trim())) {
      body.push('<hr>')
      continue
    }

    body.push(`<p>${inline(line)}</p>`)
  }
  closeList()

  const title = escapeHtml(options.title ?? 'CV')
  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>${title}</title>
<style>${PRINT_CSS}</style>
</head>
<body>
${body.join('\n')}
</body>
</html>
`
}
