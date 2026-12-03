/**
 * Kho Master CV của người dùng: một tệp JSON cho mỗi profile, nằm trong workspace.
 *
 * Vì sao là tệp chứ không phải cơ sở dữ liệu: plugin chỉ chạy trong workspace của phiên, người dùng cần
 * mở ra đọc/sửa/commit được, và không có gì phải cài thêm. Thư mục: `<workspace>/data/profiles/`.
 *
 * - `<id>.json`  — Master CV đầy đủ (đúng 8 khoá) + metadata (id, nhãn, thời điểm, nguồn).
 * - `index.json` — danh sách gọn để `get_profile` chọn nhanh mà không phải đọc mọi tệp.
 *
 * Mọi đường dẫn ghi đều đi qua `assertInside` và mọi `<id>` đi qua `safeFileName`: một `id` kiểu
 * `../../etc/passwd` không thể thoát khỏi `data/profiles/`.
 */

import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { assertInside } from './files.js'
import { slug } from './text.js'

/** Thư mục chứa profile, tính từ workspace của phiên. */
export function profilesDir(workspaceDir) {
  return resolve(String(workspaceDir ?? process.cwd()), 'data', 'profiles')
}

/** Tên tệp index gọn. */
const INDEX_FILE = 'index.json'

/**
 * @typedef {{ id: string, label: string, savedAt: string, name: string, headline: string, file: string }} ProfileSummary
 * @typedef {{ index: { version: number, profiles: ProfileSummary[] } }} ProfileIndex
 */

/** Chuẩn hoá id: chỉ chữ/số/gạch, không rỗng, không vượt 80 ký tự. */
export function profileId(input, fallback = 'profile') {
  // Không dùng thẳng `safeFileName`: nó trả về "document" cho chuỗi rỗng, không phải id hợp lý.
  const normalized = String(input ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-._]+|[-._]+$/g, '')
    .toLowerCase()
  return normalized === '' ? fallback : normalized.slice(0, 80)
}

/** Đọc index (hoặc trả index rỗng nếu chưa có / hỏng). */
async function readIndex(dir) {
  try {
    const raw = await readFile(join(dir, INDEX_FILE), 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed !== null && typeof parsed === 'object' && Array.isArray(parsed.profiles)) {
      return { version: 1, profiles: parsed.profiles }
    }
  } catch {
    // Chưa có index (lần lưu đầu) hoặc index hỏng → dựng lại từ các tệp profile.
  }
  return { version: 1, profiles: /** @type {ProfileSummary[]} */ ([]) }
}

/** Dựng lại index bằng cách đọc mọi tệp profile (dùng khi index mất/hỏng). */
async function rebuildIndex(dir) {
  const entries = (await readdir(dir, { withFileTypes: true }).catch(() => []))
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json') && entry.name !== INDEX_FILE)
    .map((entry) => entry.name)

  /** @type {ProfileSummary[]} */
  const profiles = []
  for (const name of entries) {
    try {
      const record = JSON.parse(await readFile(join(dir, name), 'utf8'))
      if (record?.masterCv === undefined) continue
      profiles.push({
        id: typeof record.id === 'string' ? record.id : name.replace(/\.json$/, ''),
        label: typeof record.label === 'string' ? record.label : '',
        savedAt: typeof record.savedAt === 'string' ? record.savedAt : '',
        name: typeof record.masterCv?.name === 'string' ? record.masterCv.name : '',
        headline: typeof record.headline === 'string' ? record.headline : '',
        file: name,
      })
    } catch {
      // Tệp hỏng thì bỏ qua, không làm sập cả index.
    }
  }
  profiles.sort((left, right) => String(right.savedAt).localeCompare(String(left.savedAt)))
  return { version: 1, profiles }
}

/** Nội dung một dòng đầu của CV (chức danh) để hiển thị trong index. */
function headlineOf(masterCv) {
  const first = masterCv?.experience?.[0]
  return typeof first?.title === 'string' && first.title !== '' ? first.title : ''
}

