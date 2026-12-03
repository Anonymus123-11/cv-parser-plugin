/**
 * Xuáº¥t PDF báº±ng bá»™ chuyá»ƒn Ä‘á»•i cÃ³ sáºµn trÃªn mÃ¡y â€” khÃ´ng nhÃºng cÃ´ng cá»¥ nÃ o vÃ o plugin.
 *
 * Thá»© tá»± thá»­: Chromium headless (Edge/Chrome, in tá»« HTML) â†’ LibreOffice/soffice.
 * Microsoft Word **bá»‹ táº¯t máº·c Ä‘á»‹nh** vÃ¬ Word má»Ÿ há»™p thoáº¡i lá»—i trÃªn mÃ n hÃ¬nh ngÆ°á»i dÃ¹ng khi
 * thÆ° má»¥c temp bá»‹ cháº·n ("Word could not create the work fileâ€¦"). Muá»‘n dÃ¹ng thÃ¬ Ä‘áº·t
 * `CAREERPILOT_WORD=1`.
 *
 * KhÃ´ng cÃ³ bá»™ chuyá»ƒn Ä‘á»•i nÃ o thÃ¬ **khÃ´ng** xuáº¥t PDF; tráº£ cáº£nh bÃ¡o rÃµ rÃ ng thay vÃ¬ tá»‡p há»ng.
 */

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, basename, extname } from 'node:path'
import { pathToFileURL } from 'node:url'

import { markdownToHtml } from './html.js'

const SOFFICE_CANDIDATES = [
  'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
  'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
  '/usr/bin/soffice',
  '/usr/bin/libreoffice',
  '/Applications/LibreOffice.app/Contents/MacOS/soffice',
]

const WORD_CANDIDATES = [
  'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE',
  'C:\\Program Files (x86)\\Microsoft Office\\root\\Office16\\WINWORD.EXE',
  'C:\\Program Files\\Microsoft Office\\Office16\\WINWORD.EXE',
  'C:\\Program Files (x86)\\Microsoft Office\\Office16\\WINWORD.EXE',
  'C:\\Program Files\\Microsoft Office\\Office15\\WINWORD.EXE',
]

/**
 * TrÃ¬nh duyá»‡t Chromium in Ä‘Æ°á»£c PDF tá»« HTML: nhanh, khÃ´ng cáº§n app GUI, vÃ  cÃ³ sáºµn trÃªn
 * háº§u háº¿t mÃ¡y Windows (Edge). ÄÃ¢y lÃ  lá»±a chá»n Ä‘áº§u tiÃªn.
 */
const CHROMIUM_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
]

/**
 * CÃ´ng cá»¥ chuyá»ƒn Ä‘á»•i tÃ¬m Ä‘Æ°á»£c trÃªn mÃ¡y nÃ y.
 * Thá»© tá»±: Chromium (nhanh, á»•n Ä‘á»‹nh) â†’ LibreOffice â†’ Microsoft Word.
 * @returns {{ kind: 'chromium'|'soffice'|'word'|null, path: string }}
 */
export function detectConverter() {
  // CÃ´ng táº¯c rÃµ rÃ ng cho mÃ´i trÆ°á»ng khÃ´ng muá»‘n gá»i tiáº¿n trÃ¬nh ngoÃ i (test, CI, mÃ¡y khoÃ¡).
  if (process.env.CAREERPILOT_NO_PDF === '1') return { kind: null, path: '' }
  const chromiumFromEnv = process.env.CAREERPILOT_CHROMIUM
  if (typeof chromiumFromEnv === 'string' && chromiumFromEnv !== '' && existsSync(chromiumFromEnv)) {
    return { kind: 'chromium', path: chromiumFromEnv }
  }
  const fromEnv = process.env.CAREERPILOT_SOFFICE;
  if (typeof fromEnv === 'string' && fromEnv !== '' && existsSync(fromEnv)) {
    return { kind: 'soffice', path: fromEnv }
  }
  for (const candidate of CHROMIUM_CANDIDATES) {
    if (existsSync(candidate)) return { kind: 'chromium', path: candidate }
  }
  for (const candidate of SOFFICE_CANDIDATES) {
    if (existsSync(candidate)) return { kind: 'soffice', path: candidate }
  }
  // Word chá»‰ dÃ¹ng khi Ä‘Æ°á»£c báº­t rÃµ rÃ ng: nÃ³ báº­t GUI, má»Ÿ há»™p thoáº¡i lá»—i vÃ  treo tiáº¿n trÃ¬nh ná»n.
  if (process.env.CAREERPILOT_WORD === '1') {
    for (const candidate of WORD_CANDIDATES) {
      if (existsSync(candidate)) return { kind: 'word', path: candidate }
    }
  }
  return { kind: null, path: '' }
}

