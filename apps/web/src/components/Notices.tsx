import { IconAlert, IconCheck, IconInfo } from './Icons.js';

type BannerTone = 'warn' | 'danger' | 'info' | 'good';

export function Banner({
  tone,
  title,
  children,
  id,
}: {
  tone: BannerTone;
  title: string;
  children?: React.ReactNode;
  id?: string;
}): React.ReactElement {
  const Icon = tone === 'warn' || tone === 'danger' ? IconAlert : tone === 'good' ? IconCheck : IconInfo;
  return (
    <section className={`banner banner--${tone}`} id={id}>
      <Icon className="banner__icon" size={18} />
      <div className="banner__content">
        <p className="banner__title">{title}</p>
        {children ? <div className="banner__body">{children}</div> : null}
      </div>
    </section>
  );
}

/**
 * Cảnh báo trung thực: hiển thị khi API báo mock (health) hoặc khi chính
 * phản hồi /agent có `mode: "mock"`. Không bao giờ gọi kết quả mock là "AI".
 */
export function MockBanner({ mode }: { mode: 'live' | 'mock' }): React.ReactElement | null {
  if (mode === 'live') return null;
  return (
    <Banner tone="warn" title="Chế độ mock — không có lệnh gọi AI nào được thực hiện">
      <p>
        Kết quả bên dưới do <strong>bộ máy tất định</strong> của CareerPilot tạo ra: máy chỉ chọn, bỏ và sắp
        xếp lại nội dung có sẵn trong CV bạn dán, không gọi DeepSeek API. Không nội dung nào được bịa thêm,
        nhưng đây không phải là bản do mô hình ngôn ngữ soạn.
      </p>
    </Banner>
  );
}

export function WarningList({ warnings }: { warnings: string[] }): React.ReactElement | null {
  if (warnings.length === 0) return null;
  return (
    <Banner tone="warn" title={`Cần lưu ý (${warnings.length})`}>
      <ul className="banner__list">
        {warnings.map((warning, index) => (
          <li key={`${index}-${warning.slice(0, 16)}`}>{warning}</li>
        ))}
      </ul>
    </Banner>
  );
}

export function ErrorNotice({
  error,
  onDismiss,
}: {
  error: { title: string; message: string; detail?: string };
  onDismiss: () => void;
}): React.ReactElement {
  return (
    <div className="banner banner--danger" role="alert">
      <IconAlert className="banner__icon" size={18} />
      <div className="banner__content">
        <p className="banner__title">{error.title}</p>
        <div className="banner__body">
          <p>{error.message}</p>
          {error.detail ? <p className="banner__detail">{error.detail}</p> : null}
        </div>
      </div>
      <button type="button" className="banner__dismiss" onClick={onDismiss}>
        Đóng
      </button>
    </div>
  );
}
