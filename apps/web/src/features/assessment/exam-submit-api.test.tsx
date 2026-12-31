import type { SubmitAttemptResponse } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAttemptAutosaveQueue,
  type AttemptAutosaveResult,
} from './attempt-autosave-queue';
import { submitStudentAttempt } from './attempt-api';
import { ExamRoomShell } from './exam-room-shell';
import { ExamSubmitDialog, ExamSubmittedSummary } from './exam-submit-dialog';
import { getExamProgress } from './exam-state';
import { sampleExamAttempt } from './sample-exam';

const attemptId = '00000000-0000-4000-8000-000000375101';
const requestId = '00000000-0000-4000-8000-000000375999';

function makeSubmissionResult(
  overrides: Partial<SubmitAttemptResponse> = {},
): SubmitAttemptResponse {
  return {
    attemptId,
    status: 'GRADED',
    rawScore: 820,
    maxScore: 1200,
    correctCount: 82,
    wrongCount: 28,
    blankCount: 10,
    submittedAt: '2026-12-31T08:30:00.000Z',
    finalizedAt: '2026-12-31T08:30:00.000Z',
    serverNow: '2026-12-31T08:30:00.000Z',
    revision: 4,
    isReplay: false,
    ...overrides,
  };
}

describe('T037.5 submitStudentAttempt and score summary UI', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends POST /api/v1/attempts/{id}/submit with bearer token and Idempotency-Key', async () => {
    const result = makeSubmissionResult();
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json(result));

    const outcome = await submitStudentAttempt(
      attemptId,
      'idem-submit-1',
      async () => 'jwt-token',
    );
    expect(outcome).toEqual({ status: 'submitted', data: result });
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/v1/attempts/${attemptId}/submit`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer jwt-token',
          'Idempotency-Key': 'idem-submit-1',
        },
        cache: 'no-store',
      },
    );
  });

  it('maps auth, conflict, invalid 200 payload, and network failures accurately', async () => {
    expect(
      await submitStudentAttempt(attemptId, 'k', async () => undefined),
    ).toEqual({ status: 'unauthorized' });

    const fetchMock = vi.spyOn(globalThis, 'fetch');

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    expect(
      await submitStudentAttempt(attemptId, 'k', async () => 'tok'),
    ).toEqual({ status: 'unauthorized' });

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
    expect(
      await submitStudentAttempt(attemptId, 'k', async () => 'tok'),
    ).toEqual({ status: 'forbidden' });

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect(
      await submitStudentAttempt(attemptId, 'k', async () => 'tok'),
    ).toEqual({ status: 'not-found' });

    fetchMock.mockResolvedValueOnce(
      Response.json(
        {
          title: 'Conflict',
          status: 409,
          code: 'ATTEMPT_MUTATION_CONFLICT',
          requestId,
        },
        { status: 409 },
      ),
    );
    expect(
      await submitStudentAttempt(attemptId, 'k', async () => 'tok'),
    ).toEqual({ status: 'conflict', code: 'ATTEMPT_MUTATION_CONFLICT' });

    fetchMock.mockResolvedValueOnce(Response.json({ broken: true }));
    expect(
      await submitStudentAttempt(attemptId, 'k', async () => 'tok'),
    ).toEqual({ status: 'unavailable', code: 'INVALID_SUBMIT_RESPONSE' });

    fetchMock.mockResolvedValueOnce(
      Response.json({ ...makeSubmissionResult(), correctOptionId: requestId }),
    );
    expect(
      await submitStudentAttempt(attemptId, 'k', async () => 'tok'),
    ).toEqual({ status: 'unavailable', code: 'INVALID_SUBMIT_RESPONSE' });

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    expect(
      await submitStudentAttempt(attemptId, 'k', async () => 'tok'),
    ).toEqual({ status: 'unavailable', code: undefined });

    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    expect(
      await submitStudentAttempt(attemptId, 'k', async () => 'tok'),
    ).toEqual({ status: 'unavailable' });
  });

  it('renders Điểm mô phỏng scores (820 / 1200, 7 / 10, 0 / 5) and EXPIRED badge', () => {
    const progress = getExamProgress(sampleExamAttempt.questions, {});

    const mockExamHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamSubmittedSummary
          attempt={{ ...sampleExamAttempt, isSample: false }}
          progress={progress}
          markedCount={0}
          submissionResult={makeSubmissionResult()}
        />
      </MemoryRouter>,
    );
    expect(mockExamHtml).toContain('Điểm mô phỏng');
    expect(mockExamHtml).toContain('820 / 1200');
    expect(mockExamHtml).toContain('Đúng');
    expect(mockExamHtml).toContain('>82<');
    expect(mockExamHtml).toContain('Sai');
    expect(mockExamHtml).toContain('>28<');
    expect(mockExamHtml).toContain('Bỏ trống');
    expect(mockExamHtml).toContain('>10<');
    expect(mockExamHtml).not.toContain('EXPIRED');

    const practiceHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={{ ...sampleExamAttempt, isSample: false }}
          submissionResult={makeSubmissionResult({
            rawScore: 7,
            maxScore: 10,
            correctCount: 7,
            wrongCount: 2,
            blankCount: 1,
          })}
        />
      </MemoryRouter>,
    );
    expect(practiceHtml).toContain('7 / 10');

    const zeroHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamSubmittedSummary
          attempt={{ ...sampleExamAttempt, isSample: false }}
          progress={progress}
          markedCount={0}
          submissionResult={makeSubmissionResult({
            status: 'EXPIRED',
            rawScore: 0,
            maxScore: 5,
            correctCount: 0,
            wrongCount: 0,
            blankCount: 5,
          })}
        />
      </MemoryRouter>,
    );
    expect(zeroHtml).toContain('EXPIRED');
    expect(zeroHtml).toContain('Hết giờ · Đã chốt nộp bài');
    expect(zeroHtml).toContain('0 / 5');

    const deferredHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamSubmittedSummary
          attempt={{ ...sampleExamAttempt, isSample: false }}
          progress={progress}
          markedCount={0}
          submissionResult={makeSubmissionResult({
            rawScore: null,
            maxScore: 50,
            correctCount: null,
            wrongCount: null,
            blankCount: null,
          })}
        />
      </MemoryRouter>,
    );
    expect(deferredHtml).toContain(
      'Điểm mô phỏng sẽ hiển thị khi đến thời điểm công bố của bài thi.',
    );
    expect(deferredHtml).not.toContain('0 / 50');
  });

  it('keeps sample-exam fallback summary when submissionResult is omitted and shows submit error in dialog', () => {
    const progress = getExamProgress(sampleExamAttempt.questions, {});

    const sampleHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamSubmittedSummary
          attempt={sampleExamAttempt}
          progress={progress}
          markedCount={1}
        />
      </MemoryRouter>,
    );
    expect(sampleHtml).toContain('Đây là phiên đề mẫu trong phòng thi.');
    expect(sampleHtml).not.toContain('EXPIRED');

    const errorDialogHtml = renderToStaticMarkup(
      <ExamSubmitDialog
        attemptTitle="Đề thi thử"
        progress={progress}
        markedCount={0}
        unansweredOrders={[1, 2]}
        submitting
        submitError="Không thể nộp bài lúc này."
        onCancel={() => {}}
        onJumpToQuestion={() => {}}
        onConfirm={() => {}}
      />,
    );
    expect(errorDialogHtml).toContain('Không thể nộp bài lúc này.');
    expect(errorDialogHtml).toContain('role="alert"');
    expect(errorDialogHtml).toContain('Đang nộp bài…');
    expect(errorDialogHtml).toMatch(/disabled=""[^>]*>Đi tới câu chưa làm/);

    const openDialogShellHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={{ ...sampleExamAttempt, isSample: false }}
          initialConfirmSubmitOpen
          submitError="Lỗi nộp bài test"
          onRetrySubmit={() => {}}
        />
      </MemoryRouter>,
    );
    expect(openDialogShellHtml.match(/Lỗi nộp bài test/g)?.length ?? 0).toBe(1);

    const closedDialogShellHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamRoomShell
          attempt={{ ...sampleExamAttempt, isSample: false }}
          submitError="Lỗi nộp bài test"
          onRetrySubmit={() => {}}
        />
      </MemoryRouter>,
    );
    expect(closedDialogShellHtml.match(/Lỗi nộp bài test/g)?.length ?? 0).toBe(
      1,
    );
    expect(closedDialogShellHtml).toContain('Thử nộp lại');
  });

  it('flushAll drains edits queued while an earlier batch is in-flight and halts on error', async () => {
    let releaseFirst!: (result: AttemptAutosaveResult) => void;
    const sent: string[][] = [];
    const queue = createAttemptAutosaveQueue({
      attemptId,
      initialRevision: 0,
      debounceMs: 500,
      autoRetry: false,
      sendBatch: async (batch) => {
        sent.push(batch.items.map((item) => item.attemptQuestionId));
        if (sent.length === 1) {
          return new Promise<AttemptAutosaveResult>((resolve) => {
            releaseFirst = resolve;
          });
        }
        return {
          status: 'saved',
          revision: sent.length,
          serverNow: '2026-12-31T08:30:00.000Z',
        };
      },
    });

    queue.enqueue({
      attemptQuestionId: '00000000-0000-4000-8000-000000375201',
      selectedOptionId: '00000000-0000-4000-8000-000000375301',
      isMarked: false,
    });
    const drainPromise = queue.flushAll();
    await Promise.resolve();
    queue.enqueue({
      attemptQuestionId: '00000000-0000-4000-8000-000000375202',
      selectedOptionId: '00000000-0000-4000-8000-000000375302',
      isMarked: false,
    });
    releaseFirst({
      status: 'saved',
      revision: 1,
      serverNow: '2026-12-31T08:29:59.000Z',
    });

    const snapshot = await drainPromise;
    expect(sent).toEqual([
      ['00000000-0000-4000-8000-000000375201'],
      ['00000000-0000-4000-8000-000000375202'],
    ]);
    expect(snapshot.status).toBe('saved');
    expect(snapshot.pendingCount).toBe(0);
    queue.dispose();

    const failingQueue = createAttemptAutosaveQueue({
      attemptId,
      initialRevision: 0,
      debounceMs: 500,
      autoRetry: false,
      sendBatch: async () => ({
        status: 'conflict',
        code: 'ATTEMPT_REVISION_CONFLICT',
      }),
    });
    failingQueue.enqueue({
      attemptQuestionId: '00000000-0000-4000-8000-000000375203',
      selectedOptionId: '00000000-0000-4000-8000-000000375303',
      isMarked: false,
    });
    const failedSnap = await failingQueue.flushAll();
    expect(failedSnap.status).toBe('error');
    expect(failedSnap.lastErrorCode).toBe('ATTEMPT_REVISION_CONFLICT');
    expect(failedSnap.pendingCount).toBe(1);
    failingQueue.dispose();
  });
});
