/**
 * Kiểu dữ liệu khớp `docs/API.md` (và gián tiếp `docs/CONTRACT.md` §5).
 * FE không tự suy diễn thêm trường nào; mọi trường có thể thiếu khi BE trả về
 * bản rút gọn hoặc khi chạy mock, nên phần đọc dữ liệu luôn kiểm tra tồn tại.
 */

export type Language = 'en' | 'vi' | 'both';
export type LanguageCode = 'en' | 'vi';
export type Tone = 'concise' | 'warm' | 'formal';
export type ExportFormat = 'markdown' | 'docx' | 'pdf' | 'all';
export type RunMode = 'live' | 'mock';

export interface JdSkill {
  skill: string;
  canonical?: string;
  mentions?: number;
}

export interface JdProfile {
  role?: string;
  seniority?: string;
  yearsRequired?: number;
  mustHave?: JdSkill[];
  niceToHave?: JdSkill[];
  keywords?: string[];
  languages?: string[];
  locations?: string[];
  company?: string;
  contactEmail?: string;
}

export interface DocumentDoc {
  markdown?: string;
  title?: string;
  slug?: string;
}

export interface CvChange {
  kind?: string;
  where?: string;
  why?: string;
  evidence?: string;
}

export interface GapItem {
  skill?: string;
  where?: string;
}

export interface ScorePair {
  before?: number;
  after?: number;
}

export interface TailorResult {
  jd?: JdProfile;
  score?: ScorePair;
  matchedSkills?: string[];
  missingSkills?: string[];
  changes?: CvChange[];
  gaps?: GapItem[];
  documents?: Partial<Record<LanguageCode, DocumentDoc>>;
  warnings?: string[];
}

export interface LetterResult {
  jd?: JdProfile;
  subject?: Partial<Record<LanguageCode, string>>;
  body?: Partial<Record<LanguageCode, string>>;
  highlights?: string[];
  gaps?: string[];
  documents?: Partial<Record<LanguageCode, DocumentDoc>>;
  warnings?: string[];
}

export interface HealthResponse {
  ok?: boolean;
  ai?: { configured?: boolean; mock?: boolean };
  version?: string;
}

export interface AnalyzeRequest {
  cvText: string;
  jdText: string;
  language: Language;
  targetRole?: string;
}

export interface AnalyzeResponse {
  jd?: JdProfile;
  score?: ScorePair;
  matchedSkills?: string[];
  missingSkills?: string[];
  gaps?: GapItem[];
  warnings?: string[];
}

export interface ToolCall {
  name?: string;
  arguments?: unknown;
  resultSummary?: string;
}

export interface AgentRequest {
  cvText: string;
  jdText: string;
  language: Language;
  goal: 'prepare_application';
  tone: Tone;
  companyName?: string;
  recipientName?: string;
}

export interface AgentResponse {
  mode?: RunMode;
  toolCalls?: ToolCall[];
  message?: Partial<Record<LanguageCode, string>>;
  cv?: TailorResult;
  letter?: LetterResult;
  warnings?: string[];
}

export interface ExportDocument {
  name: string;
  markdown: string;
}

export interface ExportFile {
  name?: string;
  path?: string;
  bytes?: number;
}

export interface ExportResponse {
  dir?: string;
  files?: ExportFile[];
  warnings?: string[];
}

/** Lỗi API có mã theo `docs/API.md`, hoặc lỗi mạng của chính FE. */
export type ApiErrorCode =
  | 'BAD_REQUEST'
  | 'NOT_FOUND'
  | 'AI_UNAVAILABLE'
  | 'INTERNAL'
  | 'NETWORK'
  | 'BAD_RESPONSE';
