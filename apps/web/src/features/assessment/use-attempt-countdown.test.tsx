import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCountdownState,
  computeRemainingMsFromServer,
  createAttemptCountdownController,
  formatCountdownTime,
  useAttemptCountdown,
} from './use-attempt-countdown';

const SERVER_NOW = '2026-12-30T08:00:00.000Z';
const EXPIRES_AT = '2026-12-30T08:45:00.000Z';

function CountdownProbe({
  serverNow,
  expiresAt,
}: {
  serverNow: string;
  expiresAt: string | null;
}) {
  const countdown = useAttemptCountdown({ serverNow, expiresAt });
  return (
    <span
      data-formatted={countdown.formattedTime}
      data-timed={String(countdown.isTimed)}
      data-expired={String(countdown.isExpired)}
    >
      {countdown.formattedTime}
    </span>
  );
}

describe('T034.2 useAttemptCountdown helpers', () => {
  it('computes server-authoritative remaining time and fails closed on invalid inputs', () => {
    expect(
      computeRemainingMsFromServer({
        serverNow: SERVER_NOW,
        expiresAt: EXPIRES_AT,
        elapsedMs: 0,
      }),
    ).toBe(45 * 60 * 1000);
    expect(
      computeRemainingMsFromServer({
        serverNow: SERVER_NOW,
        expiresAt: EXPIRES_AT,
        elapsedMs: 12_500,
      }),
    ).toBe(45 * 60 * 1000 - 12_500);
    expect(
      computeRemainingMsFromServer({
        serverNow: SERVER_NOW,
        expiresAt: EXPIRES_AT,
        elapsedMs: -5_000,
      }),
    ).toBe(45 * 60 * 1000);
    expect(
      computeRemainingMsFromServer({
        serverNow: SERVER_NOW,
        expiresAt: EXPIRES_AT,
        elapsedMs: Number.NaN,
      }),
    ).toBe(45 * 60 * 1000);
    expect(
      computeRemainingMsFromServer({
        serverNow: SERVER_NOW,
        expiresAt: EXPIRES_AT,
        elapsedMs: Infinity,
      }),
    ).toBe(0);
    expect(
      computeRemainingMsFromServer({
        serverNow: SERVER_NOW,
        expiresAt: '2026-12-30T07:59:00.000Z',
        elapsedMs: 0,
      }),
    ).toBe(0);
    expect(
      computeRemainingMsFromServer({
        serverNow: SERVER_NOW,
        expiresAt: null,
        elapsedMs: 1000,
      }),
    ).toBeNull();
    expect(
      computeRemainingMsFromServer({
        serverNow: 'bad-date',
        expiresAt: EXPIRES_AT,
        elapsedMs: 0,
      }),
    ).toBe(0);
    expect(
      computeRemainingMsFromServer({
        serverNow: SERVER_NOW,
        expiresAt: 'bad-date',
        elapsedMs: 0,
      }),
    ).toBe(0);
  });

  it('formats boundaries, invalid numbers, full mock, and untimed values consistently', () => {
    expect(formatCountdownTime(150 * 60 * 1000)).toBe('150:00');
    expect(formatCountdownTime(45 * 60 * 1000)).toBe('45:00');
    expect(formatCountdownTime(5 * 60 * 1000)).toBe('05:00');
    expect(formatCountdownTime(59_001)).toBe('01:00');
    expect(formatCountdownTime(1_001)).toBe('00:02');
    expect(formatCountdownTime(1_000)).toBe('00:01');
    expect(formatCountdownTime(1)).toBe('00:01');
    expect(formatCountdownTime(0)).toBe('00:00');
    expect(formatCountdownTime(-100)).toBe('00:00');
    expect(formatCountdownTime(Number.NaN)).toBe('00:00');
    expect(formatCountdownTime(null)).toBe('Không giới hạn');

    expect(buildCountdownState(-500)).toEqual({
      remainingMs: 0,
      remainingSeconds: 0,
      formattedTime: '00:00',
      isTimed: true,
      isExpired: true,
    });
    expect(buildCountdownState(Number.NaN).isExpired).toBe(true);
  });
});

