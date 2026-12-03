import type { ExportFile, ExportFormat } from '../api/types.js';
import { exportFileUrl } from '../api/client.js';
import { formatBytes } from '../lib/format.js';
import { IconDownload, IconSpinner } from './Icons.js';

export type ExportState = {
  applicationId: string;
  dir?: string;
  files: ExportFile[];
};

const FORMAT_OPTIONS: ReadonlyArray<{ value: ExportFormat; label: string; hint: string }> = [
  { value: 'all', label: 'Tất cả', hint: 'Markdown + DOCX + PDF (nếu có bộ chuyển đổi)' },
  { value: 'markdown', label: 'Markdown', hint: 'Tệp .md dễ đọc và dễ dán lại' },
  { value: 'docx', label: 'DOCX', hint: 'Mở bằng Word / Google Docs' },
  { value: 'pdf', label: 'PDF', hint: 'Cần bộ chuyển đổi trên máy chủ' },
];

export type ExportPanelProps = {
  format: ExportFormat;
  onFormatChange: (next: ExportFormat) => void;
  onExport: () => void;
  busy: boolean;
  disabled: boolean;
  documentCount: number;
  state: ExportState | null;
};

export default function ExportPanel({
  format,
  onFormatChange,
  onExport,
  busy,
  disabled,
  documentCount,
  state,
}: ExportPanelProps): React.ReactElement {
  return (
    <section className="panel" aria-labelledby="export-heading">
      <header className="panel__header">
        <div>
          <h2 id="export-heading" className="panel__title">
            Xuất tệp
          </h2>
          <p className="panel__subtitle">
            API ghi {documentCount} tài liệu ra <code>data/runtime/exports/&lt;id&gt;/</code> trên máy chủ, rồi
            trả danh sách tệp để tải về.
          </p>
        </div>
      </header>

      <fieldset className="radio-set">
        <legend className="field__label">Định dạng</legend>
        <div className="radio-set__options">
          {FORMAT_OPTIONS.map((option) => (
            <label key={option.value} className="radio">
              <input
                type="radio"
                name="export-format"
                value={option.value}
                checked={format === option.value}
                onChange={() => onFormatChange(option.value)}
                disabled={busy}
              />
              <span className="radio__body">
                <span className="radio__label">{option.label}</span>
                <span className="radio__hint">{option.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="form__actions">
        <button
          type="button"
          className="button button--secondary"
          onClick={onExport}
          disabled={disabled || busy}
          aria-busy={busy}
        >
          {busy ? <IconSpinner className="spin" /> : <IconDownload size={16} />}
          {busy ? 'Đang ghi tệp…' : 'Xuất và tải tệp'}
        </button>
        {state && state.files.length > 0 ? (
          <span className="muted-text">{state.files.length} tệp đã ghi</span>
        ) : null}
      </div>

      {state ? (
        state.files.length > 0 ? (
          <div className="files">
            {state.dir ? (
              <p className="files__dir">
                Thư mục trên máy chủ: <code>{state.dir}</code>
              </p>
            ) : null}
            <ul className="files__list">
              {state.files.map((file, index) => {
                const name = file.name ?? `file-${index + 1}`;
                const size = formatBytes(file.bytes);
                return (
                  <li key={`${name}-${index}`} className="files__item">
                    <span className="files__name">{name}</span>
                    {size ? <span className="files__size">{size}</span> : null}
                    <a
                      className="button button--ghost files__download"
                      href={exportFileUrl(state.applicationId, name)}
                      download={name}
                    >
                      <IconDownload size={15} />
                      Tải về
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <p className="muted-text">API không ghi được tệp nào. Xem cảnh báo phía trên để biết lý do.</p>
        )
      ) : (
        <p className="muted-text">
          Chưa ghi tệp. Nếu máy chủ không có LibreOffice hoặc Word, API vẫn ghi Markdown + DOCX và báo cảnh
          báo cho PDF.
        </p>
      )}
    </section>
  );
}
