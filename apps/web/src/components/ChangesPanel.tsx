import type { CvChange } from '../api/types.js';
import { changeKindLabel } from '../lib/format.js';

export default function ChangesPanel({ changes }: { changes: CvChange[] }): React.ReactElement | null {
  if (changes.length === 0) return null;

  return (
    <section className="panel" aria-labelledby="changes-heading">
      <header className="panel__header">
        <div>
          <h2 id="changes-heading" className="panel__title">
            Vì sao CV đổi thứ tự
          </h2>
          <p className="panel__subtitle">
            Mỗi thay đổi đều truy nguyên được về một dòng trong CV gốc — đây là bằng chứng kiểm toán, không
            phải lời quảng cáo.
          </p>
        </div>
        <span className="badge badge--neutral">{changes.length} thay đổi</span>
      </header>

      <ol className="changes">
        {changes.map((change, index) => (
          <li key={`${change.kind ?? 'change'}-${index}`} className="changes__item">
            <div className="changes__head">
              <span className="changes__index" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className="badge badge--primary">{changeKindLabel(change.kind)}</span>
              {change.where ? <span className="changes__where">{change.where}</span> : null}
            </div>
            <p className="changes__why">{change.why ?? 'Không có giải thích từ bộ máy.'}</p>
            {change.evidence ? (
              <blockquote className="changes__evidence">
                <span className="changes__evidence-label">Dẫn chứng từ CV gốc</span>
                {change.evidence}
              </blockquote>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
