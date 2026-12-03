/**
 * Tiện ích văn bản thuần: bỏ HTML, tách dòng, tách mục, slug, cắt chuỗi.
 * Không import gì từ Node để phần này chạy được cả trong BE lẫn test thuần.
 */

/** Bỏ thẻ HTML và giải mã vài entity phổ biến. */
export function stripHtml(input) {
  return String(input ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

/** Chuẩn hoá xuống dòng, bỏ BOM, gộp dòng trống liên tiếp. */
export function normalizeNewlines(input) {
  return String(input ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Văn bản sẵn sàng để phân tích: bỏ HTML nếu là HTML, chuẩn hoá xuống dòng. */
export function toPlainText(input) {
  const raw = String(input ?? '');
  const withoutMarkup = /<\/?[a-z][\s\S]*>/i.test(raw) ? stripHtml(raw) : raw;
  return normalizeNewlines(withoutMarkup);
}

/** Dòng không rỗng, đã trim. */
export function nonEmptyLines(text) {
  return normalizeNewlines(text)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/** Dòng bullet markdown hoặc ký tự bullet. */
export function isBulletLine(line) {
  return /^\s*(?:[-*+•·]|\d+[.)])\s+\S/.test(line);
}

/** Bỏ ký tự bullet ở đầu dòng. */
export function stripBullet(line) {
  return line.replace(/^\s*(?:[-*+•·]|\d+[.)])\s+/, '').trim();
}

/** Tiêu đề markdown (`#`, `##`, ...) → { level, title } hoặc null. */
export function markdownHeading(line) {
  const match = /^(#{1,6})\s+(.*)$/.exec(line.trim());
  if (match === null) return null;
  return { level: match[1].length, title: match[2].trim() };
}

/**
 * Dòng trông như tiêu đề mục nhưng không có dấu `#`:
 * VIẾT HOA toàn bộ, hoặc kết thúc bằng dấu hai chấm, hoặc đậm toàn dòng.
 */
export function plainHeading(line) {
  const trimmed = line.trim();
  if (trimmed === '' || trimmed.length > 80) return null;
  const boldOnly = /^\*\*(.+?)\*\*:?$/.exec(trimmed);
  if (boldOnly !== null) return boldOnly[1].trim();
  if (/^[A-ZÀ-Ỹ0-9 &/.,'’()-]{3,}$/.test(trimmed) && /[A-ZÀ-Ỹ]/.test(trimmed)) {
    return trimmed.replace(/:$/, '').trim();
  }
  if (/:$/.test(trimmed) && trimmed.length <= 40 && !isBulletLine(trimmed)) {
    return trimmed.replace(/:$/, '').trim();
  }
  return null;
}

/** Bỏ markdown đậm/nghiêng trong một dòng, giữ nội dung. */
export function stripInlineMarkdown(line) {
  return line
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .trim();
}

/** Slug ASCII an toàn cho tên tệp. */
export function slug(value, fallback = 'document') {
  const base = String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base === '' ? fallback : base;
}

/** Cắt chuỗi về tối đa `max` ký tự, thêm dấu ba chấm. */
export function clip(value, max = 200) {
  const text = String(value ?? '');
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** Đếm số lần xuất hiện của một chuỗi con (không phân biệt hoa thường). */
export function countOccurrences(haystack, needle) {
  if (needle === '') return 0;
  const lowerHay = haystack.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  let count = 0;
  let index = lowerHay.indexOf(lowerNeedle);
  while (index !== -1) {
    count += 1;
    index = lowerHay.indexOf(lowerNeedle, index + lowerNeedle.length);
  }
  return count;
}

/** Chuẩn hoá khoảng trắng và cắt hai đầu. */
export function tidy(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}