/**
 * NgÃ¢n sÃ¡ch thá»i gian cho má»™t láº§n chuyá»ƒn PDF: tham sá»‘ â†’ `CAREERPILOT_PDF_TIMEOUT_MS` â†’ 60 s.
 * CÃ³ tráº§n Ä‘á»ƒ má»™t converter treo khÃ´ng giá»¯ request cá»§a ngÆ°á»i dÃ¹ng vÃ´ háº¡n.
 */
function resolveTimeout(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.min(value, 300000)
  const fromEnv = Number(process.env.CAREERPILOT_PDF_TIMEOUT_MS)
  if (Number.isFinite(fromEnv) && fromEnv > 0) return Math.min(fromEnv, 300000)
  return 60000
}

/**
 * Cháº¡y má»™t tiáº¿n trÃ¬nh vÃ  Ä‘á»£i káº¿t thÃºc, khÃ´ng Ä‘á»c stdout (trÃ¡nh giá»›i háº¡n pipe cá»§a sandbox).
 * @param {string} command
 * @param {string[]} args
 * @param {number} timeoutMs
 * @returns {Promise<{ code: number|null, timedOut: boolean }>}
 */
function run(command, args, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: 'ignore', windowsHide: true })
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try {
        child.kill()
      } catch {
        // bá» qua: tiáº¿n trÃ¬nh cÃ³ thá»ƒ Ä‘Ã£ thoÃ¡t
      }
      resolve({ code: null, timedOut: true })
    }, timeoutMs)
    child.on('error', () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ code: null, timedOut: false })
    })
    child.on('exit', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ code, timedOut: false })
    })
  })
}

/**
 * Chuyá»ƒn má»™t tá»‡p DOCX (hoáº·c Markdown) sang PDF báº±ng bá»™ chuyá»ƒn Ä‘á»•i cÃ³ trÃªn mÃ¡y.
 * @param {{ docxPath?: string, markdown?: string, baseName?: string, outDir: string, signal?: AbortSignal, timeoutMs?: number }} input
 * @returns {Promise<{ pdfPath: string|null, converter: string, warning: string|null }>}
 */
export async function convertDocxToPdf({ docxPath, markdown, baseName, outDir, signal, timeoutMs }) {
  const budget = resolveTimeout(timeoutMs)
  if (docxPath !== undefined && !existsSync(docxPath)) {
    return { pdfPath: null, converter: '', warning: `KhÃ´ng tÃ¬m tháº¥y tá»‡p DOCX Ä‘á»ƒ chuyá»ƒn PDF: ${basename(docxPath)}` }
  }
  if (signal?.aborted === true) throw new Error('TÃ¡c vá»¥ Ä‘Ã£ bá»‹ huá»·.')

  const converter = detectConverter()
  if (converter.kind === null) {
    return {
      pdfPath: null,
      converter: '',
      warning: 'MÃ¡y nÃ y khÃ´ng cÃ³ trÃ¬nh duyá»‡t Chromium, LibreOffice hay Microsoft Word: bá» qua PDF, Ä‘Ã£ xuáº¥t Markdown vÃ  DOCX. CÃ i má»™t trong sá»‘ Ä‘Ã³ rá»“i cháº¡y láº¡i Ä‘á»ƒ cÃ³ PDF.',
    }
  }

  const stem = baseName ?? basename(docxPath ?? 'document', extname(docxPath ?? 'document'))

  if (converter.kind === 'chromium') {
    if (typeof markdown !== 'string' || markdown.trim() === '') {
      return { pdfPath: null, converter: 'chromium', warning: 'Thiáº¿u ná»™i dung Markdown Ä‘á»ƒ in PDF.' }
    }
    const pdfPath = await convertWithChromium(converter.path, markdown, outDir, stem, budget)
    if (pdfPath !== null) return { pdfPath, converter: 'chromium', warning: null }
    return { pdfPath: null, converter: 'chromium', warning: 'Chromium khÃ´ng táº¡o Ä‘Æ°á»£c PDF (cÃ³ thá»ƒ do bá»‹ cháº·n tiáº¿n trÃ¬nh).' }
  }

  const expected = join(outDir, `${stem}.pdf`)
  if (converter.kind === 'soffice') {
    if (docxPath === undefined) {
      return { pdfPath: null, converter: 'soffice', warning: 'Thiáº¿u tá»‡p DOCX Ä‘á»ƒ LibreOffice chuyá»ƒn PDF.' }
    }
    const result = await run(converter.path, ['--headless', '--norestore', '--convert-to', 'pdf', '--outdir', outDir, docxPath], budget)
    if (existsSync(expected)) return { pdfPath: expected, converter: 'soffice', warning: null }
    return {
      pdfPath: null,
      converter: 'soffice',
      warning: `LibreOffice khÃ´ng táº¡o Ä‘Æ°á»£c PDF (mÃ£ thoÃ¡t ${result.code ?? 'khÃ´ng rÃµ'}${result.timedOut ? ', quÃ¡ thá»i gian' : ''}).`,
    }
  }

  if (docxPath === undefined) {
    return { pdfPath: null, converter: 'word', warning: 'Thiáº¿u tá»‡p DOCX Ä‘á»ƒ Word chuyá»ƒn PDF.' }
  }
  const pdfPath = await convertWithWord(converter.path, docxPath, outDir, budget)
  if (pdfPath !== null) return { pdfPath, converter: 'word', warning: null }
  return { pdfPath: null, converter: 'word', warning: 'Microsoft Word khÃ´ng táº¡o Ä‘Æ°á»£c PDF (cÃ³ thá»ƒ do COM bá»‹ cháº·n hoáº·c tá»‡p Ä‘ang má»Ÿ).' }
}

