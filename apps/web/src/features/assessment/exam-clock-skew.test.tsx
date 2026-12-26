import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExamRoomShell } from './exam-room-shell';
import {
  createAutoSubmitCoordinator,
  getCountdownWarningLevel,
} from './exam-timer-policy';
import { sampleExamAttempt } from './sample-exam';
import { createAttemptCountdownController } from './use-attempt-countdown';

const START_SERVER_NOW = '2026-12-30T08:00:00.000Z';
const EXPIRES_AT = '2026-12-30T08:45:00.000Z';

function renderAttempt(serverNow: string, expiresAt: string | null) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <ExamRoomShell
        attempt={{
          ...sampleExamAttempt,
          serverNow,
          expiresAt,
        }}
      />
    </MemoryRouter>,
  );
}

describe('T034.4 exam countdown immunity to system clock skew and reload', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('produces identical remaining time and warning levels under +2h, -2h, and zero OS clock skew', () => {
    const offsetsMs = [0, 2 * 60 * 60 * 1000, -2 * 60 * 60 * 1000];
    const results: Array<{
      t0: number | null;
      t10m: number | null;
      t40m: string;
      t44m: string;
      t45m: string;
    }> = [];

    for (const offsetMs of offsetsMs) {
      vi.useFakeTimers();
      let monoMs = 1_000;
      const baseWallMs = Date.parse(START_SERVER_NOW) + offsetMs;
      vi.setSystemTime(new Date(baseWallMs));

      const controller = createAttemptCountdownController({
        serverNow: START_SERVER_NOW,
        expiresAt: EXPIRES_AT,
        tickMs: 250,
        getMonotonicNow: () => monoMs,
      });
      controller.start();
      const t0 = controller.getState().remainingMs;

      // Jump OS clock abruptly by +3h mid-exam after 10 minutes elapsed.
      vi.setSystemTime(new Date(baseWallMs + 3 * 60 * 60 * 1000));
      monoMs += 10 * 60 * 1000;
      vi.advanceTimersByTime(250);
      const t10m = controller.getState().remainingMs;

      // Jump OS clock abruptly by -5h at 40m elapsed (5m remaining -> five-minutes warning).
      vi.setSystemTime(new Date(baseWallMs - 5 * 60 * 60 * 1000));
      monoMs += 30 * 60 * 1000;
      vi.advanceTimersByTime(250);
      const t40m = getCountdownWarningLevel(controller.getState().remainingMs);

      // 44m elapsed (1m remaining -> one-minute warning).
      monoMs += 4 * 60 * 1000;
      vi.advanceTimersByTime(250);
      const t44m = getCountdownWarningLevel(controller.getState().remainingMs);

      // 45m elapsed (0m remaining -> expired).
      monoMs += 60 * 1000;
      vi.advanceTimersByTime(250);
      const t45m = getCountdownWarningLevel(controller.getState().remainingMs);

      controller.dispose();
      vi.useRealTimers();
      results.push({ t0, t10m, t40m, t44m, t45m });
    }

    expect(results[0]).toEqual({
      t0: 45 * 60 * 1000,
      t10m: 35 * 60 * 1000,
      t40m: 'five-minutes',
      t44m: 'one-minute',
      t45m: 'expired',
    });
    expect(results[1]).toEqual(results[0]);
    expect(results[2]).toEqual(results[0]);
  });

  it('re-synchronizes identically on reload after shifting OS clock forward +1h or backward -3h', () => {
    const reloadServerNow = '2026-12-30T08:15:00.000Z';
    const expectedRemainingMs = 30 * 60 * 1000;

    for (const shiftMs of [60 * 60 * 1000, -3 * 60 * 60 * 1000]) {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(Date.parse(reloadServerNow) + shiftMs));

      // Fresh controller simulates full page reload reading updated serverNow.
      const reloadedController = createAttemptCountdownController({
        serverNow: reloadServerNow,
        expiresAt: EXPIRES_AT,
        tickMs: 250,
        getMonotonicNow: () => 10_000,
      });
      reloadedController.start();
      expect(reloadedController.getState().remainingMs).toBe(
        expectedRemainingMs,
      );
      expect(reloadedController.getState().formattedTime).toBe('30:00');
      expect(reloadedController.getState().isExpired).toBe(false);

      const html = renderAttempt(reloadServerNow, EXPIRES_AT);
      expect(html).toContain('30:00');
      expect(html).toContain('data-timer-warning="none"');
      expect(html).not.toContain('data-timer-banner=');

      reloadedController.dispose();
      vi.useRealTimers();
    }
  });

  it('locks immediately and triggers auto-submit once when reloading an expired attempt with OS clock rolled back -5h', () => {
    vi.useFakeTimers();
    const expiredServerNow = '2026-12-30T08:45:05.000Z';
    // Roll OS clock back 5 hours before exam even started.
    vi.setSystemTime(new Date('2026-12-30T03:45:05.000Z'));

    const coordinator = createAutoSubmitCoordinator();
    const submitSpy = vi.fn();
    const controller = createAttemptCountdownController({
      serverNow: expiredServerNow,
      expiresAt: EXPIRES_AT,
    });
    controller.start();

    expect(controller.getState().isExpired).toBe(true);
    expect(controller.getState().remainingMs).toBe(0);
    expect(controller.getState().formattedTime).toBe('00:00');
    expect(vi.getTimerCount()).toBe(0);

    expect(
      coordinator.tryTrigger(
        sampleExamAttempt.attemptId,
        controller.getState().isExpired,
        submitSpy,
      ),
    ).toBe(true);
    expect(
      coordinator.tryTrigger(sampleExamAttempt.attemptId, true, submitSpy),
    ).toBe(false);
    expect(submitSpy).toHaveBeenCalledTimes(1);

    const html = renderAttempt(expiredServerNow, EXPIRES_AT);
    expect(html).toContain('data-timer-banner="expired"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('00:00');
    expect(html).toMatch(
      /<button[^>]*class="button small exam-mark-btn"[^>]*disabled=""/,
    );
    controller.dispose();
  });

  it('keeps untimed attempts free of warnings or expiry regardless of OS clock jumps', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2035-01-01T00:00:00.000Z'));
    const controller = createAttemptCountdownController({
      serverNow: START_SERVER_NOW,
      expiresAt: null,
    });
    controller.start();
    expect(controller.getState().isTimed).toBe(false);
    expect(controller.getState().isExpired).toBe(false);
    expect(getCountdownWarningLevel(controller.getState().remainingMs)).toBe(
      'none',
    );
    expect(vi.getTimerCount()).toBe(0);
    controller.dispose();
  });
});
