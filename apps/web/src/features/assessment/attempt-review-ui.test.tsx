import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type {
  AttemptReviewResponse,
  ListAttemptsResponse,
  SubmitAttemptResponse,
} from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../app/app-routes';
import { fetchAttemptHistory, fetchAttemptReview } from './attempt-api';
import { AttemptHistoryView } from './attempt-history-page';
import { AttemptReviewView } from './attempt-review-page';
import { ExamSubmittedSummary } from './exam-submit-dialog';
import { getExamProgress } from './exam-state';
import { sampleExamAttempt } from './sample-exam';

const attemptId = '00000000-0000-4000-8000-000000393001';
const inProgressId = '00000000-0000-4000-8000-000000393003';
const examId = '00000000-0000-4000-8000-000000310001';
const versionId = '00000000-0000-4000-8000-000000310101';
const aq1Id = '00000000-0000-4000-8000-000000393101';
const aq2Id = '00000000-0000-4000-8000-000000393102';
const aq3Id = '00000000-0000-4000-8000-000000393103';
const groupVersionId = '00000000-0000-4000-8000-000000393301';
const opt1a = '00000000-0000-4000-8000-000000393201';
const opt1b = '00000000-0000-4000-8000-000000393202';
const requestId = '00000000-0000-4000-8000-000000393999';

function makeHistoryResponse(): ListAttemptsResponse {
  return {
    items: [
      {
        attemptId,
        examId,
        examTitle: 'Đề mẫu V-ACT 01',
        examVersionId: versionId,
        mode: 'EXAM',
        status: 'GRADED',
        startedAt: '2026-12-31T08:00:00.000Z',
        expiresAt: '2026-12-31T08:45:00.000Z',
        submittedAt: '2026-12-31T08:30:00.000Z',
        finalizedAt: '2026-12-31T08:30:00.000Z',
        questionCount: 36,
        rawScore: 100,
        maxScore: 360,
        correctCount: 10,
        wrongCount: 6,
        blankCount: 20,
        revision: 2,
      },
      {
        attemptId: '00000000-0000-4000-8000-000000393002',
        examId,
        examTitle: 'Đề chờ công bố',
        examVersionId: versionId,
        mode: 'EXAM',
        status: 'GRADED',
        startedAt: '2026-12-30T08:00:00.000Z',
        expiresAt: '2026-12-30T08:45:00.000Z',
        submittedAt: '2026-12-30T08:30:00.000Z',
        finalizedAt: '2026-12-30T08:30:00.000Z',
        questionCount: 36,
        rawScore: null,
        maxScore: 360,
        correctCount: null,
        wrongCount: null,
        blankCount: null,
        revision: 2,
      },
      {
        attemptId: inProgressId,
        examId,
        examTitle: 'Đề đang làm dở',
        examVersionId: versionId,
        mode: 'EXAM',
        status: 'IN_PROGRESS',
        startedAt: '2026-12-31T09:00:00.000Z',
        expiresAt: '2026-12-31T09:45:00.000Z',
        submittedAt: null,
        finalizedAt: null,
        questionCount: 36,
        rawScore: null,
        maxScore: 360,
        correctCount: null,
        wrongCount: null,
        blankCount: null,
        revision: 0,
      },
    ],
    total: 12,
    limit: 10,
    offset: 0,
  };
}

function makeBaseReview(
  overrides: Partial<AttemptReviewResponse> = {},
): AttemptReviewResponse {
  return {
    attemptId,
    examId,
    examTitle: 'Đề mẫu V-ACT 01',
    examVersionId: versionId,
    mode: 'EXAM',
    status: 'GRADED',
    startedAt: '2026-12-31T08:00:00.000Z',
    expiresAt: '2026-12-31T08:45:00.000Z',
    submittedAt: '2026-12-31T08:30:00.000Z',
    finalizedAt: '2026-12-31T08:30:00.000Z',
    serverNow: '2026-12-31T09:00:00.000Z',
    maxScore: 30,
    questionCount: 3,
    scoreReleased: true,
    feedbackReleased: true,
    scoreReleaseAt: null,
    feedbackReleaseAt: null,
    revision: 2,
    rawScore: 10,
    correctCount: 1,
    wrongCount: 1,
    blankCount: 1,
    questions: [
      {
        attemptQuestionId: aq1Id,
        sortOrder: 1,
        points: 10,
        subjectCode: 'math',
        subjectName: 'Toán học',
        content: 'Tính 1 + 1',
        difficulty: 'easy',
        estimatedSeconds: 60,
        groupVersionId,
        groupTitle: 'Ngữ liệu chung 01',
        groupContent: 'Đoạn văn mẫu cho câu 1.',
        options: [
          { id: opt1a, content: '2' },
          { id: opt1b, content: '3' },
        ],
        selectedOptionId: opt1a,
        isMarked: false,
        timeSpentSeconds: 15,
        answeredAt: '2026-12-31T08:05:00.000Z',
        correctOptionId: opt1a,
        isCorrect: true,
        awardedPoints: 10,
        explanation: 'Vì 1 + 1 = 2.',
        hint: 'Cộng hai số nguyên.',
      },
      {
        attemptQuestionId: aq2Id,
        sortOrder: 2,
        points: 10,
        subjectCode: 'math',
        subjectName: 'Toán học',
        content: 'Tính 2 + 2',
        difficulty: 'easy',
        estimatedSeconds: 60,
        groupVersionId: null,
        groupTitle: null,
        groupContent: null,
        options: [
          { id: opt1a, content: '4' },
          { id: opt1b, content: '5' },
        ],
        selectedOptionId: opt1b,
        isMarked: true,
        timeSpentSeconds: 20,
        answeredAt: '2026-12-31T08:06:00.000Z',
        correctOptionId: opt1a,
        isCorrect: false,
        awardedPoints: 0,
        explanation: 'Vì 2 + 2 = 4.',
        hint: null,
      },
      {
        attemptQuestionId: aq3Id,
        sortOrder: 3,
        points: 10,
        subjectCode: 'math',
        subjectName: 'Toán học',
        content: 'Tính 3 + 3',
        difficulty: 'easy',
        estimatedSeconds: 60,
        groupVersionId: null,
        groupTitle: null,
        groupContent: null,
        options: [
          { id: opt1a, content: '6' },
          { id: opt1b, content: '7' },
        ],
        selectedOptionId: null,
        isMarked: false,
        timeSpentSeconds: 0,
        answeredAt: null,
        correctOptionId: opt1a,
        isCorrect: false,
        awardedPoints: 0,
        explanation: 'Vì 3 + 3 = 6.',
        hint: null,
      },
    ],
    ...overrides,
  };
}

