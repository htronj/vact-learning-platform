import { Icon } from '../components/icon';

export function OfflineStatusBanner({
  online,
  justReconnected = false,
  checking = false,
  checkFailed = false,
  focusMode = false,
  onRetry,
  onReload,
  onDismissReconnected,
}: {
  online: boolean;
  justReconnected?: boolean;
  checking?: boolean;
  checkFailed?: boolean;
  focusMode?: boolean;
  onRetry?: () => void;
  onReload?: () => void;
  onDismissReconnected?: () => void;
}) {
  if (!online) {
    return (
      <section
        className="pwa-banner pwa-banner-offline"
        role="status"
        aria-live="polite"
        data-pwa-offline-banner="true"
      >
        <div className="pwa-banner-lead">
          <span className="pwa-banner-icon" aria-hidden="true">
            <Icon name="wifiOff" size={20} />
          </span>
          <div className="pwa-banner-copy">
            <strong>Đang mất kết nối mạng</strong>
            <p>
              {focusMode
                ? 'Khung phòng thi vẫn đang mở. Các thay đổi cần đồng bộ với máy chủ khi có mạng trở lại — giữ nguyên trang để không mất thao tác.'
                : 'Khung giao diện V-ACT vẫn khả dụng. Bài học, đề thi, tài liệu riêng tư và báo cáo luôn lấy trực tiếp từ máy chủ và không lưu trong bộ nhớ đệm.'}
            </p>
            {checkFailed && (
              <p className="pwa-banner-hint">
                Vẫn chưa kết nối được tới máy chủ. Kiểm tra Wi-Fi hoặc dữ liệu di
                động rồi thử lại.
              </p>
            )}
          </div>
        </div>
        <div className="pwa-banner-actions">
          <button
            type="button"
            className="button"
            disabled={checking}
            onClick={onRetry}
          >
            <Icon name="refresh" size={16} />
            <span>{checking ? 'Đang kiểm tra…' : 'Thử kết nối lại'}</span>
          </button>
        </div>
      </section>
    );
  }

  if (justReconnected) {
    return (
      <section
        className="pwa-banner pwa-banner-online"
        role="status"
        aria-live="polite"
        data-pwa-online-banner="true"
      >
        <div className="pwa-banner-lead">
          <span className="pwa-banner-icon" aria-hidden="true">
            <Icon name="check" size={18} />
          </span>
          <div className="pwa-banner-copy">
            <strong>Đã khôi phục kết nối mạng</strong>
            <p>
              {focusMode
                ? 'Bạn có thể tiếp tục làm bài trên trang hiện tại.'
                : 'Bạn có thể tiếp tục tải bài học, dữ liệu và đồng bộ bài làm.'}
            </p>
          </div>
        </div>
        <div className="pwa-banner-actions">
          {onReload && !focusMode && (
            <button type="button" className="button" onClick={onReload}>
              <Icon name="refresh" size={16} />
              <span>Tải lại dữ liệu</span>
            </button>
          )}
          {onDismissReconnected && (
            <button
              type="button"
              className="icon-button"
              aria-label="Đóng thông báo đã kết nối lại"
              onClick={onDismissReconnected}
            >
              <Icon name="x" size={18} />
            </button>
          )}
        </div>
      </section>
    );
  }

  return null;
}

export function OfflineFallbackPanel({
  title = 'Không thể tải nội dung khi mất mạng',
  onReload,
  homeHref = '/',
}: {
  title?: string;
  onReload?: () => void;
  homeHref?: string;
}) {
  return (
    <section
      className="card stack pwa-offline-panel"
      role="alert"
      data-pwa-offline-panel="true"
    >
      <div className="pwa-banner-lead">
        <span className="pwa-banner-icon" aria-hidden="true">
          <Icon name="wifiOff" size={22} />
        </span>
        <div className="stack-tight">
          <h2>{title}</h2>
          <p className="muted">
            Để bảo vệ dữ liệu học tập và đề thi, V-ACT chỉ lưu khung giao diện
            công khai trong bộ nhớ đệm. Hãy kết nối lại mạng để mở trang hoặc tải
            dữ liệu từ máy chủ.
          </p>
        </div>
      </div>
      <div className="row pwa-banner-actions">
        <button
          type="button"
          className="button primary"
          onClick={onReload ?? (() => window.location.reload())}
        >
          <Icon name="refresh" size={16} />
          <span>Thử tải lại</span>
        </button>
        <a className="button" href={homeHref}>
          Về trang chủ
        </a>
      </div>
    </section>
  );
}
