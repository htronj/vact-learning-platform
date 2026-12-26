import type { StudentAttemptPayload } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AttemptRequestError,
  attemptQueryKey,
  fetchStudentAttempt,
  saveStudentAttemptAnswers,
} from './attempt-api';
import { createAttemptAutosaveQueue } from './attempt-autosave-queue';
import { hydrateAttemptPayload } from './attempt-hydration';
import { ExamRoomShell } from './exam-room-shell';

const attemptId = '00000000-0000-4000-8000-000000366001';
const aq1Id = '00000000-0000-4000-8000-000000366101';
const aq2Id = '00000000-0000-4000-8000-000000366102';
const aq3Id = '00000000-0000-4000-8000-000000366103';
const groupId = '00000000-0000-4000-8000-000000366201';
const opt1a = '00000000-0000-4000-8000-000000366301';
const opt1b = '00000000-0000-4000-8000-000000366302';
const opt2a = '00000000-0000-4000-8000-000000366401';
const opt2b = '00000000-0000-4000-8000-000000366402';

function makePayload(
  overrides: Partial<StudentAttemptPayload> = {},
): StudentAttemptPayload {
  return {
    attemptId,
    examId: '00000000-0000-4000-8000-000000310001',
    examTitle: 'Đề thi thử V-ACT 02',
    examVersionId: '00000000-0000-4000-8000-000000310101',
    mode: 'EXAM',
    status: 'IN_PROGRESS',
    startedAt: '2026-12-30T08:00:00.000Z',
    expiresAt: '2026-12-30T09:30:00.000Z',
    serverNow: '2026-12-30T08:10:00.000Z',
    maxScore: 20,
    revision: 3,
    questionCount: 2,
    questions: [
      {
        attemptQuestionId: aq2Id,
        sortOrder: 2,
        points: 10,
        subjectCode: 'MATH',
        subjectName: 'Toán học',
        content: 'Tính $2 + 2$',
        difficulty: 'EASY',
        estimatedSeconds: 45,
        groupVersionId: null,
        groupTitle: null,
        groupContent: null,
        options: [
          { id: opt2a, content: '3' },
          { id: opt2b, content: '4' },
        ],
        selectedOptionId: opt2b,
        isMarked: true,
        timeSpentSeconds: 15,
        answeredAt: '2026-12-30T08:06:00.000Z',
      },
      {
        attemptQuestionId: aq1Id,
        sortOrder: 1,
        points: 10,
        subjectCode: 'vi',
        subjectName: 'Tiếng Việt',
        content: 'Ý chính của đoạn văn?',
        difficulty: 'MEDIUM',
        estimatedSeconds: 60,
        groupVersionId: groupId,
        groupTitle: 'Đọc hiểu đoạn 1',
        groupContent: 'Nội dung đoạn đọc mẫu.',
        options: [
          { id: opt1a, content: 'Phương án A' },
          { id: opt1b, content: 'Phương án B' },
        ],
        selectedOptionId: opt1a,
        isMarked: false,
        timeSpentSeconds: 20,
        answeredAt: '2026-12-30T08:05:00.000Z',
      },
    ],
    ...overrides,
  };
}

