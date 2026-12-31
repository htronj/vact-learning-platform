import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { MistakeDetailResponse, MistakeListItem } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppOutletContext } from '../../layouts/app-layout';
import {
  buildMistakesListUrl,
  fetchMyMistakeDetail,
  fetchMyMistakes,
  mistakeDetailQueryKey,
  mistakeDetailQueryOptions,
  mistakesListQueryKey,
  saveMyMistakeReason,
  startMistakeReview,
} from './mistakes-api';
import {
  MistakeDetailBody,
  MistakeRowCard,
  MistakesPage,
} from './mistakes-page';

const userId1 = '00000000-0000-4000-8000-000000532001';
const userId2 = '00000000-0000-4000-8000-000000532002';
const q1 = '00000000-0000-4000-8000-000000532201';
const q2 = '00000000-0000-4000-8000-000000532202';
const qv1 = '00000000-0000-4000-8000-000000532301';
const qv2 = '00000000-0000-4000-8000-000000532302';
const subjectMath = '00000000-0000-4000-8000-000000532801';
const topicId = '00000000-0000-4000-8000-000000532101';
const optA = '00000000-0000-4000-8000-000000532401';
const optB = '00000000-0000-4000-8000-000000532402';
const nowIso = '2026-12-31T10:00:00.000Z';

const unresolvedItem: MistakeListItem = {
  questionId: q1,
  questionVersionId: qv1,
  versionNo: 1,
  contentExcerpt: 'Tìm tập xác định của hàm số y = sqrt(x - 1)',
  difficulty: 'medium',
  subjectId: subjectMath,
  subjectCode: 'math',
  subjectName: 'Toán học',
  topicId,
  topicName: 'Hàm số',
  wrongCount: 3,
  lastWrongAt: nowIso,
  resolvedAt: null,
  mistakeReason: 'Quên điều kiện xác định',
  nextReviewAt: '2027-01-01T10:00:00.000Z',
  intervalDays: 1,
  repetitionCount: 0,
  isDue: true,
};

const resolvedItem: MistakeListItem = {
  ...unresolvedItem,
  questionId: q2,
  difficulty: null,
  wrongCount: 1,
  resolvedAt: nowIso,
  mistakeReason: null,
  isDue: true,
};

const releasedDetail: MistakeDetailResponse = {
  questionId: q1,
  questionVersionId: qv1,
  versionNo: 1,
  attemptId: '00000000-0000-4000-8000-000000532901',
  attemptQuestionId: '00000000-0000-4000-8000-000000532902',
  subjectId: subjectMath,
  subjectCode: 'math',
  subjectName: 'Toán học',
  topicId,
  topicName: 'Hàm số',
  difficulty: 'medium',
  content: 'Nội dung gốc phiên bản V1',
  groupTitle: 'Ngữ liệu đọc',
  groupContent: 'Đoạn văn mẫu đi kèm câu hỏi.',
  options: [
    { id: optA, content: 'x >= 1', sortOrder: 1 },
    { id: optB, content: 'x > 1', sortOrder: 2 },
  ],
  selectedOptionId: optB,
  wrongCount: 3,
  lastWrongAt: nowIso,
  resolvedAt: null,
  mistakeReason: null,
  nextReviewAt: '2027-01-01T10:00:00.000Z',
  intervalDays: 1,
  repetitionCount: 0,
  feedbackReleased: true,
  feedbackReleaseAt: null,
  correctOptionId: optA,
  explanation: 'Biểu thức dưới căn phải >= 0 nên x >= 1.',
  hint: 'Kiểm tra dấu bằng.',
  similarQuestions: [
    {
      questionId: q2,
      questionVersionId: qv2,
      contentExcerpt: 'Câu hỏi tương tự cùng chuyên đề Hàm số',
      difficulty: 'medium',
      subjectCode: 'math',
      topicId,
      topicName: 'Hàm số',
      hasAttempted: false,
      everWrong: false,
    },
  ],
  similarNotice: 'Đã bổ sung thêm câu cùng chuyên đề ở độ khó lân cận.',
  serverNow: nowIso,
};

function makeClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

