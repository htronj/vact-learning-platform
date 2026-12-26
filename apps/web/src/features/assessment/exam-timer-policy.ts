export const FIVE_MINUTES_MS = 5 * 60 * 1000;
export const ONE_MINUTE_MS = 60 * 1000;

export type CountdownWarningLevel =
  'none' | 'five-minutes' | 'one-minute' | 'expired';

export interface CountdownWarningBanner {
  readonly role: 'status' | 'alert';
  readonly tone: 'warning' | 'danger';
  readonly text: string;
}

/**
 * Classifies remaining server-authoritative milliseconds into warning levels:
 * - `null`: untimed (`'none'`)
 * - `<= 0` or non-finite: `'expired'`
 * - `<= 60_000`: `'one-minute'`
 * - `<= 300_000`: `'five-minutes'`
 * - otherwise: `'none'`
 */
export function getCountdownWarningLevel(
  remainingMs: number | null,
): CountdownWarningLevel {
  if (remainingMs === null) return 'none';
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return 'expired';
  if (remainingMs <= ONE_MINUTE_MS) return 'one-minute';
  if (remainingMs <= FIVE_MINUTES_MS) return 'five-minutes';
  return 'none';
}

export function getCountdownWarningBanner(
  level: CountdownWarningLevel,
): CountdownWarningBanner | null {
  switch (level) {
    case 'five-minutes':
      return {
        role: 'status',
        tone: 'warning',
        text: 'Còn khoảng 5 phút làm bài. Hãy rà soát các câu đã đánh dấu.',
      };
    case 'one-minute':
      return {
        role: 'alert',
        tone: 'danger',
        text: 'Chỉ còn khoảng 1 phút! Hệ thống sẽ tự động khóa và nộp bài khi hết giờ.',
      };
    case 'expired':
      return {
        role: 'alert',
        tone: 'danger',
        text: 'Hết giờ làm bài. Bài làm đã được khóa và tự động nộp.',
      };
    case 'none':
      return null;
  }
}

/**
 * Idempotent guard ensuring expiry auto-submission runs at most once per
 * `attemptId` even across repeated timer ticks or component re-renders.
 */
export function createAutoSubmitCoordinator() {
  let triggeredAttemptId: string | null = null;

  return {
    tryTrigger: (
      attemptId: string,
      isExpired: boolean,
      onTrigger: () => void,
    ): boolean => {
      if (!isExpired || triggeredAttemptId === attemptId) {
        return false;
      }
      triggeredAttemptId = attemptId;
      onTrigger();
      return true;
    },
    hasTriggered: (attemptId: string): boolean =>
      triggeredAttemptId === attemptId,
    reset: () => {
      triggeredAttemptId = null;
    },
  };
}
