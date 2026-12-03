import { useEffect, useMemo, useState } from 'react';
import type { AgentResponse, Language } from '../api/types.js';
import Markdown from '../lib/markdown.js';
import TabList from './TabList.js';
import { IconCopy } from './Icons.js';

type ResultSection = 'cv' | 'letter';

export type ResultsPanelProps = {
  agent: AgentResponse;
  section: ResultSection;
  onSectionChange: (next: ResultSection) => void;
  docLang: 'en' | 'vi';
  onDocLangChange: (next: 'en' | 'vi') => void;
  language: Language;
};

const LANG_LABEL: Record<'en' | 'vi', string> = { en: 'EN — English', vi: 'VI — Tiếng Việt' };

export default function ResultsPanel({
  agent,
  section,
  onSectionChange,
  docLang,
  onDocLangChange,
  language,
}: ResultsPanelProps): React.ReactElement {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const result = section === 'cv' ? agent.cv : agent.letter;
  const doc = result?.documents?.[docLang];
  const markdown = typeof doc?.markdown === 'string' ? doc.markdown : '';

  const availability = useMemo(() => {
    const pick = (target: 'en' | 'vi'): boolean => {
      const value = section === 'cv' ? agent.cv?.documents?.[target] : agent.letter?.documents?.[target];
      return typeof value?.markdown === 'string' && value.markdown.trim().length > 0;
    };
    return { en: pick('en'), vi: pick('vi') };
  }, [agent.cv, agent.letter, section]);

  useEffect(() => {
    setCopyState('idle');
  }, [section, docLang]);

  useEffect(() => {
    if (copyState === 'idle') return;
    const timer = window.setTimeout(() => setCopyState('idle'), 2400);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  const copy = async (): Promise<void> => {
    if (markdown.length === 0) return;
    try {
      await navigator.clipboard.writeText(markdown);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  const sectionOptions = [
    { value: 'cv' as const, label: 'CV đã điều chỉnh' },
    { value: 'letter' as const, label: 'Thư ứng tuyển' },
  ];

  const langOptions = [
    { value: 'en' as const, label: 'EN', disabled: !availability.en, title: 'Bản tiếng Anh' },
    { value: 'vi' as const, label: 'VI', disabled: !availability.vi, title: 'Bản tiếng Việt' },
  ];

  const hint =
    language === 'both'
      ? 'API trả cả hai bản; đổi tab để đối chiếu.'
      : `Bạn chọn ${language === 'en' ? 'tiếng Anh' : 'tiếng Việt'} — bản còn lại có thể trống.`;

  return (
    <section className="panel" aria-labelledby="results-heading">
      <header className="panel__header">
        <div>
          <h2 id="results-heading" className="panel__title">
            Kết quả
          </h2>
          <p className="panel__subtitle">{hint}</p>
        </div>
        <button
          type="button"
          className="button button--ghost"
          onClick={() => void copy()}
          disabled={markdown.length === 0}
        >
          <IconCopy size={15} />
          {copyState === 'copied' ? 'Đã sao chép' : copyState === 'failed' ? 'Không sao chép được' : 'Sao chép Markdown'}
        </button>
      </header>

      <div className="results__tabs">
        <TabList
          options={sectionOptions}
          value={section}
          onChange={(next) => onSectionChange(next as ResultSection)}
          label="Chọn tài liệu"
          panelId="results-panel"
        />
        <TabList
          options={langOptions}
          value={docLang}
          onChange={(next) => onDocLangChange(next as 'en' | 'vi')}
          label="Chọn ngôn ngữ tài liệu"
          panelId="results-panel"
          variant="segmented"
        />
      </div>

      <div
        id="results-panel"
        role="tabpanel"
        aria-labelledby={`results-panel-tab-${section}`}
        className="results__body"
        tabIndex={0}
      >
        {markdown.length === 0 ? (
          <div className="empty-state">
            <p className="empty-state__title">Chưa có {section === 'cv' ? 'bản CV' : 'bản thư'} cho ngôn ngữ này</p>
            <p className="muted-text">
              {availability.en || availability.vi
                ? `Hãy chọn ${availability.en ? 'EN' : 'VI'} ở phía trên để xem bản có nội dung.`
                : 'Kết quả chưa có tài liệu. Hãy chạy “Tạo CV + thư”, hoặc kiểm tra cảnh báo của API.'}
            </p>
          </div>
        ) : (
          <>
            <div className="doc__meta">
              <span className="doc__title">{doc?.title ?? (section === 'cv' ? 'CV' : 'Thư ứng tuyển')}</span>
              <span className="doc__lang">{LANG_LABEL[docLang]}</span>
            </div>
            <article className="doc">
              <Markdown text={markdown} />
            </article>
          </>
        )}
      </div>
      <p className="visually-hidden" role="status" aria-live="polite">
        {copyState === 'copied' ? 'Đã sao chép Markdown vào bộ nhớ tạm.' : ''}
        {copyState === 'failed' ? 'Trình duyệt chặn sao chép tự động.' : ''}
      </p>
    </section>
  );
}