function makeUnreleasedQuestions() {
  return [
    {
      attemptQuestionId: aq1Id,
      sortOrder: 1,
      points: 10,
      subjectCode: 'math',
      subjectName: 'Toán học',
      content: 'Tính 1 + 1',
      difficulty: 'easy',
      estimatedSeconds: 60,
      groupVersionId,
      groupTitle: 'Ngữ liệu chung 01',
      groupContent: 'Đoạn văn mẫu cho câu 1.',
      options: [
        { id: opt1a, content: '2' },
        { id: opt1b, content: '3' },
      ],
      selectedOptionId: opt1a,
      isMarked: false,
      timeSpentSeconds: 15,
      answeredAt: '2026-12-31T08:05:00.000Z',
    },
  ];
}

describe('T039.3 attempt history and Review Mode UI', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches history and review with no-store caching and maps errors fail-closed', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const history = makeHistoryResponse();
    fetchMock.mockResolvedValueOnce(Response.json(history));

    const controller = new AbortController();
    const gotHistory = await fetchAttemptHistory(
      { limit: 10, offset: 0, status: 'GRADED' },
      controller.signal,
      async () => 'jwt',
    );
    expect(gotHistory).toEqual(history);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/attempts?limit=10&offset=0&status=GRADED',
      expect.objectContaining({ cache: 'no-store' }),
    );

    fetchMock.mockResolvedValueOnce(
      Response.json(
        {
          title: 'Chưa chốt',
          status: 409,
          code: 'ATTEMPT_NOT_FINALIZED',
          requestId,
        },
        { status: 409 },
      ),
    );
    await expect(
      fetchAttemptReview(attemptId, controller.signal, async () => 'jwt'),
    ).rejects.toMatchObject({ kind: 'not-finalized' });

    for (const [status, expectedKind] of [
      [401, 'unauthorized'],
      [403, 'forbidden'],
      [404, 'not-found'],
      [503, 'unavailable'],
    ] as const) {
      fetchMock.mockResolvedValueOnce(new Response(null, { status }));
      await expect(
        fetchAttemptReview(attemptId, controller.signal, async () => 'jwt'),
      ).rejects.toMatchObject({ kind: expectedKind });
    }

    // Fail closed if server returns leaked feedback keys while feedbackReleased=false.
    fetchMock.mockResolvedValueOnce(
      Response.json(makeBaseReview({ feedbackReleased: false })),
    );
    await expect(
      fetchAttemptReview(attemptId, controller.signal, async () => 'jwt'),
    ).rejects.toMatchObject({ kind: 'unavailable' });
  });

  it('renders AttemptHistoryView with scores, deferred notice, IN_PROGRESS link, pagination, and empty state', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <AttemptHistoryView
          data={makeHistoryResponse()}
          statusFilter="ALL"
          offset={0}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('Lịch sử làm bài');
    expect(html).toContain('100 / 360');
    expect(html).toContain(`/exam/${attemptId}/review`);
    expect(html).toContain(`/exam/${inProgressId}`);
    expect(html).toContain('Làm tiếp');
    expect(html).toContain('Trang trước');
    expect(html).toContain('Trang sau');
    expect(html).toContain(
      'Điểm mô phỏng sẽ hiển thị khi đến thời điểm công bố.',
    );

    const emptyHtml = renderToStaticMarkup(
      <MemoryRouter>
        <AttemptHistoryView
          data={{ items: [], total: 0, limit: 10, offset: 0 }}
          statusFilter="GRADED"
          offset={0}
        />
      </MemoryRouter>,
    );
    expect(emptyHtml).toContain(
      'Chưa có lượt làm bài nào phù hợp với bộ lọc hiện tại.',
    );
  });

  it('renders AttemptReviewView with shared stimulus, EXPIRED wrong/blank distinction, score-only, and hidden states', () => {
    const releasedHtml = renderToStaticMarkup(
      <MemoryRouter>
        <AttemptReviewView
          review={makeBaseReview({ status: 'EXPIRED', submittedAt: null })}
        />
      </MemoryRouter>,
    );
    expect(releasedHtml).toContain('EXPIRED · Hết giờ');
    expect(releasedHtml).toContain('Ngữ liệu chung 01');
    expect(releasedHtml).toContain('Đoạn văn mẫu cho câu 1.');
    expect(releasedHtml).toContain('Điểm mô phỏng');
    expect(releasedHtml).toContain('10 / 30');
    expect(releasedHtml).toContain('Đã đánh dấu');
    expect(releasedHtml).toContain('Đúng · +10 điểm');
    expect(releasedHtml).toContain('Sai · 0 điểm');
    expect(releasedHtml).toContain('Bỏ trống · 0 điểm');
    expect(releasedHtml).toContain('Bạn đã bỏ trống câu hỏi này.');
    expect(releasedHtml).toContain('Vì 1 + 1 = 2.');
    expect(releasedHtml).toContain('Cộng hai số nguyên.');

    // Score-only release: scores visible, feedback & keys hidden.
    const scoreOnlyHtml = renderToStaticMarkup(
      <MemoryRouter>
        <AttemptReviewView
          review={makeBaseReview({
            feedbackReleased: false,
            feedbackReleaseAt: '2027-01-01T12:00:00.000Z',
            questionCount: 1,
            questions: makeUnreleasedQuestions(),
          })}
        />
      </MemoryRouter>,
    );
    expect(scoreOnlyHtml).toContain('10 / 30');
    expect(scoreOnlyHtml).toContain(
      'Đáp án đúng, trạng thái đúng/sai và lời giải chi tiết hiện đang được ẩn',
    );
    expect(scoreOnlyHtml).toContain('dự kiến mở lúc');
    expect(scoreOnlyHtml).not.toContain('data-correct="true"');
    expect(scoreOnlyHtml).not.toContain('Vì 1 + 1 = 2.');

    // Pre-score release: both score and feedback hidden (fallback to scoreReleaseAt).
    const hiddenReview = makeBaseReview({
      scoreReleased: false,
      feedbackReleased: false,
      scoreReleaseAt: '2027-01-01T12:00:00.000Z',
      feedbackReleaseAt: null,
      questionCount: 1,
      questions: makeUnreleasedQuestions(),
    });
    delete hiddenReview.rawScore;
    delete hiddenReview.correctCount;
    delete hiddenReview.wrongCount;
    delete hiddenReview.blankCount;

    const hiddenHtml = renderToStaticMarkup(
      <MemoryRouter>
        <AttemptReviewView review={hiddenReview} />
      </MemoryRouter>,
    );
    expect(hiddenHtml).toContain('Điểm mô phỏng chưa đến thời điểm công bố');
    expect(hiddenHtml).toContain('dự kiến mở lúc');
    expect(hiddenHtml).not.toContain('10 / 30');
    expect(hiddenHtml).not.toContain('data-correct="true"');
  });

  it('links ExamSubmittedSummary to Review Mode and registers /exam/history before /exam/:id', () => {
    const submissionResult: SubmitAttemptResponse = {
      attemptId,
      status: 'GRADED',
      rawScore: 10,
      maxScore: 30,
      correctCount: 1,
      wrongCount: 1,
      blankCount: 1,
      submittedAt: '2026-12-31T08:30:00.000Z',
      finalizedAt: '2026-12-31T08:30:00.000Z',
      serverNow: '2026-12-31T08:30:00.000Z',
      revision: 2,
      isReplay: false,
    };
    const summaryHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ExamSubmittedSummary
          attempt={{ ...sampleExamAttempt, isSample: false }}
          progress={getExamProgress(sampleExamAttempt.questions, {})}
          markedCount={0}
          submissionResult={submissionResult}
        />
      </MemoryRouter>,
    );
    expect(summaryHtml).toContain(`href="/exam/${attemptId}/review"`);
    expect(summaryHtml).toContain('Xem lại bài');

    const queryClient = new QueryClient();
    const routeHtml = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/exam/history']}>
          <AppRoutes
            useDemoPages={false}
            hasAccountOverride
            accountOverride={{
              userId: '00000000-0000-4000-8000-000000000001',
              name: 'Học sinh thử',
              roles: ['Student'],
              profileStatus: 'success',
              retryProfile: () => {},
            }}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(routeHtml).toContain('Đang tải lịch sử làm bài');
    expect(routeHtml).not.toContain('Không tìm thấy lượt làm bài');
  });
});