describe('T034.2 createAttemptCountdownController & hook', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts down monotonically, ignores wall-clock/backward jumps, and keeps anchor on setTickMs', () => {
    vi.useFakeTimers();
    let monoMs = 1_000;

    // Client OS clock is 30 minutes fast.
    vi.setSystemTime(new Date('2026-12-30T08:30:00.000Z'));

    const controller = createAttemptCountdownController({
      serverNow: SERVER_NOW,
      expiresAt: EXPIRES_AT,
      tickMs: Number.NaN, // must sanitize to default 250ms, never 0ms loop
      getMonotonicNow: () => monoMs,
    });
    controller.start();
    // Duplicate start() must be a no-op and not reset anchorMonoMs.
    monoMs += 10_000;
    controller.start();
    vi.advanceTimersByTime(250);
    expect(controller.getState().formattedTime).toBe('44:50');

    // Backward jump on clock source must not raise remainingMs (high-water mark).
    monoMs = 2_000;
    vi.setSystemTime(new Date('2026-12-30T07:30:00.000Z'));
    vi.advanceTimersByTime(250);
    expect(controller.getState().remainingMs).toBe(45 * 60 * 1000 - 10_000);

    // Changing tickMs restarts interval without resetting elapsed time.
    controller.setTickMs(100);
    monoMs = 15_000;
    vi.advanceTimersByTime(100);
    expect(controller.getState().remainingMs).toBe(45 * 60 * 1000 - 14_000);
    expect(controller.getState().formattedTime).toBe('44:46');

    // Advance past expiry -> clamps strictly to 0 and clears interval.
    monoMs += 60 * 60 * 1000;
    vi.advanceTimersByTime(100);
    expect(controller.getState()).toEqual({
      remainingMs: 0,
      remainingSeconds: 0,
      formattedTime: '00:00',
      isTimed: true,
      isExpired: true,
    });
    expect(vi.getTimerCount()).toBe(0);

    controller.dispose();
  });

  it('re-anchors safely inside onChange on expiry (extension) and when changing expiresAt/null', () => {
    vi.useFakeTimers();
    let monoMs = 500;
    let extended = false;
    const states: string[] = [];

    const controller = createAttemptCountdownController({
      serverNow: SERVER_NOW,
      expiresAt: '2026-12-30T08:00:02.000Z',
      tickMs: 250,
      getMonotonicNow: () => monoMs,
      onChange: (next) => {
        states.push(next.formattedTime);
        if (next.isExpired && !extended) {
          extended = true;
          // Extending exam inside onChange must keep the new interval alive.
          controller.reanchor(
            '2026-12-30T08:00:02.000Z',
            '2026-12-30T08:05:02.000Z',
          );
        }
      },
    });
    controller.start();

    monoMs += 2_000;
    vi.advanceTimersByTime(250);
    expect(extended).toBe(true);
    expect(controller.getState().formattedTime).toBe('05:00');
    expect(vi.getTimerCount()).toBe(1);

    // Re-anchoring to untimed clears the active timer.
    controller.reanchor(SERVER_NOW, null);
    expect(controller.getState().isTimed).toBe(false);
    expect(vi.getTimerCount()).toBe(0);

    // Disposing suppresses subsequent tick() emissions.
    const countBefore = states.length;
    controller.dispose();
    controller.tick();
    expect(states.length).toBe(countBefore);
  });

  it('starts no interval for untimed or already-expired attempts and renders SSR accurately', () => {
    vi.useFakeTimers();
    const untimed = createAttemptCountdownController({
      serverNow: SERVER_NOW,
      expiresAt: null,
    });
    untimed.start();
    expect(vi.getTimerCount()).toBe(0);
    untimed.dispose();

    const expired = createAttemptCountdownController({
      serverNow: '2026-12-30T08:46:00.000Z',
      expiresAt: EXPIRES_AT,
    });
    expired.start();
    expect(expired.getState().isExpired).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expired.dispose();

    const timedHtml = renderToStaticMarkup(
      <CountdownProbe serverNow={SERVER_NOW} expiresAt={EXPIRES_AT} />,
    );
    expect(timedHtml).toContain('data-formatted="45:00"');
    expect(timedHtml).toContain('data-timed="true"');
    expect(timedHtml).toContain('data-expired="false"');

    const untimedHtml = renderToStaticMarkup(
      <CountdownProbe serverNow={SERVER_NOW} expiresAt={null} />,
    );
    expect(untimedHtml).toContain('data-formatted="Không giới hạn"');
    expect(untimedHtml).toContain('data-timed="false"');
  });
});
