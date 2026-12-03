/** Hàm định dạng nhỏ, không phụ thuộc thư viện. */

export function clampPercent(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function formatDelta(before: number | null, after: number | null): string {
  if (before === null || after === null) return '—';
  const diff = after - before;
  if (diff > 0) return `+${diff}`;
  if (diff < 0) return `−${Math.abs(diff)}`;
  return '0';
}

export function formatBytes(bytes: unknown): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

/** Ký tự an toàn cho tên tệp / id ứng dụng (`^[a-z0-9._-]+$` theo API). */
export function fileSafeToken(input: string): string {
  const ascii = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, (char) => (char === 'Đ' ? 'D' : 'd'))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
  return ascii.length > 0 ? ascii.slice(0, 40).replace(/-+$/, '') : 'application';
}

export function makeApplicationId(seed: string): string {
  const stamp = Date.now().toString(36);
  return `${fileSafeToken(seed)}-${stamp}`;
}

const SENIORITY_LABELS: Record<string, string> = {
  intern: 'Thực tập',
  fresher: 'Mới tốt nghiệp',
  junior: 'Junior',
  mid: 'Mid-level',
  senior: 'Senior',
  lead: 'Lead / Trưởng nhóm',
};

export function seniorityLabel(value: string | undefined): string {
  if (!value) return '';
  return SENIORITY_LABELS[value.toLowerCase()] ?? value;
}

export const CHANNEL_LABEL: Record<string, string> = {
  summary: 'Tóm tắt',
  skills: 'Kỹ năng',
  experience: 'Kinh nghiệm',
  projects: 'Dự án',
  education: 'Học vấn',
  certifications: 'Chứng chỉ',
  other: 'Khác',
  reorder: 'Đổi thứ tự',
  rewrite: 'Viết lại câu mở đầu',
  trim: 'Lọc bớt',
  relabel: 'Đổi nhãn mục',
  add: 'Bổ sung',
};

export function changeKindLabel(kind: string | undefined): string {
  if (!kind) return 'Thay đổi';
  return CHANNEL_LABEL[kind.toLowerCase()] ?? kind;
}
