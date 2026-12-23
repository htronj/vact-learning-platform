import { Component, type ReactNode } from 'react';

type FallbackProps = { error: unknown; reset: () => void };

type ErrorBoundaryProps = {
  children: ReactNode;
  fallback: (props: FallbackProps) => ReactNode;
  resetKey?: unknown;
};

type ErrorBoundaryState = { failure: { error: unknown } | null };

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { failure: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { failure: { error } };
  }

  componentDidCatch() {
    console.error('UI_RENDER_FAILED');
  }

  componentDidUpdate(
    previousProps: ErrorBoundaryProps,
    previousState: ErrorBoundaryState,
  ) {
    if (
      previousState.failure &&
      !Object.is(previousProps.resetKey, this.props.resetKey)
    ) {
      this.reset();
    }
  }

  private reset = () => {
    this.setState({ failure: null });
  };

  render() {
    const { failure } = this.state;
    return failure
      ? this.props.fallback({ error: failure.error, reset: this.reset })
      : this.props.children;
  }
}

export function isChunkLoadError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;

  return (
    ('name' in error && error.name === 'ChunkLoadError') ||
    (error instanceof TypeError &&
      /dynamically imported module|Importing a module script failed|Failed to fetch|ChunkLoadError/i.test(
        error.message,
      ))
  );
}

export function SectionError({
  error,
  reset,
  title,
  offline = false,
}: FallbackProps & { title?: string; offline?: boolean }) {
  const chunkLoadFailed = isChunkLoadError(error);
  const offlineBlocked = offline && chunkLoadFailed;

  return (
    <div className="stack section-error" role="alert">
      {title && <strong>{title}</strong>}
      <p>
        {offlineBlocked
          ? 'Đang mất kết nối mạng nên không thể tải mục này. V-ACT chỉ lưu khung giao diện công khai; hãy kết nối lại mạng rồi tải lại trang.'
          : chunkLoadFailed
            ? 'Không tải được phần này. Kiểm tra kết nối rồi tải lại trang.'
            : 'Phần này gặp lỗi khi hiển thị.'}
      </p>
      <button
        type="button"
        className="button"
        onClick={chunkLoadFailed ? () => window.location.reload() : reset}
      >
        {chunkLoadFailed ? 'Tải lại trang' : 'Thử lại'}
      </button>
    </div>
  );
}
