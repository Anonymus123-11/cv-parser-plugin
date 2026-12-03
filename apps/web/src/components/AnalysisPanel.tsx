import type { JdSkill } from '../api/types.js';
import type { Insight } from '../lib/insight.js';
import { formatDelta, seniorityLabel } from '../lib/format.js';
import { IconArrowRight } from './Icons.js';

function MetaItem({
  label,
  value,
}: {
  label: string;
  value: string;
}): React.ReactElement {
  return (
    <div className="meta__item">
      <dt className="meta__label">{label}</dt>
      <dd className={`meta__value${value ? '' : ' is-empty'}`}>{value || 'JD không nêu'}</dd>
    </div>
  );
}

function SkillChips({
  skills,
  tone,
  emptyText,
}: {
  skills: JdSkill[];
  tone: 'must' | 'nice';
  emptyText: string;
}): React.ReactElement {
  if (skills.length === 0) return <p className="muted-text">{emptyText}</p>;
  return (
    <ul className="chips">
      {skills.map((entry, index) => {
        const label = entry.skill || entry.canonical || '—';
        const mentions = typeof entry.mentions === 'number' ? entry.mentions : 0;
        return (
          <li key={`${label}-${index}`} className={`chip chip--${tone}`}>
            {label}
            {mentions > 1 ? <span className="chip__count">{mentions}×</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

function SkillList({
  skills,
  tone,
  emptyText,
}: {
  skills: string[];
  tone: 'good' | 'warn';
  emptyText: string;
}): React.ReactElement {
  if (skills.length === 0) return <p className="muted-text">{emptyText}</p>;
  return (
    <ul className="chips">
      {skills.map((skill, index) => (
        <li key={`${skill}-${index}`} className={`chip chip--${tone}`}>
          <span className="chip__dot" aria-hidden="true" />
          {skill}
        </li>
      ))}
    </ul>
  );
}

export default function AnalysisPanel({ insight }: { insight: Insight }): React.ReactElement {
  const { jd, score, matchedSkills, missingSkills, gaps } = insight;
  const before = score.before;
  const after = score.after;
  const deltaText = formatDelta(before, after);
  const hasScore = before !== null && after !== null;
  const improved = hasScore && (after ?? 0) > (before ?? 0);

  const locations = (jd.locations ?? []).filter(Boolean).join(' · ');
  const languages = (jd.languages ?? []).filter(Boolean).join(' · ');
  const years =
    typeof jd.yearsRequired === 'number' && jd.yearsRequired > 0 ? `${jd.yearsRequired}+ năm` : '';

  return (
    <section className="panel" aria-labelledby="analysis-heading">
      <header className="panel__header">
        <div>
          <h2 id="analysis-heading" className="panel__title">
            Hồ sơ JD và điểm ATS
          </h2>
          <p className="panel__subtitle">
            {insight.source === 'analyze'
              ? 'Kết quả từ bộ máy tất định, không gọi mô hình ngôn ngữ.'
              : 'Kết quả kèm theo lượt tạo CV và thư.'}
          </p>
        </div>
      </header>

      <dl className="meta">
        <MetaItem label="Vị trí" value={jd.role ?? ''} />
        <MetaItem label="Cấp bậc" value={seniorityLabel(jd.seniority)} />
        <MetaItem label="Kinh nghiệm" value={years} />
        <MetaItem label="Công ty" value={jd.company ?? ''} />
        <MetaItem label="Địa điểm" value={locations} />
        <MetaItem label="Ngoại ngữ" value={languages} />
      </dl>

      <div className="score" aria-labelledby="score-heading">
        <div className="score__head">
          <h3 id="score-heading" className="subheading">
            Điểm khớp từ khoá ATS
          </h3>
          <span className={`score__delta${improved ? ' is-up' : ''}`}>
            {hasScore ? `${deltaText} điểm` : 'chưa có'}
          </span>
        </div>

        {hasScore ? (
          <>
            <div
              className="score__track"
              role="img"
              aria-label={`Điểm trước ${before} trên 100, sau ${after} trên 100, chênh lệch ${deltaText} điểm`}
            >
              <div className="score__fill score__fill--after" style={{ width: `${after}%` }} />
              <div className="score__fill score__fill--before" style={{ width: `${before}%` }} />
            </div>
            <div className="score__values">
              <span className="score__value">
                <span className="score__num score__num--before">{before}</span>
                <span className="score__label">Trước</span>
              </span>
              <IconArrowRight className="score__arrow" size={16} />
              <span className="score__value">
                <span className="score__num score__num--after">{after}</span>
                <span className="score__label">Sau</span>
              </span>
              <span className="score__scale">thang 100 · thanh đậm = trước, phần nhạt = phần tăng thêm</span>
            </div>
          </>
        ) : (
          <p className="muted-text">Chưa có điểm — hãy chạy phân tích.</p>
        )}
      </div>

      <div className="split">
        <div className="split__col">
          <h3 className="subheading">Kỹ năng JD bắt buộc</h3>
          <SkillChips
            skills={jd.mustHave ?? []}
            tone="must"
            emptyText="JD không nêu kỹ năng bắt buộc rõ ràng."
          />
        </div>
        <div className="split__col">
          <h3 className="subheading">Kỹ năng JD ưu tiên</h3>
          <SkillChips
            skills={jd.niceToHave ?? []}
            tone="nice"
            emptyText="JD không có phần ưu tiên riêng."
          />
        </div>
      </div>

      <div className="split">
        <div className="split__col">
          <h3 className="subheading">
            Kỹ năng CV đã khớp <span className="subheading__count">{matchedSkills.length}</span>
          </h3>
          <SkillList skills={matchedSkills} tone="good" emptyText="Chưa tìm thấy kỹ năng trùng khớp." />
        </div>
        <div className="split__col">
          <h3 className="subheading">
            Kỹ năng CV còn thiếu <span className="subheading__count">{missingSkills.length}</span>
          </h3>
          <SkillList
            skills={missingSkills}
            tone="warn"
            emptyText="Không thiếu kỹ năng nào JD yêu cầu."
          />
        </div>
      </div>

      {gaps.length > 0 && (
        <div className="gaps">
          <h3 className="subheading">Gap cần bạn tự bổ sung</h3>
          <p className="muted-text">
            Bộ máy không được phép thêm kỹ năng bạn chưa có — đây là phần bạn nên cân nhắc viết thêm vào CV
            nếu đúng sự thật.
          </p>
          <ul className="gaps__list">
            {gaps.map((gap, index) => (
              <li key={`${gap.skill ?? 'gap'}-${index}`} className="gaps__item">
                <span className="gaps__skill">{gap.skill ?? '—'}</span>
                {gap.where ? <span className="gaps__where">{gap.where}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
