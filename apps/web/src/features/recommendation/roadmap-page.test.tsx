import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { StudentStudyPlanResponse } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppOutletContext } from '../../layouts/app-layout';
import {
  computeVietnamCountdownDays,
  RoadmapPage,
  StudentRoadmapView,
} from './roadmap-page';
import {
  fetchMyStudyPlan,
  generateMyStudyPlan,
  studentStudyPlanQueryKey,
  studentStudyPlanQueryOptions,
  StudyPlanRequestError,
} from './study-plan-api';

const samplePlanData: StudentStudyPlanResponse = {
  plan: {
    id: '00000000-0000-4000-8000-000000494001',
    title: 'Lộ trình 7 ngày hướng tới 950 điểm',
    startDate: '2026-12-31',
    endDate: '2027-01-06',
    status: 'active',
    algorithmVersion: 'v1.0.0',
    generatedAt: '2026-12-31T08:00:00.000Z',
    items: [
      {
        id: '00000000-0000-4000-8000-000000494102',
        topicId: '00000000-0000-4000-8000-000000494201',
        topicName: 'Hình học không gian',
        subjectCode: 'math',
        lessonId: null,
        lessonTitle: null,
        taskType: 'practice',
        scheduledDate: '2027-01-01',
        targetQuestions: 10,
        reason: 'Luyện tập trọng tâm sau bước lý thuyết để tăng độ chính xác.',
        status: 'in_progress',
      },
      {
        id: '00000000-0000-4000-8000-000000494101',
        topicId: '00000000-0000-4000-8000-000000494201',
        topicName: 'Hình học không gian',
        subjectCode: 'math',
        lessonId: '00000000-0000-4000-8000-000000494301',
        lessonTitle: 'Khối đa diện đều',
        taskType: 'theory',
        scheduledDate: '2026-12-31',
        targetQuestions: 0,
        reason: 'Điểm ưu tiên 78,5 (nắm vững 30%, đã 7 ngày chưa ôn).',
        status: 'completed',
      },
      {
        id: '00000000-0000-4000-8000-000000494103',
        topicId: '00000000-0000-4000-8000-000000494202',
        topicName: 'Đọc hiểu',
        subjectCode: 'unknown_subject',
        lessonId: null,
        lessonTitle: null,
        taskType: 'review',
        scheduledDate: '2027-01-02',
        targetQuestions: 8,
        reason: 'Tổng hợp lỗi sai gần đây.',
        status: 'skipped',
      },
      {
        id: '00000000-0000-4000-8000-000000494104',
        topicId: '00000000-0000-4000-8000-000000494201',
        topicName: 'Hình học không gian',
        subjectCode: 'math',
        lessonId: null,
        lessonTitle: null,
        taskType: 'retest',
        scheduledDate: '2027-01-03',
        targetQuestions: 10,
        reason: 'Kiểm tra lại tiến bộ.',
        status: 'pending',
      },
    ],
  },
  recommendations: [
    'priority',
    'normal',
    'maintain',
    'diagnostic',
    'normal',
    'maintain',
    'priority',
  ].map((recommendationType, idx) => ({
    id: `00000000-0000-4000-8000-00000049440${idx + 1}`,
    topicId: `00000000-0000-4000-8000-00000049450${idx + 1}`,
    topicName: `Chuyên đề ${idx + 1}`,
    subjectCode: idx === 0 ? 'math' : 'vi',
    recommendationType: recommendationType as
      'priority' | 'normal' | 'maintain' | 'diagnostic',
    priorityScore: recommendationType === 'diagnostic' ? null : 78.5 - idx,
    reason: `Lý do khuyến nghị ${idx + 1}`,
    status: 'active' as const,
    algorithmVersion: 'v1.0.0',
    createdAt: '2026-12-31T08:00:00.000Z',
  })),
  settings: {
    targetScore: 950,
    examDate: '2027-01-10',
    dailyStudyMinutes: 45,
    timeZone: 'Asia/Ho_Chi_Minh',
  },
  serverNow: '2026-12-31T08:00:00.000Z',
};

