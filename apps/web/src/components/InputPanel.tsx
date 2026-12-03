import type { Language, Tone } from '../api/types.js';
import { IconSpinner, IconTrash } from './Icons.js';

export type BusyKind = 'analyze' | 'generate' | 'export' | null;

const CV_LIMIT = 200_000;
const JD_LIMIT = 40_000;

export type InputPanelProps = {
  cvText: string;
  jdText: string;
  language: Language;
  targetRole: string;
  tone: Tone;
  companyName: string;
  recipientName: string;
  busy: BusyKind;
  onCvTextChange: (value: string) => void;
  onJdTextChange: (value: string) => void;
  onLanguageChange: (value: Language) => void;
  onTargetRoleChange: (value: string) => void;
  onToneChange: (value: Tone) => void;
  onCompanyNameChange: (value: string) => void;
  onRecipientNameChange: (value: string) => void;
  onAnalyze: () => void;
  onGenerate: () => void;
  onClear: () => void;
};

function Counter({ length, limit }: { length: number; limit: number }): React.ReactElement {
  const over = length > limit;
  return (
    <span className={`field__counter${over ? ' is-over' : ''}`}>
      {length.toLocaleString('vi-VN')} / {limit.toLocaleString('vi-VN')} ký tự
    </span>
  );
}

export default function InputPanel(props: InputPanelProps): React.ReactElement {
  const {
    cvText,
    jdText,
    language,
    targetRole,
    tone,
    companyName,
    recipientName,
    busy,
  } = props;

  const cvOver = cvText.length > CV_LIMIT;
  const jdOver = jdText.length > JD_LIMIT;
  const hasInput = cvText.trim().length > 0 && jdText.trim().length > 0;
  const blocked = busy !== null || !hasInput || cvOver || jdOver;

  return (
    <section className="panel panel--input" aria-labelledby="input-heading">
      <header className="panel__header">
        <div>
          <h2 id="input-heading" className="panel__title">
            Đầu vào
          </h2>
          <p className="panel__subtitle">
            Dán CV và JD. Bộ máy chỉ dùng lại nội dung có trong CV — không thêm kinh nghiệm mới.
          </p>
        </div>
        <button type="button" className="link-button" onClick={props.onClear}>
          <IconTrash size={15} />
          Xoá nháp
        </button>
      </header>

      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          props.onGenerate();
        }}
        noValidate
      >
        <div className="field">
          <label className="field__label" htmlFor="cv-text">
            CV của bạn
          </label>
          <p className="field__hint" id="cv-hint">
            Markdown hoặc văn bản thuần. Nội dung chỉ nằm trên máy bạn và API cục bộ.
          </p>
          <textarea
            id="cv-text"
            className="textarea textarea--cv"
            value={cvText}
            onChange={(event) => props.onCvTextChange(event.target.value)}
            aria-describedby="cv-hint cv-count"
            aria-invalid={cvOver}
            spellCheck={false}
            placeholder={'# Nguyễn Văn A\nBackend Developer · .NET\n\n## Kinh nghiệm\n- 2022–2024 · Công ty X ...'}
          />
          <div className="field__footer" id="cv-count">
            <Counter length={cvText.length} limit={CV_LIMIT} />
          </div>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="jd-text">
            Mô tả công việc (JD)
          </label>
          <p className="field__hint" id="jd-hint">
            Dán nguyên văn tin tuyển dụng, gồm cả phần yêu cầu kỹ năng.
          </p>
          <textarea
            id="jd-text"
            className="textarea textarea--jd"
            value={jdText}
            onChange={(event) => props.onJdTextChange(event.target.value)}
            aria-describedby="jd-hint jd-count"
            aria-invalid={jdOver}
            spellCheck={false}
            placeholder={'Backend Developer (.NET)\n- 3+ năm kinh nghiệm C#, ASP.NET Core\n- SQL Server, REST API\n- Tiếng Anh đọc tài liệu'}
          />
          <div className="field__footer" id="jd-count">
            <Counter length={jdText.length} limit={JD_LIMIT} />
          </div>
        </div>

        <div className="field-grid">
          <div className="field">
            <label className="field__label" htmlFor="language">
              Ngôn ngữ đầu ra
            </label>
            <select
              id="language"
              className="select"
              value={language}
              onChange={(event) => props.onLanguageChange(event.target.value as Language)}
            >
              <option value="both">Cả hai (Anh + Việt)</option>
              <option value="en">Tiếng Anh</option>
              <option value="vi">Tiếng Việt</option>
            </select>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="tone">
              Giọng thư
            </label>
            <select
              id="tone"
              className="select"
              value={tone}
              onChange={(event) => props.onToneChange(event.target.value as Tone)}
            >
              <option value="concise">Ngắn gọn, trực tiếp</option>
              <option value="warm">Thân thiện, cởi mở</option>
              <option value="formal">Trang trọng</option>
            </select>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="target-role">
              Vị trí mục tiêu <span className="field__optional">(tuỳ chọn)</span>
            </label>
            <input
              id="target-role"
              className="input"
              type="text"
              value={targetRole}
              onChange={(event) => props.onTargetRoleChange(event.target.value)}
              placeholder="Backend Developer"
              autoComplete="off"
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor="company-name">
              Công ty <span className="field__optional">(tuỳ chọn)</span>
            </label>
            <input
              id="company-name"
              className="input"
              type="text"
              value={companyName}
              onChange={(event) => props.onCompanyNameChange(event.target.value)}
              placeholder="Công ty TNHH ABC"
              autoComplete="organization"
            />
          </div>

          <div className="field field--wide">
            <label className="field__label" htmlFor="recipient-name">
              Người nhận <span className="field__optional">(tuỳ chọn)</span>
            </label>
            <input
              id="recipient-name"
              className="input"
              type="text"
              value={recipientName}
              onChange={(event) => props.onRecipientNameChange(event.target.value)}
              placeholder="Anh/Chị Trần Thị B — Trưởng phòng tuyển dụng"
              autoComplete="off"
            />
          </div>
        </div>

        {(cvOver || jdOver) && (
          <p className="inline-error" role="alert">
            Nội dung vượt giới hạn: {cvOver ? 'CV tối đa 200.000 ký tự' : ''}
            {cvOver && jdOver ? ', ' : ''}
            {jdOver ? 'JD tối đa 40.000 ký tự' : ''}. Hãy rút gọn trước khi gửi.
          </p>
        )}

        <div className="form__actions">
          <button type="submit" className="button button--primary" disabled={blocked} aria-busy={busy === 'generate'}>
            {busy === 'generate' ? <IconSpinner className="spin" /> : null}
            {busy === 'generate' ? 'Đang tạo…' : 'Tạo CV + thư'}
          </button>
          <button
            type="button"
            className="button button--secondary"
            onClick={props.onAnalyze}
            disabled={busy !== null || !hasInput || cvOver || jdOver}
            aria-busy={busy === 'analyze'}
          >
            {busy === 'analyze' ? <IconSpinner className="spin" /> : null}
            {busy === 'analyze' ? 'Đang phân tích…' : 'Phân tích nhanh'}
          </button>
        </div>
        <p className="form__note">
          “Phân tích nhanh” chỉ chấm điểm và đối chiếu kỹ năng (không soạn nội dung).
          “Tạo CV + thư” chạy trọn quy trình và trả về bản CV cùng thư ứng tuyển.
        </p>
      </form>
    </section>
  );
}
