/**
 * Tiện ích hệ tệp dùng chung: chuẩn hoá tên và chặn đường dẫn thoát khỏi thư mục cho phép.
 *
 * Đây là chỗ duy nhất trong plugin được phép dựa vào `node:path` để quyết định ghi ở đâu;
 * `profile-store.js` dùng `assertInside` trước mọi lần ghi.
 */

import { resolve, sep } from 'node:path'

/**
 * Chuẩn hoá tên tệp: chỉ chữ thường, số, dấu chấm, gạch ngang, gạch dưới.
 * @param {string} name
 */
export function safeFileName(name) {
  const cleaned = String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .toLowerCase()
  return cleaned === '' ? 'document' : cleaned.slice(0, 120)
}

/**
 * Khẳng định `target` nằm trong `base`. Ném lỗi nếu không.
 * @param {string} base
 * @param {string} target
 */
export function assertInside(base, target) {
  const baseResolved = resolve(base)
  const targetResolved = resolve(target)
  if (targetResolved !== baseResolved && !targetResolved.startsWith(`${baseResolved}${sep}`)) {
    throw new Error(`Đường dẫn ra nằm ngoài thư mục cho phép: ${targetResolved}`)
  }
  return targetResolved
}