function renderWithOutlet(account: AppOutletContext['account']) {
  const client = makeClient();
  const outletContext: AppOutletContext = {
    dark: false,
    toggleTheme: () => {},
    account,
  };
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/mistakes']}>
        <Routes>
          <Route element={<Outlet context={outletContext} />}>
            <Route path="/mistakes" element={<MistakesPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('mistakes-api (T053.2, T053.3)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds exact query URL with filters and pagination', () => {
    const url = buildMistakesListUrl({
      subjectId: subjectMath,
      topicId,
      status: 'unresolved',
      minWrongCount: 2,
      sort: 'wrong_count_desc',
      limit: 10,
      offset: 20,
    });
    expect(url).toBe(
      `/api/v1/mistakes?subjectId=${subjectMath}&topicId=${topicId}&status=unresolved&minWrongCount=2&sort=wrong_count_desc&limit=10&offset=20`,
    );
  });

  it('scopes query keys by userId for cross-account isolation', () => {
    const filters = {
      status: 'all' as const,
      minWrongCount: 1,
      sort: 'last_wrong_desc' as const,
      limit: 10,
      offset: 0,
    };
    expect(mistakesListQueryKey(userId1, filters)).not.toEqual(
      mistakesListQueryKey(userId2, filters),
    );
    expect(mistakeDetailQueryKey(userId1, q1)).not.toEqual(
      mistakeDetailQueryKey(userId2, q1),
    );
  });

  it('fails closed without access token and forwards Bearer token with no-store', async () => {
    const controller = new AbortController();
    await expect(
      fetchMyMistakes(
        {
          status: 'all',
          minWrongCount: 1,
          sort: 'last_wrong_desc',
          limit: 10,
          offset: 0,
        },
        controller.signal,
        async () => undefined,
      ),
    ).rejects.toMatchObject({
      kind: 'unauthorized',
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({
        items: [unresolvedItem],
        total: 1,
        limit: 10,
        offset: 0,
        serverNow: nowIso,
      }),
    );

    const data = await fetchMyMistakes(
      {
        status: 'unresolved',
        minWrongCount: 2,
        sort: 'wrong_count_desc',
        limit: 10,
        offset: 0,
      },
      controller.signal,
      async () => 'tok-123',
    );
    expect(data.total).toBe(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/mistakes?status=unresolved&minWrongCount=2&sort=wrong_count_desc&limit=10&offset=0',
      expect.objectContaining({
        cache: 'no-store',
        headers: { Authorization: 'Bearer tok-123' },
      }),
    );
  });

  it('maps 404 on detail and saves/clears student-selected reason', async () => {
    const controller = new AbortController();
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(
        Response.json({ questionId: q1, mistakeReason: 'Tính toán nhầm' }),
      )
      .mockResolvedValueOnce(
        Response.json({ questionId: q1, mistakeReason: null }),
      );

    await expect(
      fetchMyMistakeDetail(q1, controller.signal, async () => 'tok'),
    ).rejects.toMatchObject({
      kind: 'not_found',
    });

    expect(
      await saveMyMistakeReason(q1, 'Tính toán nhầm', async () => 'tok'),
    ).toEqual({ questionId: q1, mistakeReason: 'Tính toán nhầm' });

    expect(await saveMyMistakeReason(q1, null, async () => 'tok')).toEqual({
      questionId: q1,
      mistakeReason: null,
    });
  });

  it('starts a MISTAKE_REVIEW attempt with Idempotency-Key and no-store (T054.2)', async () => {
    const attemptId = '00000000-0000-4000-8000-000000542901';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json(
        {
          attemptId,
          mode: 'MISTAKE_REVIEW',
          status: 'IN_PROGRESS',
          examVersionId: null,
          questionCount: 2,
          maxScore: 2,
          serverNow: nowIso,
          isReplay: false,
        },
        { status: 201 },
      ),
    );

    const created = await startMistakeReview(
      [q1, q2],
      'idem-ui-1',
      async () => 'tok-ui',
    );
    expect(created.attemptId).toBe(attemptId);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/mistakes/review-attempts',
      expect.objectContaining({
        method: 'POST',
        cache: 'no-store',
        headers: {
          Authorization: 'Bearer tok-ui',
          'Content-Type': 'application/json',
          'Idempotency-Key': 'idem-ui-1',
        },
        body: JSON.stringify({ questionIds: [q1, q2] }),
      }),
    );
  });
});