function renderPage(
  account: AppOutletContext['account'],
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }),
) {
  const context: AppOutletContext = {
    account,
    dark: false,
    toggleTheme: () => undefined,
  };
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/roadmap']}>
        <Routes>
          <Route element={<Outlet context={context} />}>
            <Route path="/roadmap" element={<RoadmapPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('T049.4 RoadmapPage and study plan client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders milestones, goals, sorted daily tasks, reasons, accessible links, and capped recommendations', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <StudentRoadmapView
          data={samplePlanData}
          onGenerate={() => undefined}
          generateSucceeded
        />
      </MemoryRouter>,
    );

    expect(html).toContain('Lộ trình của tôi');
    expect(html).toContain('950 điểm');
    expect(html).toContain('còn 10 ngày');
    expect(html).toContain('45 phút/ngày');
    expect(html).toContain('1/4 nhiệm vụ');
    expect(html).toContain('31/12/2026');
    expect(html).toContain('06/01/2027');
    expect(html.indexOf('Ngày 1 · 31/12/2026')).toBeLessThan(
      html.indexOf('Ngày 2 · 01/01/2027'),
    );
    expect(html).toContain('Lý thuyết');
    expect(html).toContain('Luyện câu');
    expect(html).toContain('Tổng hợp');
    expect(html).toContain('Kiểm tra lại');
    expect(html).toContain('Đang làm');
    expect(html).toContain('Bỏ qua');
    expect(html).toContain('Mở bài học');
    expect(html).toContain(
      'aria-label="Mở bài học Khối đa diện đều – Hình học không gian"',
    );
    expect(html).toContain('aria-label="Mở chuyên đề Hình học không gian"');
    expect(html).toContain('href="/learn"');
    expect(html).toContain('Ưu tiên cao');
    expect(html).toContain('Cần ôn tập');
    expect(html).toContain('Duy trì');
    expect(html).toContain('Chẩn đoán');
    expect(html).toContain('78,5/100');
    expect(html).toContain('Top 6 chuyên đề');
    expect(html).not.toContain('Chuyên đề 7');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('Đã cập nhật lộ trình học tập 7 ngày mới nhất.');
  });

  it('computes Vietnam timezone countdown for today, past, and midnight UTC boundary', () => {
    expect(
      computeVietnamCountdownDays('2027-01-01', '2026-12-31T18:00:00.000Z'),
    ).toBe(0);
    expect(
      computeVietnamCountdownDays(
        '2027-01-01',
        '2026-12-31T18:00:00.000Z',
        ' America/Los_Angeles ',
      ),
    ).toBe(1);
    expect(
      computeVietnamCountdownDays(
        '2027-01-01',
        '2026-12-31T18:00:00.000Z',
        'Invalid/Zone',
      ),
    ).toBe(0);
    expect(
      computeVietnamCountdownDays('2026-12-30', '2026-12-31T08:00:00.000Z'),
    ).toBe(-1);

    const todayHtml = renderToStaticMarkup(
      <MemoryRouter>
        <StudentRoadmapView
          data={{
            plan: null,
            recommendations: [],
            settings: {
              targetScore: null,
              examDate: '2027-01-01',
              dailyStudyMinutes: null,
              timeZone: 'Asia/Ho_Chi_Minh',
            },
            serverNow: '2026-12-31T18:00:00.000Z',
          }}
        />
      </MemoryRouter>,
    );
    expect(todayHtml).toContain('(hôm nay)');

    const pastHtml = renderToStaticMarkup(
      <MemoryRouter>
        <StudentRoadmapView
          data={{
            plan: null,
            recommendations: [],
            settings: {
              targetScore: null,
              examDate: '2026-12-20',
              dailyStudyMinutes: null,
              timeZone: 'Asia/Ho_Chi_Minh',
            },
            serverNow: '2026-12-31T08:00:00.000Z',
          }}
          isGenerating
          generateFailure="unauthorized"
          onGenerate={() => undefined}
        />
      </MemoryRouter>,
    );
    expect(pastHtml).toContain('(đã qua)');
    expect(pastHtml).toContain('aria-busy="true"');
    expect(pastHtml).toContain('disabled=""');
    expect(pastHtml).toContain('Phiên đăng nhập đã hết hạn');
    expect(pastHtml).toContain('/login');
  });

  it('renders clear empty state when plan exists with zero items and handles RoadmapPage states', () => {
    const emptyItemsHtml = renderToStaticMarkup(
      <MemoryRouter>
        <StudentRoadmapView
          data={{
            ...samplePlanData,
            plan: { ...samplePlanData.plan!, items: [] },
          }}
          onGenerate={() => undefined}
          generateFailure="unavailable"
        />
      </MemoryRouter>,
    );
    expect(emptyItemsHtml).toContain('Chưa có nhiệm vụ trong lộ trình');
    expect(emptyItemsHtml).toContain('role="alert"');

    expect(renderPage(undefined)).toContain('Đang kiểm tra phiên đăng nhập');
    const guestHtml = renderPage(null);
    expect(guestHtml).toContain('Đăng nhập');
    expect(guestHtml).toContain('/login');

    const account = {
      userId: 'u-494',
      name: 'HS Test',
      roles: ['Student' as const],
      profileStatus: 'success' as const,
      retryProfile: () => undefined,
    };
    const pendingHtml = renderPage(account);
    expect(pendingHtml).toContain('Đang tải lộ trình học tập');

    const loadedClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    loadedClient.setQueryData(
      studentStudyPlanQueryKey('u-494'),
      samplePlanData,
    );
    const loadedHtml = renderPage(account, loadedClient);
    expect(loadedHtml).toContain('Lộ trình 7 ngày hướng tới 950 điểm');
  });

  it('configures fail-closed query options and validates fetch/generate strictly', async () => {
    const opts = studentStudyPlanQueryOptions('u-1');
    expect(opts.queryKey).toEqual(['student-study-plan', 'u-1']);
    expect(opts.refetchOnMount).toBe('always');
    const retryFn = opts.retry as (count: number, error: unknown) => boolean;
    expect(retryFn(0, new StudyPlanRequestError('unavailable'))).toBe(true);
    expect(retryFn(1, new StudyPlanRequestError('unavailable'))).toBe(false);
    expect(retryFn(0, new StudyPlanRequestError('unauthorized'))).toBe(false);
    expect(retryFn(0, new StudyPlanRequestError('forbidden'))).toBe(false);

    const anonOpts = studentStudyPlanQueryOptions(undefined);
    await expect(
      (anonOpts.queryFn as (ctx: { signal: AbortSignal }) => Promise<unknown>)({
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ kind: 'unauthorized' });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(samplePlanData), { status: 200 }),
      );
    const loaded = await fetchMyStudyPlan(
      new AbortController().signal,
      async () => 'tok-1',
    );
    expect(loaded.plan?.id).toBe(samplePlanData.plan?.id);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/study-plan',
      expect.objectContaining({
        cache: 'no-store',
        headers: { Authorization: 'Bearer tok-1' },
      }),
    );

    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify(samplePlanData), { status: 200 }),
    );
    await generateMyStudyPlan(async () => 'tok-2', '2026-12-31');
    expect(fetchSpy).toHaveBeenLastCalledWith(
      '/api/v1/study-plan/generate',
      expect.objectContaining({
        method: 'POST',
        cache: 'no-store',
        headers: {
          Authorization: 'Bearer tok-2',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ startDate: '2026-12-31' }),
      }),
    );

    fetchSpy.mockResolvedValueOnce(new Response('{}', { status: 403 }));
    await expect(
      generateMyStudyPlan(async () => 'tok-2'),
    ).rejects.toMatchObject({
      name: 'StudyPlanRequestError',
      kind: 'forbidden',
    });

    fetchSpy.mockResolvedValueOnce(new Response('{}', { status: 401 }));
    await expect(
      fetchMyStudyPlan(new AbortController().signal, async () => 'tok-2'),
    ).rejects.toMatchObject({ kind: 'unauthorized' });

    fetchSpy.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    await expect(
      fetchMyStudyPlan(new AbortController().signal, async () => 'tok-2'),
    ).rejects.toMatchObject({ kind: 'unavailable' });

    fetchSpy.mockResolvedValueOnce(new Response('{bad', { status: 200 }));
    await expect(
      fetchMyStudyPlan(new AbortController().signal, async () => 'tok-2'),
    ).rejects.toMatchObject({ kind: 'unavailable' });
  });
});