describe('T036.6 attempt reload hydration and API client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hydrates saved answers, marked flags, stimulus groups, sections, revision, and renders checked option after reload', () => {
    const raw = makePayload();
    const originalFirstId = raw.questions[0]?.attemptQuestionId;
    const hydrated = hydrateAttemptPayload(raw);

    // Input payload must not be mutated.
    expect(raw.questions[0]?.attemptQuestionId).toBe(originalFirstId);
    expect(hydrated.initialRevision).toBe(3);
    expect(hydrated.isLocked).toBe(false);
    expect(hydrated.initialAnswers).toEqual({
      [aq1Id]: opt1a,
      [aq2Id]: opt2b,
    });
    expect(hydrated.initialMarkedIds).toEqual([aq2Id]);
    expect(hydrated.snapshot.durationMinutes).toBe(90);
    expect(hydrated.snapshot.sections).toEqual([
      { code: 'vi', name: 'Tiếng Việt', startOrder: 1, endOrder: 1 },
      { code: 'math', name: 'Toán học', startOrder: 2, endOrder: 2 },
    ]);
    expect(hydrated.snapshot.groups).toEqual([
      {
        id: groupId,
        title: 'Đọc hiểu đoạn 1',
        sectionCode: 'vi',
        questionOrders: [1],
        passage: 'Nội dung đoạn đọc mẫu.',
      },
    ]);
    expect(hydrated.snapshot.questions.map((q) => q.order)).toEqual([1, 2]);

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={hydrated.snapshot}
          answers={hydrated.initialAnswers}
          markedIds={hydrated.initialMarkedIds}
          currentOrder={1}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('Phương án A');
    expect(html).toContain('Đọc hiểu đoạn 1');

    // Locked status, practice mode, invalid dates, interleaved sections, and orphan option drop.
    const mixed = hydrateAttemptPayload(
      makePayload({
        mode: 'TOPIC_PRACTICE',
        status: 'SUBMITTED',
        startedAt: 'invalid-date',
        expiresAt: '2026-12-30T09:30:00.000Z',
        questions: [
          {
            ...raw.questions[1]!,
            selectedOptionId: '00000000-0000-4000-8000-000000999999',
          },
          raw.questions[0]!,
          {
            ...raw.questions[1]!,
            attemptQuestionId: aq3Id,
            sortOrder: 3,
            selectedOptionId: null,
            isMarked: true,
          },
        ],
      }),
    );
    expect(mixed.snapshot.mode).toBe('practice');
    expect(mixed.isLocked).toBe(true);
    expect(mixed.snapshot.durationMinutes).toBe(0);
    expect(mixed.initialAnswers).toEqual({ [aq2Id]: opt2b });
    expect(mixed.initialMarkedIds).toEqual([aq2Id, aq3Id]);
    expect(mixed.snapshot.sections).toEqual([
      { code: 'vi', name: 'Tiếng Việt', startOrder: 1, endOrder: 3 },
      { code: 'math', name: 'Toán học', startOrder: 2, endOrder: 2 },
    ]);
    expect(mixed.snapshot.groups[0]?.questionOrders).toEqual([1, 3]);
  });

  it('scopes query key by userId and fetches with Bearer + no-store, failing closed on auth/errors/malformed payloads', async () => {
    expect(attemptQueryKey(attemptId.toUpperCase(), 'user-1')).toEqual([
      'attempt',
      'user-1',
      attemptId,
    ]);
    const controller = new AbortController();
    await expect(
      fetchStudentAttempt(attemptId, controller.signal, async () => undefined),
    ).rejects.toMatchObject({ kind: 'unauthorized' });

    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock.mockResolvedValueOnce(Response.json(makePayload()));
    const loaded = await fetchStudentAttempt(
      attemptId,
      controller.signal,
      async () => 'tok-1',
    );
    expect(loaded.revision).toBe(3);
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/v1/attempts/${attemptId}`,
      expect.objectContaining({
        cache: 'no-store',
        headers: { Authorization: 'Bearer tok-1' },
      }),
    );

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(
      fetchStudentAttempt(attemptId, controller.signal, async () => 'tok-1'),
    ).rejects.toMatchObject({ kind: 'unauthorized' });

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(
      fetchStudentAttempt(attemptId, controller.signal, async () => 'tok-1'),
    ).rejects.toBeInstanceOf(AttemptRequestError);

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 400 }));
    await expect(
      fetchStudentAttempt(attemptId, controller.signal, async () => 'tok-1'),
    ).rejects.toMatchObject({ kind: 'not-found' });

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(
      fetchStudentAttempt(attemptId, controller.signal, async () => 'tok-1'),
    ).rejects.toMatchObject({ kind: 'not-found' });

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(
      fetchStudentAttempt(attemptId, controller.signal, async () => 'tok-1'),
    ).rejects.toMatchObject({ kind: 'unavailable' });

    // Strict schema rejects leaked answer_key/extra fields fail-closed as unavailable.
    fetchMock.mockResolvedValueOnce(
      Response.json({ ...makePayload(), isCorrect: true }),
    );
    await expect(
      fetchStudentAttempt(attemptId, controller.signal, async () => 'tok-1'),
    ).rejects.toMatchObject({ kind: 'unavailable' });
  });

  it('maps PUT save responses for 200, non-IN_PROGRESS, malformed 200, 409 expired/conflict, 408/429/503, and network failure', async () => {
    const batch = {
      attemptId,
      expectedRevision: 3,
      mutationId: 'mut-1',
      items: [
        { attemptQuestionId: aq1Id, selectedOptionId: opt1b, isMarked: true },
      ],
    };
    expect(
      await saveStudentAttemptAnswers(batch, async () => undefined),
    ).toEqual({
      status: 'conflict',
      code: 'UNAUTHORIZED',
    });

    const fetchMock = vi.spyOn(globalThis, 'fetch');

    fetchMock.mockResolvedValueOnce(
      Response.json({
        attemptId,
        status: 'IN_PROGRESS',
        revision: 4,
        serverNow: '2026-12-30T08:11:00.000Z',
        savedCount: 1,
        isReplay: false,
      }),
    );
    expect(await saveStudentAttemptAnswers(batch, async () => 'tok-1')).toEqual(
      {
        status: 'saved',
        revision: 4,
        serverNow: '2026-12-30T08:11:00.000Z',
      },
    );

    fetchMock.mockResolvedValueOnce(
      Response.json({
        attemptId,
        status: 'EXPIRED',
        revision: 4,
        serverNow: '2026-12-30T09:30:00.000Z',
        savedCount: 0,
        isReplay: false,
      }),
    );
    expect(
      (await saveStudentAttemptAnswers(batch, async () => 'tok-1')).status,
    ).toBe('expired');

    // Malformed 200 fails closed without endless retries.
    fetchMock.mockResolvedValueOnce(
      Response.json({
        attemptId,
        status: 'IN_PROGRESS',
        revision: 4,
        serverNow: '2026-12-30T08:11:00.000Z',
        savedCount: 1,
        isReplay: false,
        extra: 'secret',
      }),
    );
    expect(await saveStudentAttemptAnswers(batch, async () => 'tok-1')).toEqual(
      {
        status: 'conflict',
        code: 'INVALID_SAVE_RESPONSE',
      },
    );

    fetchMock.mockResolvedValueOnce(
      Response.json(
        {
          title: 'Expired',
          status: 409,
          code: 'ATTEMPT_EXPIRED',
          requestId: '00000000-0000-4000-8000-000000366901',
        },
        { status: 409 },
      ),
    );
    expect(
      (await saveStudentAttemptAnswers(batch, async () => 'tok-1')).status,
    ).toBe('expired');

    fetchMock.mockResolvedValueOnce(
      Response.json(
        {
          title: 'Conflict',
          status: 409,
          code: 'ATTEMPT_REVISION_CONFLICT',
          requestId: '00000000-0000-4000-8000-000000366902',
        },
        { status: 409 },
      ),
    );
    expect(await saveStudentAttemptAnswers(batch, async () => 'tok-1')).toEqual(
      {
        status: 'conflict',
        code: 'ATTEMPT_REVISION_CONFLICT',
      },
    );

    fetchMock.mockResolvedValueOnce(new Response('bad', { status: 409 }));
    expect(await saveStudentAttemptAnswers(batch, async () => 'tok-1')).toEqual(
      {
        status: 'conflict',
        code: 'ATTEMPT_CONFLICT',
      },
    );

    for (const status of [408, 429, 503]) {
      fetchMock.mockResolvedValueOnce(new Response(null, { status }));
      expect(
        await saveStudentAttemptAnswers(batch, async () => 'tok-1'),
      ).toEqual({ status: 'retryable_error' });
    }

    fetchMock.mockRejectedValueOnce(new TypeError('network down'));
    expect(await saveStudentAttemptAnswers(batch, async () => 'tok-1')).toEqual(
      {
        status: 'retryable_error',
      },
    );
  });

  it('discards queued local edits on resetToServerState after conflict reload', async () => {
    const sendBatch = vi.fn(async () => ({
      status: 'conflict' as const,
      code: 'ATTEMPT_REVISION_CONFLICT',
    }));
    const queue = createAttemptAutosaveQueue({
      attemptId,
      initialRevision: 1,
      debounceMs: 500,
      sendBatch,
    });
    queue.enqueue({
      attemptQuestionId: aq1Id,
      selectedOptionId: opt1b,
      isMarked: true,
    });
    await queue.flushNow();
    expect(queue.getSnapshot()).toMatchObject({
      status: 'error',
      lastErrorCode: 'ATTEMPT_REVISION_CONFLICT',
      pendingCount: 1,
    });

    queue.resetToServerState(5);
    expect(queue.getSnapshot()).toMatchObject({
      status: 'idle',
      acknowledgedRevision: 5,
      pendingCount: 0,
      lastErrorCode: null,
      retryCount: 0,
    });
    await queue.flushNow();
    expect(sendBatch).toHaveBeenCalledTimes(1);
    queue.dispose();
  });
});