describe('MistakesPage UI rendering (T053.2, T053.3)', () => {
  it('shows checking state when account is undefined and sign-in prompt when logged out', () => {
    expect(renderWithOutlet(undefined)).toContain(
      'Đang kiểm tra phiên đăng nhập…',
    );
    const signedOutHtml = renderWithOutlet(null);
    expect(signedOutHtml).toContain('Đăng nhập');
    expect(signedOutHtml).toContain('href="/login"');
  });

  it('renders unresolved and resolved cards with topic, wrong count, null difficulty label, and saved reason', () => {
    const html = renderToStaticMarkup(
      <div>
        <MistakeRowCard item={unresolvedItem} onOpen={() => {}} />
        <MistakeRowCard item={resolvedItem} onOpen={() => {}} />
      </div>,
    );
    expect(html).toContain('Hàm số');
    expect(html).toContain('Sai 3 lần');
    expect(html).toContain('Cần ôn');
    expect(html).toContain('Quên điều kiện xác định');
    expect(html).toContain('Đã khắc phục');
    expect(html).toContain('Đến hạn ôn');
    expect(html).toContain('Chưa phân mức');
  });

  it('renders pinned V1 detail with passage, answer/explanation when released, presets, and similar questions', () => {
    const client = makeClient();
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MistakeDetailBody
          userId={userId1}
          detail={releasedDetail}
          onReasonUpdated={() => {}}
          activeUserIdRef={{ current: userId1 }}
        />
      </QueryClientProvider>,
    );
    expect(html).toContain('Phiên bản v1');
    expect(html).toContain('Nội dung gốc phiên bản V1');
    expect(html).toContain('Ngữ liệu đọc');
    expect(html).toContain('Đáp án đúng');
    expect(html).toContain('Bạn đã chọn');
    expect(html).toContain('Biểu thức dưới căn phải &gt;= 0 nên x &gt;= 1.');
    expect(html).toContain('Kiểm tra dấu bằng.');
    expect(html).toContain('Hệ thống không tự kết luận nguyên nhân sai');
    expect(html).toContain('Đọc nhầm đề');
    expect(html).toContain('Câu hỏi tương tự cùng chuyên đề Hàm số');
    expect(html).toContain(
      'Đã bổ sung thêm câu cùng chuyên đề ở độ khó lân cận.',
    );
    // Ensure reason input is never auto-filled when mistakeReason is null.
    expect(html).toMatch(/<textarea[^>]*><\/textarea>/);
  });

  it('suppresses answer key, explanation, and hint when feedbackReleased is false', () => {
    const client = makeClient();
    const lockedDetail: MistakeDetailResponse = {
      ...releasedDetail,
      feedbackReleased: false,
      feedbackReleaseAt: '2027-01-05T10:00:00.000Z',
      correctOptionId: undefined,
      explanation: undefined,
      hint: undefined,
    };
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MistakeDetailBody
          userId={userId1}
          detail={lockedDetail}
          onReasonUpdated={() => {}}
          activeUserIdRef={{ current: userId1 }}
        />
      </QueryClientProvider>,
    );
    expect(html).toContain('Lời giải đang tạm khóa.');
    expect(html).not.toContain('badge success">Đáp án đúng');
    expect(html).not.toContain('is-correct');
    expect(html).not.toContain('Biểu thức dưới căn phải');
    expect(html).not.toContain('Kiểm tra dấu bằng.');
  });

  it('produces unique aria-labels for same-topic/version cards, shows blank notice, and disables window-focus refetch on detail', () => {
    const siblingItem: MistakeListItem = {
      ...unresolvedItem,
      questionId: q2,
      contentExcerpt: 'Giải phương trình bậc hai x^2 - 4 = 0',
    };
    const cardsHtml = renderToStaticMarkup(
      <div>
        <MistakeRowCard item={unresolvedItem} onOpen={() => {}} />
        <MistakeRowCard item={siblingItem} onOpen={() => {}} />
      </div>,
    );
    const labels = [...cardsHtml.matchAll(/aria-label="([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(labels.length).toBe(2);
    expect(new Set(labels).size).toBe(2);

    const client = makeClient();
    const blankHtml = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MistakeDetailBody
          userId={userId1}
          detail={{ ...releasedDetail, selectedOptionId: null }}
          onReasonUpdated={() => {}}
          activeUserIdRef={{ current: userId1 }}
        />
      </QueryClientProvider>,
    );
    expect(blankHtml).toContain('Bạn đã bỏ trống câu này ở lượt đó.');

    const opts = mistakeDetailQueryOptions(userId1, q1);
    expect(opts.refetchOnWindowFocus).toBe(false);

    const selectableHtml = renderToStaticMarkup(
      <div>
        <MistakeRowCard
          item={unresolvedItem}
          selected={true}
          onToggleSelect={() => {}}
          onOpen={() => {}}
        />
      </div>,
    );
    expect(selectableHtml).toContain('type="checkbox"');
    expect(selectableHtml).toContain('checked=""');
    expect(selectableHtml).toContain('để làm lại');

    const retryBtnHtml = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MistakeDetailBody
          userId={userId1}
          detail={releasedDetail}
          onReasonUpdated={() => {}}
          onRetrySingle={() => {}}
          retrying={false}
          retryError="Không tìm thấy câu sai này hoặc kết quả chưa được công bố."
          activeUserIdRef={{ current: userId1 }}
        />
      </QueryClientProvider>,
    );
    expect(retryBtnHtml).toContain('Làm lại câu này');
    expect(retryBtnHtml).toContain(
      'Không tìm thấy câu sai này hoặc kết quả chưa được công bố.',
    );
  });
});
