import { useEffect, useState } from 'react';
import { Icon } from '../../components/icon';
import { MathText } from '../../components/math-text';
import {
  isSafePreviewImageUrl,
  type QuestionPreviewImageData,
} from './question-preview-types';

/**
 * Renders a question or option illustration with a safe fallback when a
 * short-lived signed URL expires, fails to load, or uses a blocked scheme.
 */
export function QuestionPreviewImage({
  image,
  initialFailed = false,
  onRetry,
}: {
  image: QuestionPreviewImageData;
  initialFailed?: boolean;
  onRetry?: () => void;
}) {
  const urlAllowed = isSafePreviewImageUrl(image.src);
  const [failed, setFailed] = useState(initialFailed || !urlAllowed);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    setFailed(initialFailed || !urlAllowed);
    setRetryCount(0);
  }, [image.src, initialFailed, urlAllowed]);

  if (failed || !urlAllowed) {
    return (
      <figure
        className="exam-figure question-image-fallback"
        role="group"
        aria-label={image.alt}
        data-image-fallback="true"
      >
        <div className="question-image-fallback-body" role="status">
          <span className="question-image-fallback-icon" aria-hidden="true">
            <Icon name="alert" size={20} />
          </span>
          <div className="stack-tight">
            <strong>Không tải được ảnh minh họa</strong>
            <p className="muted small">Mô tả ảnh: {image.alt}</p>
            <p className="muted small">
              {urlAllowed
                ? 'Liên kết ảnh có thể đã hết hạn hoặc bị gián đoạn mạng. Thử tải lại hoặc kiểm tra tệp ảnh.'
                : 'Đường dẫn ảnh không hợp lệ và đã bị chặn vì lý do an toàn.'}
            </p>
          </div>
        </div>
        {urlAllowed && (
          <button
            type="button"
            className="button small"
            onClick={() => {
              setRetryCount((count) => count + 1);
              setFailed(false);
              onRetry?.();
            }}
          >
            <Icon name="refresh" size={16} />
            <span>Thử tải lại ảnh</span>
          </button>
        )}
        {image.caption && (
          <figcaption className="muted small">
            <MathText text={image.caption} />
          </figcaption>
        )}
      </figure>
    );
  }

  return (
    <figure className="exam-figure">
      <img
        key={`${image.src}-${retryCount}`}
        src={image.src}
        alt={image.alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
      {image.caption && (
        <figcaption className="muted small">
          <MathText text={image.caption} />
        </figcaption>
      )}
    </figure>
  );
}