/**
 * In PDF báº±ng Chromium headless: Markdown â†’ HTML â†’ `--print-to-pdf`.
 * KhÃ´ng cáº§n cÃ i gÃ¬ thÃªm vÃ¬ Edge cÃ³ sáºµn trÃªn Windows.
 */
async function convertWithChromium(chromiumPath, markdown, outDir, stem, timeoutMs) {
  const tempDir = await mkdtemp(join(tmpdir(), 'careerpilot-pdf-'))
  const pdfPath = join(outDir, `${stem}.pdf`)
  try {
    const htmlPath = join(tempDir, 'document.html')
    await writeFile(htmlPath, markdownToHtml(markdown, { title: stem }), 'utf8')
    const result = await run(
      chromiumPath,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--virtual-time-budget=4000',
        `--user-data-dir=${join(tempDir, 'profile')}`,
        '--print-to-pdf-no-header',
        `--print-to-pdf=${pdfPath}`,
        pathToFileURL(htmlPath).href,
      ],
      timeoutMs,
    )
    if (!existsSync(pdfPath)) return null
    const bytes = await readFile(pdfPath)
    if (bytes.subarray(0, 4).toString('latin1') !== '%PDF') return null
    if (bytes.length < 800) return null
    return pdfPath
  } catch {
    return null
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * Chuyá»ƒn báº±ng Word COM. Script PowerShell Ä‘Æ°á»£c ghi ra tá»‡p táº¡m Ä‘á»ƒ khÃ´ng pháº£i lá»“ng dáº¥u nhÃ¡y.
 * @param {string} wordPath
 * @param {string} docxPath
 * @param {string} outDir
 * @param {number} timeoutMs
 */
async function convertWithWord(wordPath, docxPath, outDir, timeoutMs) {
  const pdfPath = join(outDir, `${basename(docxPath, extname(docxPath))}.pdf`)
  const tempDir = await mkdtemp(join(tmpdir(), 'careerpilot-pdf-'))
  const scriptPath = join(tempDir, 'to-pdf.ps1')
  const psQuote = (value) => `'${String(value).replace(/'/g, "''")}'`
  const script = [
    '$ErrorActionPreference = "Stop"',
    `$word = New-Object -ComObject Word.Application`,
    '$word.Visible = $false',
    '$word.DisplayAlerts = 0',
    'try {',
    `  $doc = $word.Documents.Open(${psQuote(docxPath)}, $false, $true)`,
    '  try {',
    `    $doc.SaveAs([ref]${psQuote(pdfPath)}, [ref]17)`,
    '  } finally {',
    '    $doc.Close(0)',
    '  }',
    '} finally {',
    '  $word.Quit()',
    '}',
    '',
  ].join('\n')

  try {
    await writeFile(scriptPath, script, 'utf8')
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath], timeoutMs)
    if (!existsSync(pdfPath)) return null
    // Word cÃ³ thá»ƒ táº¡o thÃªm tá»‡p táº¡m trong thÆ° má»¥c Ä‘Ã­ch; chá»‰ tráº£ Ä‘Æ°á»ng dáº«n PDF.
    const produced = await readdir(outDir)
    const hasPdf = produced.some((name) => name === basename(pdfPath))
    return hasPdf ? pdfPath : null
  } catch {
    return null
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {})
  }
}
