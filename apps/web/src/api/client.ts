import type {
  AgentRequest,
  AgentResponse,
  AnalyzeRequest,
  AnalyzeResponse,
  ApiErrorCode,
  ExportResponse,
  HealthResponse,
} from './types.js';

/** Lỗi hiển thị được cho người dùng: luôn có `code` và câu tiếng Việt. */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details: unknown;

  constructor(code: ApiErrorCode, message: string, status = 0, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

const JSON_HEADERS = { 'content-type': 'application/json' } as const;

function errorFromPayload(payload: unknown, status: number): ApiError {
  if (payload && typeof payload === 'object' && 'error' in payload) {
    const raw = (payload as { error?: unknown }).error;
    if (raw && typeof raw === 'object') {
      const rec = raw as { code?: unknown; message?: unknown; details?: unknown };
      const code = typeof rec.code === 'string' ? (rec.code as ApiErrorCode) : 'INTERNAL';
      const message =
        typeof rec.message === 'string' && rec.message.trim().length > 0
          ? rec.message
          : fallbackMessage(status);
      return new ApiError(code, message, status, rec.details);
    }
  }
  return new ApiError(status >= 500 ? 'INTERNAL' : 'BAD_RESPONSE', fallbackMessage(status), status);
}

function fallbackMessage(status: number): string {
  if (status === 400) return 'Dữ liệu gửi lên không hợp lệ (400).';
  if (status === 404) return 'Không tìm thấy tài nguyên (404).';
  if (status === 503) return 'Máy chủ AI chưa sẵn sàng (503).';
  if (status >= 500) return `Máy chủ trả lỗi ${status}.`;
  return `Yêu cầu thất bại (${status}).`;
}

async function request<T>(path: string, init: RequestInit, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...init, signal: signal ?? null });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(
      'NETWORK',
      'Không kết nối được tới API (http://localhost:4000). Hãy chạy API rồi thử lại.',
      0,
      error,
    );
  }

  const text = await response.text();
  let payload: unknown = undefined;
  if (text.length > 0) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      payload = undefined;
    }
  }

  if (!response.ok) throw errorFromPayload(payload, response.status);
  if (payload === undefined) {
    throw new ApiError('BAD_RESPONSE', 'API trả về dữ liệu không phải JSON.', response.status);
  }
  return payload as T;
}

export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return request<HealthResponse>('/health', { method: 'GET' }, signal);
}

export function postAnalyze(body: AnalyzeRequest, signal?: AbortSignal): Promise<AnalyzeResponse> {
  return request<AnalyzeResponse>(
    '/analyze',
    { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) },
    signal,
  );
}

export function postAgent(body: AgentRequest, signal?: AbortSignal): Promise<AgentResponse> {
  return request<AgentResponse>(
    '/agent',
    { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) },
    signal,
  );
}

export function postExport(
  body: { applicationId: string; format: string; documents: { name: string; markdown: string }[] },
  signal?: AbortSignal,
): Promise<ExportResponse> {
  return request<ExportResponse>(
    '/export',
    { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) },
    signal,
  );
}

/** URL tải tệp đã ghi: tên tệp do BE trả về, đã đúng `^[a-z0-9._-]+$`. */
export function exportFileUrl(applicationId: string, fileName: string): string {
  return `/api/export/${encodeURIComponent(applicationId)}/${encodeURIComponent(fileName)}`;
}

export function describeError(error: unknown): { message: string; code: string; detail?: string } {
  if (error instanceof ApiError) {
    const detail =
      error.code === 'NETWORK'
        ? 'Kiểm tra API đang chạy ở cổng 4000 và Vite proxy `/api` hoạt động.'
        : error.details !== undefined
          ? safeStringify(error.details)
          : undefined;
    return { message: error.message, code: error.code, ...(detail ? { detail } : {}) };
  }
  if (error instanceof Error) return { message: error.message, code: 'UNKNOWN' };
  return { message: 'Lỗi không xác định.', code: 'UNKNOWN' };
}

function safeStringify(value: unknown): string | undefined {
  try {
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    return text === undefined ? undefined : text.slice(0, 400);
  } catch {
    return undefined;
  }
}
