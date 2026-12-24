import { Icon } from '../components/icon';

export function PwaUpdateBanner({
  visible,
  updating = false,
  focusMode = false,
  onUpdate,
  onDismiss,
}: {
  visible: boolean;
  updating?: boolean;
  focusMode?: boolean;
  onUpdate?: () => void;
  onDismiss?: () => void;
}) {
  if (!visible) return null;

  return (
    <section
      className="pwa-banner pwa-banner-update"
      role="status"
      aria-live="polite"
      data-pwa-update-banner="true"
    >
      <div className="pwa-banner-lead">
        <span className="pwa-banner-icon" aria-hidden="true">
          <Icon name="refresh" size={19} />
        </span>
        <div className="pwa-banner-copy">
          <strong>Có phiên bản V-ACT mới</strong>
          <p>
            {focusMode
              ? 'Bạn có thể hoàn thành bài thi hiện tại rồi tải lại sau để không gián đoạn quá trình làm bài.'
              : 'Bản cập nhật giao diện mới đã sẵn sàng. Tải lại để sử dụng phiên bản mới nhất.'}
          </p>
        </div>
      </div>
      <div className="pwa-banner-actions">
        <button
          type="button"
          className={focusMode ? 'button' : 'button primary'}
          disabled={updating}
          onClick={onUpdate}
        >
          <Icon name="refresh" size={16} />
          <span>{updating ? 'Đang cập nhật…' : 'Cập nhật và tải lại'}</span>
        </button>
        {onDismiss && (
          <button
            type="button"
            className="button"
            disabled={updating}
            onClick={onDismiss}
          >
            Để sau
          </button>
        )}
      </div>
    </section>
  );
}
