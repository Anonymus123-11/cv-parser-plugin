import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AgentResponse,
  AnalyzeResponse,
  ExportFile,
  ExportFormat,
  HealthResponse,
  Language,
  Tone,
} from './api/types.js';
import { describeError, getHealth, postAgent, postExport, postAnalyze } from './api/client.js';
import { buildExportDocuments, collectWarnings, deriveInsight, exportSeed } from './lib/insight.js';
import { makeApplicationId } from './lib/format.js';
import InputPanel from './components/InputPanel.js';
import type { BusyKind } from './components/InputPanel.js';
import AnalysisPanel from './components/AnalysisPanel.js';
import ResultsPanel from './components/ResultsPanel.js';
import ChangesPanel from './components/ChangesPanel.js';
import ExportPanel from './components/ExportPanel.js';
import type { ExportState } from './components/ExportPanel.js';
import { Banner, ErrorNotice, MockBanner, WarningList } from './components/Notices.js';
import { IconInfo } from './components/Icons.js';

const DRAFT_KEY = 'careerpilot.draft.v1';

type Draft = {
  cvText: string;
  jdText: string;
  language: Language;
  targetRole: string;
  tone: Tone;
  companyName: string;
  recipientName: string;
};

const EMPTY_DRAFT: Draft = {
  cvText: '',
  jdText: '',
  language: 'both',
  targetRole: '',
  tone: 'concise',
  companyName: '',
  recipientName: '',
};

type NoticeError = { title: string; message: string; detail?: string };

