import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExamRoomShell } from './exam-room-shell';
import { resolveExamMarkShortcut } from './exam-state';
import {
  createAutoSubmitCoordinator,
  FIVE_MINUTES_MS,
  getCountdownWarningBanner,
  getCountdownWarningLevel,
  ONE_MINUTE_MS,
} from './exam-timer-policy';
import { sampleExamAttempt } from './sample-exam';
import { createAttemptCountdownController } from './use-attempt-countdown';

const EXPIRES_AT = '2026-12-30T08:45:00.000Z';

function renderShell(
  serverNow?: string,
  expiresAt?: string | null,
  extra: { initialConfirmSubmitOpen?: boolean } = {},
) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <ExamRoomShell
        attempt={{
          ...sampleExamAttempt,
          ...(serverNow !== undefined ? { serverNow, expiresAt } : {}),
        }}
        {...extra}
      />
    </MemoryRouter>,
  );
}

describe('T034.3 exam countdown warnings and expiry lock', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('classifies exact 5m, 1m, expired, untimed, and invalid thresholds', () => {
    expect(getCountdownWarningLevel(null)).toBe('none');
    expect(getCountdownWarningLevel(FIVE_MINUTES_MS + 1)).toBe('none');
    expect(getCountdownWarningLevel(FIVE_MINUTES_MS)).toBe('five-minutes');
    expect(getCountdownWarningLevel(ONE_MINUTE_MS + 1)).toBe('five-minutes');
    expect(getCountdownWarningLevel(ONE_MINUTE_MS)).toBe('one-minute');
    expect(getCountdownWarningLevel(1)).toBe('one-minute');
    expect(getCountdownWarningLevel(0)).toBe('expired');
    expect(getCountdownWarningLevel(-10)).toBe('expired');
    expect(getCountdownWarningLevel(Number.NaN)).toBe('expired');
    expect(getCountdownWarningLevel(Number.POSITIVE_INFINITY)).toBe('expired');
    expect(getCountdownWarningLevel(Number.NEGATIVE_INFINITY)).toBe('expired');

    expect(getCountdownWarningBanner('none')).toBeNull();
    expect(getCountdownWarningBanner('five-minutes')?.role).toBe('status');
    expect(getCountdownWarningBanner('one-minute')?.role).toBe('alert');
    expect(getCountdownWarningBanner('expired')?.role).toBe('alert');
  });

  it('transitions none -> 5m -> 1m -> expired and triggers auto-submit strictly once per attemptId', () => {
    vi.useFakeTimers();
    let monoMs = 0;
    const levels: string[] = [];
    const coordinator = createAutoSubmitCoordinator();
    const autoSubmit = vi.fn();

    const controller = createAttemptCountdownController({
      serverNow: '2026-12-30T08:39:00.000Z', // 6m remaining
      expiresAt: EXPIRES_AT,
      tickMs: 250,
      getMonotonicNow: () => monoMs,
      onChange: (state) => {
        levels.push(getCountdownWarningLevel(state.remainingMs));
        coordinator.tryTrigger('att-1', state.isExpired, () =>
          autoSubmit('att-1'),
        );
      },
    });
    controller.start();
    expect(getCountdownWarningLevel(controller.getState().remainingMs)).toBe(
      'none',
    );

    // Advance 61s -> 4m59s remaining -> five-minutes warning
    monoMs = 61_000;
    vi.advanceTimersByTime(250);
    expect(levels.at(-1)).toBe('five-minutes');
    expect(autoSubmit).not.toHaveBeenCalled();

    // Advance to 5m01s elapsed -> 59s remaining -> one-minute alert
    monoMs = 301_000;
    vi.advanceTimersByTime(250);
    expect(levels.at(-1)).toBe('one-minute');
    expect(autoSubmit).not.toHaveBeenCalled();

    // Advance past expiry -> expired -> auto-submit fires once
    monoMs = 365_000;
    vi.advanceTimersByTime(250);
    expect(levels.at(-1)).toBe('expired');
    expect(autoSubmit).toHaveBeenCalledTimes(1);
    expect(autoSubmit).toHaveBeenCalledWith('att-1');

    // Duplicate expiry calls for the same attemptId remain blocked.
    expect(
      coordinator.tryTrigger('att-1', true, () => autoSubmit('att-1')),
    ).toBe(false);
    expect(autoSubmit).toHaveBeenCalledTimes(1);

    // A different attemptId can trigger cleanly once.
    expect(
      coordinator.tryTrigger('att-2', true, () => autoSubmit('att-2')),
    ).toBe(true);
    expect(autoSubmit).toHaveBeenCalledTimes(2);
    expect(coordinator.hasTriggered('att-2')).toBe(true);

    controller.dispose();
  });

  it('renders warning banners, danger badges, and fully locked controls across states', () => {
    // Legacy/untimed snapshot stays backward compatible with no warning banner.
    const legacyHtml = renderShell();
    expect(legacyHtml).not.toContain('data-timer-banner=');
    expect(legacyHtml).toContain('data-timer-warning="none"');

    // Untimed attempt (serverNow present, expiresAt null) shows no banner and accepts timerText.
    const untimedHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={{
            ...sampleExamAttempt,
            serverNow: '2026-12-30T08:30:00.000Z',
            expiresAt: null,
          }}
          timerText="Tự do"
        />
      </MemoryRouter>,
    );
    expect(untimedHtml).not.toContain('data-timer-banner=');
    expect(untimedHtml).toContain('Tự do');

    // > 5 minutes remaining: no banner, warning badge; live countdown overrides stale timerText.
    const normalHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={{
            ...sampleExamAttempt,
            serverNow: '2026-12-30T08:30:00.000Z',
            expiresAt: EXPIRES_AT,
          }}
          timerText="99:99"
        />
      </MemoryRouter>,
    );
    expect(normalHtml).not.toContain('data-timer-banner=');
    expect(normalHtml).toContain('badge warning exam-numeric');
    expect(normalHtml).toContain('15:00');
    expect(normalHtml).not.toContain('99:99');

    // 4m59s remaining: polite status warning banner.
    const fiveMinHtml = renderShell('2026-12-30T08:40:01.000Z', EXPIRES_AT);
    expect(fiveMinHtml).toContain('data-timer-banner="five-minutes"');
    expect(fiveMinHtml).toContain('role="status"');
    expect(fiveMinHtml).toContain('feedback warning');
    expect(fiveMinHtml).toContain('Còn khoảng 5 phút làm bài');
    expect(fiveMinHtml).toContain('04:59');

    // 45s remaining: assertive danger alert banner + danger badge.
    const oneMinHtml = renderShell('2026-12-30T08:44:15.000Z', EXPIRES_AT);
    expect(oneMinHtml).toContain('data-timer-banner="one-minute"');
    expect(oneMinHtml).toContain('role="alert"');
    expect(oneMinHtml).toContain('feedback danger');
    expect(oneMinHtml).toContain('badge danger exam-numeric');
    expect(oneMinHtml).toContain('Chỉ còn khoảng 1 phút!');
    expect(oneMinHtml).toContain('00:45');

    // Expired: alert banner, submit dialog suppressed, every interactive input disabled explicitly.
    const expiredHtml = renderShell('2026-12-30T08:45:00.000Z', EXPIRES_AT, {
      initialConfirmSubmitOpen: true,
    });
    expect(expiredHtml).toContain('data-timer-banner="expired"');
    expect(expiredHtml).toContain('role="alert"');
    expect(expiredHtml).toContain('Hết giờ làm bài. Bài làm đã được khóa');
    expect(expiredHtml).toContain('00:00');
    expect(expiredHtml).not.toContain('Xác nhận nộp bài');
    expect(expiredHtml).not.toContain('Bỏ chọn');
    // Mark button disabled
    expect(expiredHtml).toMatch(
      /<button[^>]*class="button small exam-mark-btn"[^>]*disabled=""/,
    );
    // Both submit buttons (header + palette footer) disabled
    const submitMatches =
      expiredHtml.match(
        /<button[^>]*disabled=""[^>]*>Nộp bài<\/button>|<button[^>]*>Nộp bài<\/button>/g,
      ) ?? [];
    expect(submitMatches).toHaveLength(2);
    for (const btn of submitMatches) {
      expect(btn).toContain('disabled=""');
    }
    // All option radio buttons disabled
    const radioMatches =
      expiredHtml.match(/<button[^>]*role="radio"[^>]*>/g) ?? [];
    expect(radioMatches.length).toBeGreaterThanOrEqual(4);
    for (const radio of radioMatches) {
      expect(radio).toContain('disabled=""');
    }

    // Keyboard mark shortcut is blocked when locked/expired.
    expect(resolveExamMarkShortcut({ key: 'f' }, { locked: true })).toBe(false);
  });
});
