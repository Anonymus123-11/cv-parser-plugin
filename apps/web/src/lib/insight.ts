import type {
  AgentResponse,
  AnalyzeResponse,
  ExportDocument,
  GapItem,
  JdProfile,
  Language,
  LetterResult,
  TailorResult,
} from '../api/types.js';
import { clampPercent } from './format.js';

export type Insight = {
  jd: JdProfile;
  score: { before: number | null; after: number | null };
  matchedSkills: string[];
  missingSkills: string[];
  gaps: GapItem[];
  source: 'analyze' | 'agent';
};

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function asGaps(value: unknown): GapItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is GapItem => Boolean(item) && typeof item === 'object');
}

/** Gộp kết quả `/analyze` (preview) hoặc `/agent` thành một khối hiển thị duy nhất. */
export function deriveInsight(
  analysis: AnalyzeResponse | null,
  agent: AgentResponse | null,
): Insight | null {
  if (analysis?.jd) {
    return {
      jd: analysis.jd,
      score: {
        before: clampPercent(analysis.score?.before),
        after: clampPercent(analysis.score?.after),
      },
      matchedSkills: asStringArray(analysis.matchedSkills),
      missingSkills: asStringArray(analysis.missingSkills),
      gaps: asGaps(analysis.gaps),
      source: 'analyze',
    };
  }
  const cv = agent?.cv;
  if (cv?.jd) {
    return {
      jd: cv.jd,
      score: { before: clampPercent(cv.score?.before), after: clampPercent(cv.score?.after) },
      matchedSkills: asStringArray(cv.matchedSkills),
      missingSkills: asStringArray(cv.missingSkills),
      gaps: asGaps(cv.gaps),
      source: 'agent',
    };
  }
  return null;
}

/** Hợp nhất cảnh báo từ mọi nguồn, bỏ trùng, giữ thứ tự xuất hiện. */
export function collectWarnings(
  analysis: AnalyzeResponse | null,
  agent: AgentResponse | null,
  extra: ReadonlyArray<string> = [],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (value: unknown): void => {
    if (typeof value !== 'string') return;
    const text = value.trim();
    if (text.length === 0 || seen.has(text)) return;
    seen.add(text);
    out.push(text);
  };

  asStringArray(agent?.warnings).forEach(push);
  asStringArray(agent?.cv?.warnings).forEach(push);
  asStringArray(agent?.letter?.warnings).forEach(push);
  asStringArray(analysis?.warnings).forEach(push);
  extra.forEach(push);
  return out;
}

export function hasDocument(result: TailorResult | LetterResult | undefined, language: 'en' | 'vi'): boolean {
  const markdown = result?.documents?.[language]?.markdown;
  return typeof markdown === 'string' && markdown.trim().length > 0;
}

/**
 * Tập tệp sẽ xuất: tôn trọng lựa chọn ngôn ngữ của người dùng, chỉ lấy bản
 * thực sự có nội dung. Tên tệp khớp `^[a-z0-9._-]+$` theo `docs/API.md`.
 */
export function buildExportDocuments(
  agent: AgentResponse | null,
  language: Language,
): ExportDocument[] {
  const wanted: Array<'en' | 'vi'> = language === 'both' ? ['en', 'vi'] : [language];
  const docs: ExportDocument[] = [];
  for (const lang of wanted) {
    const cvMarkdown = agent?.cv?.documents?.[lang]?.markdown;
    if (typeof cvMarkdown === 'string' && cvMarkdown.trim().length > 0) {
      docs.push({ name: `cv-${lang}`, markdown: cvMarkdown });
    }
    const letterMarkdown = agent?.letter?.documents?.[lang]?.markdown;
    if (typeof letterMarkdown === 'string' && letterMarkdown.trim().length > 0) {
      docs.push({ name: `letter-${lang}`, markdown: letterMarkdown });
    }
  }
  return docs;
}

export function exportSeed(agent: AgentResponse | null, insight: Insight | null, fallbackRole: string): string {
  const slug =
    agent?.cv?.documents?.en?.slug ??
    agent?.cv?.documents?.vi?.slug ??
    agent?.letter?.documents?.en?.slug ??
    insight?.jd.role ??
    fallbackRole;
  return typeof slug === 'string' && slug.trim().length > 0 ? slug : 'application';
}