function loadDraft(): Draft {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return EMPTY_DRAFT;
    const parsed = JSON.parse(raw) as Partial<Draft> | null;
    if (!parsed || typeof parsed !== 'object') return EMPTY_DRAFT;
    const language: Language =
      parsed.language === 'en' || parsed.language === 'vi' || parsed.language === 'both'
        ? parsed.language
        : 'both';
    const tone: Tone =
      parsed.tone === 'warm' || parsed.tone === 'formal' || parsed.tone === 'concise' ? parsed.tone : 'concise';
    return {
      cvText: typeof parsed.cvText === 'string' ? parsed.cvText : '',
      jdText: typeof parsed.jdText === 'string' ? parsed.jdText : '',
      language,
      targetRole: typeof parsed.targetRole === 'string' ? parsed.targetRole : '',
      tone,
      companyName: typeof parsed.companyName === 'string' ? parsed.companyName : '',
      recipientName: typeof parsed.recipientName === 'string' ? parsed.recipientName : '',
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

function HealthChip({
  health,
  failure,
  busy,
  onRetry,
}: {
  health: HealthResponse | null;
  failure: boolean;
  busy: boolean;
  onRetry: () => void;
}): React.ReactElement {
  const mock = health?.ai?.mock === true;
  const configured = health?.ai?.configured === true;
  const state = failure ? 'down' : health ? (mock ? 'mock' : 'ok') : 'loading';

  const label =
    state === 'down'
      ? 'API không kết nối'
      : state === 'loading'
        ? 'Đang kiểm tra API…'
        : state === 'mock'
          ? 'API trực tuyến · chế độ mock'
          : configured
            ? 'API trực tuyến · AI đã cấu hình'
            : 'API trực tuyến · chưa có API key';

  return (
    <div className={`health health--${state}`} role="status" aria-live="polite">
      <span className="health__dot" aria-hidden="true" />
      <span className="health__label">{label}</span>
      {health?.version ? <span className="health__version">v{health.version}</span> : null}
      {(state === 'down' || state === 'mock') && (
        <button type="button" className="link-button health__retry" onClick={onRetry} disabled={busy}>
          Kiểm tra lại
        </button>
      )}
    </div>
  );
}

function StartPanel(): React.ReactElement {
  return (
    <section className="panel panel--start" aria-labelledby="start-heading">
      <h2 id="start-heading" className="panel__title">
        Ba bước để có hồ sơ khớp JD
      </h2>
      <ol className="steps">
        <li className="steps__item">
          <span className="steps__num" aria-hidden="true">
            1
          </span>
          <div>
            <p className="steps__title">Dán CV và JD</p>
            <p className="muted-text">Nội dung bạn dán chỉ đi tới API chạy trên máy này.</p>
          </div>
        </li>
        <li className="steps__item">
          <span className="steps__num" aria-hidden="true">
            2
          </span>
          <div>
            <p className="steps__title">Chạy “Tạo CV + thư”</p>
            <p className="muted-text">
              Nhận CV đã sắp xếp lại theo từ khoá ATS, kèm danh sách lý do cho từng thay đổi.
            </p>
          </div>
        </li>
        <li className="steps__item">
          <span className="steps__num" aria-hidden="true">
            3
          </span>
          <div>
            <p className="steps__title">Đối chiếu và tải tệp</p>
            <p className="muted-text">
              So bản Anh và Việt, đọc phần “Vì sao”, rồi tải Markdown, DOCX hoặc PDF.
            </p>
          </div>
        </li>
      </ol>
      <p className="muted-text panel__footnote">
        Chưa có kết quả nào. Bảng phân tích và tài liệu sẽ xuất hiện ở đây sau lượt chạy đầu tiên.
      </p>
    </section>
  );
}

export default function App(): React.ReactElement {
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [busy, setBusy] = useState<BusyKind>(null);
  const [error, setError] = useState<NoticeError | null>(null);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [agent, setAgent] = useState<AgentResponse | null>(null);
  const [format, setFormat] = useState<ExportFormat>('all');
  const [exportState, setExportState] = useState<(ExportState & { warnings: string[] }) | null>(null);
  const [section, setSection] = useState<'cv' | 'letter'>('cv');
  const [docLang, setDocLang] = useState<'en' | 'vi'>('en');

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthFailure, setHealthFailure] = useState(false);
  const [healthBusy, setHealthBusy] = useState(false);

  const runRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      } catch {
        /* chế độ riêng tư của trình duyệt có thể chặn localStorage */
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [draft]);

  const checkHealth = useCallback(async (): Promise<void> => {
    setHealthBusy(true);
    try {
      const result = await getHealth();
      if (!mountedRef.current) return;
      setHealth(result);
      setHealthFailure(false);
    } catch {
      if (!mountedRef.current) return;
      setHealth(null);
      setHealthFailure(true);
    } finally {
      if (mountedRef.current) setHealthBusy(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  useEffect(() => {
    if (draft.language === 'vi') setDocLang('vi');
    else if (draft.language === 'en') setDocLang('en');
  }, [draft.language]);

  const update = useCallback(<K extends keyof Draft>(key: K, value: Draft[K]): void => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }, []);

  const validate = (): string | null => {
    if (draft.cvText.trim().length === 0) return 'Chưa có CV — hãy dán nội dung CV trước khi chạy.';
    if (draft.jdText.trim().length === 0) return 'Chưa có JD — hãy dán mô tả công việc trước khi chạy.';
    if (draft.cvText.length > 200_000) return 'CV vượt giới hạn 200.000 ký tự.';
    if (draft.jdText.length > 40_000) return 'JD vượt giới hạn 40.000 ký tự.';
    return null;
  };

  const runAnalyze = async (): Promise<void> => {
    const invalid = validate();
    if (invalid) {
      setError({ title: 'Chưa gửi được', message: invalid });
      return;
    }
    runRef.current?.abort();
    const controller = new AbortController();
    runRef.current = controller;
    setBusy('analyze');
    setError(null);

    try {
      const result = await postAnalyze(
        {
          cvText: draft.cvText,
          jdText: draft.jdText,
          language: draft.language,
          ...(draft.targetRole.trim() ? { targetRole: draft.targetRole.trim() } : {}),
        },
        controller.signal,
      );
      if (!mountedRef.current) return;
      setAnalysis(result);
    } catch (caught) {
      if (!mountedRef.current) return;
      if (caught instanceof DOMException && caught.name === 'AbortError') return;
      const described = describeError(caught);
      setError({
        title: 'Phân tích không chạy được',
        message: described.message,
        ...(described.detail ? { detail: described.detail } : {}),
      });
    } finally {
      if (mountedRef.current) setBusy(null);
    }
  };

  const runGenerate = async (): Promise<void> => {
    const invalid = validate();
    if (invalid) {
      setError({ title: 'Chưa gửi được', message: invalid });
      return;
    }
    runRef.current?.abort();
    const controller = new AbortController();
    runRef.current = controller;
    setBusy('generate');
    setError(null);
    setExportState(null);

    try {
      const result = await postAgent(
        {
          cvText: draft.cvText,
          jdText: draft.jdText,
          language: draft.language,
          goal: 'prepare_application',
          tone: draft.tone,
          ...(draft.companyName.trim() ? { companyName: draft.companyName.trim() } : {}),
          ...(draft.recipientName.trim() ? { recipientName: draft.recipientName.trim() } : {}),
        },
        controller.signal,
      );
      if (!mountedRef.current) return;
      setAgent(result);
      setSection('cv');
      setAnalysis(null);
    } catch (caught) {
      if (!mountedRef.current) return;
      if (caught instanceof DOMException && caught.name === 'AbortError') return;
      const described = describeError(caught);
      setError({
        title: 'Tạo CV + thư không thành công',
        message: described.message,
        ...(described.detail ? { detail: described.detail } : {}),
      });
    } finally {
      if (mountedRef.current) setBusy(null);
    }
  };

  const insight = useMemo(() => deriveInsight(analysis, agent), [analysis, agent]);
  const warnings = useMemo(
    () => collectWarnings(analysis, agent, exportState?.warnings ?? []),
    [analysis, agent, exportState],
  );

  const exportDocuments = useMemo(
    () => buildExportDocuments(agent, draft.language),
    [agent, draft.language],
  );

  const runExport = async (): Promise<void> => {
    if (!agent) return;
    if (exportDocuments.length === 0) {
      setError({
        title: 'Chưa có tài liệu để xuất',
        message: 'Hãy chạy “Tạo CV + thư” trước, hoặc chọn ngôn ngữ có bản dịch.',
      });
      return;
    }
    setBusy('export');
    setError(null);
    const applicationId = makeApplicationId(exportSeed(agent, insight, draft.targetRole || 'application'));

    try {
      const result = await postExport({ applicationId, format, documents: exportDocuments });
      if (!mountedRef.current) return;
      const allFiles: ExportFile[] = Array.isArray(result.files) ? result.files : [];
      const valid = allFiles.filter(
        (file): file is ExportFile =>
          typeof file?.name === 'string' && /^[a-z0-9._-]+$/.test(file.name),
      );
      const dropped = allFiles.length - valid.length;
      const extraWarnings = [...(Array.isArray(result.warnings) ? result.warnings : [])];
      if (dropped > 0) {
        extraWarnings.push(`${dropped} tệp có tên không hợp lệ đã bị bỏ qua khi hiển thị.`);
      }
      setExportState({
        applicationId,
        ...(typeof result.dir === 'string' ? { dir: result.dir } : {}),
        files: valid,
        warnings: extraWarnings,
      });
      if (valid.length === 0) {
        setError({
          title: 'API không ghi được tệp nào',
          message: 'Danh sách tệp trả về rỗng. Xem mục “Cần lưu ý” để biết lý do.',
        });
      }
    } catch (caught) {
      if (!mountedRef.current) return;
      const described = describeError(caught);
      setError({
        title: 'Xuất tệp thất bại',
        message: described.message,
        ...(described.detail ? { detail: described.detail } : {}),
      });
    } finally {
      if (mountedRef.current) setBusy(null);
    }
  };

  const clearDraft = (): void => {
    setDraft(EMPTY_DRAFT);
    setAnalysis(null);
    setAgent(null);
    setExportState(null);
    setError(null);
    try {
      window.localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* bỏ qua */
    }
  };

  const mockMode: 'live' | 'mock' | null =
    agent?.mode === 'mock' ? 'mock' : agent?.mode === 'live' ? 'live' : health?.ai?.mock ? 'mock' : null;

  const statusText =
    busy === 'analyze'
      ? 'Đang phân tích JD và chấm điểm CV…'
      : busy === 'generate'
        ? 'Đang tạo CV và thư ứng tuyển…'
        : busy === 'export'
          ? 'Đang ghi tệp xuất…'
          : agent
            ? `Đã có kết quả${agent.mode === 'mock' ? ' (chế độ mock, không gọi AI)' : agent.mode === 'live' ? ' từ DeepSeek' : ''}.`
            : analysis
              ? 'Đã có kết quả phân tích nhanh.'
              : 'Chưa có kết quả.';

  const changes = Array.isArray(agent?.cv?.changes) ? (agent?.cv?.changes ?? []) : [];

  return (
    <div className="app">
      <header className="appbar">
        <div className="appbar__inner">
          <div className="brand">
            <svg className="brand__mark" width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
              <rect width="28" height="28" rx="7" fill="currentColor" />
              <path d="M8 19.5V8.5h2.4l5.4 7.2V8.5H18v11h-2.4l-5.4-7.2v7.2Z" fill="oklch(1 0 0)" />
            </svg>
            <div className="brand__text">
              <p className="brand__name">CareerPilot</p>
              <p className="brand__tag">CV khớp JD · thư ứng tuyển · Anh + Việt</p>
            </div>
          </div>
          <HealthChip health={health} failure={healthFailure} busy={healthBusy} onRetry={() => void checkHealth()} />
        </div>
      </header>

      <main className="shell">
        <div className="layout">
          <div className="layout__aside">
            <InputPanel
              cvText={draft.cvText}
              jdText={draft.jdText}
              language={draft.language}
              targetRole={draft.targetRole}
              tone={draft.tone}
              companyName={draft.companyName}
              recipientName={draft.recipientName}
              busy={busy}
              onCvTextChange={(value) => update('cvText', value)}
              onJdTextChange={(value) => update('jdText', value)}
              onLanguageChange={(value) => update('language', value)}
              onTargetRoleChange={(value) => update('targetRole', value)}
              onToneChange={(value) => update('tone', value)}
              onCompanyNameChange={(value) => update('companyName', value)}
              onRecipientNameChange={(value) => update('recipientName', value)}
              onAnalyze={() => void runAnalyze()}
              onGenerate={() => void runGenerate()}
              onClear={clearDraft}
            />
          </div>

          <div className="layout__main">
            <p className="status" role="status" aria-live="polite">
              {statusText}
            </p>

            {error ? <ErrorNotice error={error} onDismiss={() => setError(null)} /> : null}
            {mockMode === 'mock' ? <MockBanner mode="mock" /> : null}
            <WarningList warnings={warnings} />

            {insight ? <AnalysisPanel insight={insight} /> : <StartPanel />}

            {agent ? (
              <ResultsPanel
                agent={agent}
                section={section}
                onSectionChange={setSection}
                docLang={docLang}
                onDocLangChange={setDocLang}
                language={draft.language}
              />
            ) : null}

            <ChangesPanel changes={changes} />

            {agent ? (
              <ExportPanel
                format={format}
                onFormatChange={setFormat}
                onExport={() => void runExport()}
                busy={busy === 'export'}
                disabled={exportDocuments.length === 0}
                documentCount={exportDocuments.length}
                state={exportState}
              />
            ) : null}

            {healthFailure ? (
              <Banner tone="info" title="Chưa kết nối được API cục bộ">
                <p>
                  Giao diện vẫn chạy, nhưng mọi nút cần <code>/api</code> sẽ báo lỗi. Khởi động API ở cổng 4000
                  (ví dụ <code>pnpm dev:api</code>) rồi bấm “Kiểm tra lại”.
                </p>
              </Banner>
            ) : null}

            <footer className="foot">
              <IconInfo size={16} />
              <p>
                CareerPilot không gửi email, không nộp hồ sơ thay bạn, không gọi mạng ngoài API cục bộ. Nháp
                được lưu trong <code>localStorage</code> của trình duyệt này — bấm “Xoá nháp” để xoá.
              </p>
            </footer>
          </div>
        </div>
      </main>
    </div>
  );
}
