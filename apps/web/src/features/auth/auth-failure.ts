import { isAuthError, isAuthRetryableFetchError } from '@supabase/supabase-js';

export const authFailureMessages = {
  cancelled: 'Bạn đã hủy đăng nhập bằng Google.',
  network: 'Không thể kết nối. Kiểm tra kết nối mạng rồi thử lại.',
  provider: 'Dịch vụ đăng nhập Google đang gặp sự cố. Vui lòng thử lại sau.',
  incomplete: 'Không thể hoàn tất đăng nhập. Vui lòng thử lại.',
};

export function getOAuthCallbackError(url: URL) {
  const fragment = new URLSearchParams(url.hash.slice(1));
  return (
    url.searchParams.get('error') ??
    fragment.get('error') ??
    url.searchParams.get('error_code') ??
    fragment.get('error_code')
  );
}

export function getOAuthErrorMessage(error: string) {
  return error === 'access_denied'
    ? authFailureMessages.cancelled
    : authFailureMessages.provider;
}

export function getAuthFailureMessage(
  error: unknown,
  fallback = authFailureMessages.incomplete,
) {
  if (
    !navigator.onLine ||
    (isAuthRetryableFetchError(error) && error.status === 0) ||
    error instanceof TypeError ||
    (error instanceof DOMException && error.name === 'TimeoutError')
  ) {
    return authFailureMessages.network;
  }

  if (isAuthError(error) && (error.status ?? 0) >= 500) {
    return authFailureMessages.provider;
  }

  return fallback;
}