/**
 * Lưu Master CV thành một profile.
 *
 * @param {{ workspaceDir?: string, masterCv: object, label?: string, sourceFile?: string, id?: string, overwrite?: boolean }} input
 * @returns {Promise<{ id: string, file: string, savedAt: string, replaced: boolean }>}
 */
export async function saveProfile({ workspaceDir, masterCv, label = '', sourceFile = '', id = '', overwrite = false }) {
  if (masterCv === null || typeof masterCv !== 'object' || Array.isArray(masterCv)) {
    throw new Error('Master CV không hợp lệ: phải là một object JSON.')
  }

  const dir = profilesDir(workspaceDir)
  await mkdir(dir, { recursive: true })

  const baseId = profileId(id !== '' ? id : slug(masterCv.name ?? '', 'profile'))
  let chosenId = baseId
  const index = await readIndex(dir)
  const existingIds = new Set(index.profiles.map((profile) => profile.id))
  let replaced = false

  if (existingIds.has(chosenId)) {
    if (overwrite) {
      replaced = true
    } else {
      let suffix = 2
      while (existingIds.has(`${baseId}-${suffix}`)) suffix += 1
      chosenId = `${baseId}-${suffix}`
    }
  }

  const file = `${chosenId}.json`
  const target = assertInside(dir, join(dir, file))
  const savedAt = new Date().toISOString()
  const record = {
    id: chosenId,
    label: String(label ?? ''),
    savedAt,
    headline: headlineOf(masterCv),
    source: { file: String(sourceFile ?? ''), kind: 'master-cv', version: 1 },
    masterCv,
  }
  await writeFile(target, `${JSON.stringify(record, null, 2)}\n`, 'utf8')

  const summary = { id: chosenId, label: record.label, savedAt, name: masterCv.name ?? '', headline: record.headline, file }
  const profiles = index.profiles.filter((profile) => profile.id !== chosenId)
  profiles.unshift(summary)
  await writeFile(join(dir, INDEX_FILE), `${JSON.stringify({ version: 1, profiles }, null, 2)}\n`, 'utf8')

  return { id: chosenId, file: target, savedAt, replaced }
}

/**
 * Đọc lại Master CV đã lưu. Không truyền `id` thì lấy profile mới nhất.
 *
 * @param {{ workspaceDir?: string, id?: string }} input
 * @returns {Promise<{ found: boolean, id: string, savedAt: string, label: string, sourceFile: string, masterCv: object|null, available: ProfileSummary[] }>}
 */
export async function getProfile({ workspaceDir, id = '' }) {
  const dir = profilesDir(workspaceDir)
  let index = await readIndex(dir)
  const hasFiles = await readdir(dir).then((names) => names.some((name) => name.endsWith('.json') && name !== INDEX_FILE)).catch(() => false)
  if (index.profiles.length === 0 && hasFiles) index = await rebuildIndex(dir)

  const wanted = id === '' ? '' : profileId(id)
  const chosen = wanted === '' ? index.profiles[0] : index.profiles.find((profile) => profile.id === wanted)
  const available = index.profiles

  if (chosen === undefined) {
    return { found: false, id: wanted, savedAt: '', label: '', sourceFile: '', masterCv: null, available }
  }

  const file = assertInside(dir, join(dir, chosen.file === '' ? `${chosen.id}.json` : chosen.file))
  try {
    const record = JSON.parse(await readFile(file, 'utf8'))
    return {
      found: true,
      id: record.id ?? chosen.id,
      savedAt: record.savedAt ?? chosen.savedAt,
      label: record.label ?? chosen.label,
      sourceFile: record.source?.file ?? '',
      masterCv: record.masterCv ?? null,
      available,
    }
  } catch {
    return { found: false, id: chosen.id, savedAt: chosen.savedAt, label: chosen.label, sourceFile: '', masterCv: null, available }
  }
}

/** Danh sách profile đang có (mới nhất trước). */
export async function listProfiles({ workspaceDir }) {
  const dir = profilesDir(workspaceDir)
  const index = await readIndex(dir)
  if (index.profiles.length > 0) return index.profiles
  return (await rebuildIndex(dir)).profiles
}
