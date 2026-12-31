import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { StudentDashboardResponse } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as accessTokenModule from '../auth/access-token';
import type { AppOutletContext } from '../../layouts/app-layout';
import {
  DashboardRequestError,
  fetchStudentDashboard,
  studentDashboardQueryOptions,
} from '../analytics/dashboard-api';
import { HomePage, StudentDashboardView } from './home-page';

const baseFullData: StudentDashboardResponse = {
  hasData: true,
  latestScore: {
    attemptId: '00000000-0000-4000-8000-000000432001',
    examId: '00000000-0000-4000-8000-000000432101',
    examTitle: 'Đề thi thử V-ACT 02',
    rawScore: 820,
    maxScore: 1200,
    submittedAt: '2026-12-30T08:00:00.000Z',
    finalizedAt: '2026-12-30T08:00:00.000Z',
  },
  highestScore: {
    attemptId: '00000000-0000-4000-8000-000000432002',
    examId: '00000000-0000-4000-8000-000000432102',
    examTitle: 'Đề thi thử V-ACT 01',
    rawScore: 860,
    maxScore: 1200,
    submittedAt: '2026-12-28T08:00:00.000Z',
    finalizedAt: '2026-12-28T08:00:00.000Z',
  },
  summary: {
    totalPracticedQuestions: 56,
    totalCorrect: 41,
    totalWrong: 15,
    totalBlank: 4,
    overallAccuracy: 73.21,
    streakDays: 5,
    totalStudySeconds: 3600,
  },
  settings: {
    targetScore: 950,
    examDate: '2027-01-10',
    dailyStudyMinutes: 45,
  },
  inProgressAttempt: {
    attemptId: '00000000-0000-4000-8000-000000432003',
    examId: '00000000-0000-4000-8000-000000432103',
    examTitle: 'Đề thi thử V-ACT 03',
    mode: 'EXAM',
    startedAt: '2026-12-31T07:00:00.000Z',
    expiresAt: '2026-12-31T09:30:00.000Z',
    answeredCount: 73,
    totalQuestions: 120,
  },
  subjects: [
    {
      subjectId: '00000000-0000-4000-8000-000000432201',
      code: 'vi',
      name: 'Tiếng Việt',
      totalAnswered: 20,
      totalCorrect: 16,
      totalWrong: 4,
      totalBlank: 0,
      accuracy: 80,
    },
    {
      subjectId: '00000000-0000-4000-8000-000000432202',
      code: 'en',
      name: 'Tiếng Anh',
      totalAnswered: 16,
      totalCorrect: 11,
      totalWrong: 5,
      totalBlank: 1,
      accuracy: 68.75,
    },
    {
      subjectId: '00000000-0000-4000-8000-000000432203',
      code: 'math',
      name: 'Toán',
      totalAnswered: 20,
      totalCorrect: 14,
      totalWrong: 6,
      totalBlank: 2,
      accuracy: 70,
    },
    {
      subjectId: '00000000-0000-4000-8000-000000432204',
      code: 'sci',
      name: 'Tư duy khoa học',
      totalAnswered: 0,
      totalCorrect: 0,
      totalWrong: 0,
      totalBlank: 1,
      accuracy: null,
    },
  ],
  strongTopics: [
    {
      topicId: '00000000-0000-4000-8000-000000432301',
      topicName: 'Đọc hiểu văn bản',
      subjectCode: 'vi',
      masteryScore: 84,
      attemptsCount: 4,
    },
  ],
  weakTopics: [
    {
      topicId: '00000000-0000-4000-8000-000000432302',
      topicName: 'Hình học không gian',
      subjectCode: 'math',
      masteryScore: 42,
      attemptsCount: 3,
    },
  ],
  recentActivity: [
    {
      attemptId: '00000000-0000-4000-8000-000000432004',
      examId: '00000000-0000-4000-8000-000000432104',
      examTitle: 'Đề đang khóa điểm',
      mode: 'EXAM',
      status: 'GRADED',
      startedAt: '2026-12-31T06:00:00.000Z',
      submittedAt: '2026-12-31T07:00:00.000Z',
      rawScore: null,
      maxScore: 1200,
    },
    {
      attemptId: '00000000-0000-4000-8000-000000432001',
      examId: '00000000-0000-4000-8000-000000432101',
      examTitle: 'Đề thi thử V-ACT 02',
      mode: 'EXAM',
      status: 'GRADED',
      startedAt: '2026-12-30T06:00:00.000Z',
      submittedAt: '2026-12-30T08:00:00.000Z',
      rawScore: 820,
      maxScore: 1200,
    },
  ],
  serverNow: '2026-12-31T08:00:00.000Z',
};

function renderDashboard(data: StudentDashboardResponse, name?: string) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <StudentDashboardView accountName={name} data={data} />
    </MemoryRouter>,
  );
}

describe('StudentDashboardView (T043.2–T043.5)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders full stat cards, 4 subjects, strong/weak topics, in-progress hero, countdown, and Sprint 7 empty tasks', () => {
    const html = renderDashboard(baseFullData, 'An');

    expect(html).toContain('Chào An');
    expect(html).toContain('5 ngày liên tiếp');
    expect(html).toContain('Còn 10 ngày');
    expect(html).toContain('10/01/2027');
    expect(html).toContain('Đề thi thử V-ACT 03');
    expect(html).toContain('73/120 câu');
    expect(html).toContain('Còn 1 giờ 30 phút');
    expect(html).toContain('820');
    expect(html).toContain('1.200');
    expect(html).toContain('Cao nhất: 860');
    expect(html).toContain('820 / 950 điểm');
    expect(html).toContain('56');
    expect(html).toContain('73,21%');
    expect(html).toContain('Tiếng Việt');
    expect(html).toContain('Tiếng Anh');
    expect(html).toContain('Toán');
    expect(html).toContain('Tư duy khoa học');
    expect(html).toContain('Chưa đủ dữ liệu');
    expect(html).toContain('Đọc hiểu văn bản');
    expect(html).toContain('84%');
    expect(html).toContain('Hình học không gian');
    expect(html).toContain('42%');
    expect(html).toContain('Chờ công bố điểm');
    expect(html).toContain('Sprint 7');
    expect(html).toContain('<time dateTime="2026-12-31T07:00:00.000Z">');
    expect(html).not.toContain('<strong>0 / 1.200 điểm</strong>');
  });

  it('routes SUBMITTED recent activity to /exam/:id, renders expired hero countdown, and caps recent activity at 5', () => {
    const submittedId = '00000000-0000-4000-8000-000000432099';
    const html = renderDashboard({
      ...baseFullData,
      inProgressAttempt: {
        ...baseFullData.inProgressAttempt!,
        expiresAt: '2026-12-31T07:59:00.000Z',
      },
      recentActivity: [
        {
          attemptId: submittedId,
          examId: null,
          examTitle: 'Bài mới nộp',
          mode: 'EXAM',
          status: 'SUBMITTED',
          startedAt: '2026-12-31T07:00:00.000Z',
          submittedAt: '2026-12-31T07:55:00.000Z',
          rawScore: null,
          maxScore: 1200,
        },
        ...Array.from({ length: 6 }, (_, index) => ({
          attemptId: `00000000-0000-4000-8000-0000004321${String(index).padStart(2, '0')}`,
          examId: null,
          examTitle: `Lượt cũ ${index + 1}`,
          mode: 'TOPIC_PRACTICE' as const,
          status: 'GRADED' as const,
          startedAt: '2026-12-20T07:00:00.000Z',
          submittedAt: '2026-12-20T07:30:00.000Z',
          rawScore: 10,
          maxScore: 20,
        })),
      ],
    });

    expect(html).toContain('Đã hết giờ');
    expect(html).toContain(`href="/exam/${submittedId}"`);
    expect(html).not.toContain(`href="/exam/${submittedId}/review"`);
    expect(html).toContain('Đang chấm');
    expect(html).toContain('Xem lượt làm');
    expect(html).toContain('Lượt cũ 4');
    expect(html).not.toContain('Lượt cũ 5');
  });

  it('distinguishes auth loading (undefined) from guest (null) in HomePage', () => {
    const renderWithAccount = (account: AppOutletContext['account']) => {
      const client = new QueryClient();
      const context: AppOutletContext = {
        account,
        dark: false,
        toggleTheme: () => undefined,
      };
      return renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route element={<Outlet context={context} />}>
                <Route index element={<HomePage />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
    };

    const loadingHtml = renderWithAccount(undefined);
    expect(loadingHtml).toContain('role="status"');
    expect(loadingHtml).toContain('Đang kiểm tra phiên đăng nhập');
    expect(loadingHtml).not.toContain('href="/login"');

    const guestHtml = renderWithAccount(null);
    expect(guestHtml).toContain('href="/login"');
    expect(guestHtml).toContain('Sẵn sàng chinh phục kỳ thi ĐGNL V-ACT');
  });

  it('binds expectedUserId to readAccessToken in studentDashboardQueryOptions', async () => {
    const tokenSpy = vi
      .spyOn(accessTokenModule, 'readAccessToken')
      .mockResolvedValueOnce('tok-user-1');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json(baseFullData),
    );

    const options = studentDashboardQueryOptions('user-1');
    const queryFn = options.queryFn;
    expect(queryFn).toBeDefined();
    await (queryFn as (ctx: { signal: AbortSignal }) => Promise<unknown>)({
      signal: new AbortController().signal,
    });
    expect(tokenSpy).toHaveBeenCalledWith('user-1');
  });

  it('handles missing in-progress attempt, unset settings, null accuracy, and empty topic lists', () => {
    const html = renderDashboard({
      ...baseFullData,
      inProgressAttempt: null,
      latestScore: null,
      highestScore: null,
      settings: {
        targetScore: null,
        examDate: null,
        dailyStudyMinutes: null,
      },
      summary: {
        ...baseFullData.summary,
        totalPracticedQuestions: 0,
        totalCorrect: 0,
        totalWrong: 0,
        totalBlank: 3,
        overallAccuracy: null,
      },
      strongTopics: [],
      weakTopics: [],
    });

    expect(html).toContain('Không có đề đang làm dở');
    expect(html).toContain('Chưa đặt ngày thi');
    expect(html).toContain('Chưa đặt mục tiêu điểm');
    expect(html).toContain('Chưa có điểm đã công bố để hiển thị.');
    expect(html).toContain('Chưa đủ dữ liệu');
    expect(html).toContain('Chưa đủ dữ liệu đánh giá chuyên đề mạnh.');
    expect(html).toContain('Sprint 7');
  });

  it('renders onboarding empty state for a new student with hasData = false (T043.5)', () => {
    const html = renderDashboard(
      {
        hasData: false,
        latestScore: null,
        highestScore: null,
        summary: {
          totalPracticedQuestions: 0,
          totalCorrect: 0,
          totalWrong: 0,
          totalBlank: 0,
          overallAccuracy: null,
          streakDays: 0,
          totalStudySeconds: 0,
        },
        settings: {
          targetScore: null,
          examDate: null,
          dailyStudyMinutes: null,
        },
        inProgressAttempt: null,
        subjects: baseFullData.subjects.map((s) => ({
          ...s,
          totalAnswered: 0,
          totalCorrect: 0,
          totalWrong: 0,
          totalBlank: 0,
          accuracy: null,
        })),
        strongTopics: [],
        weakTopics: [],
        recentActivity: [],
        serverNow: '2026-12-31T08:00:00.000Z',
      },
      'Bình',
    );

    expect(html).toContain('Chào Bình');
    expect(html).toContain('Chưa có dữ liệu học tập');
    expect(html).toContain('Làm bài đầu vào để xác định lộ trình ôn tập');
    expect(html).toContain('3 bước bắt đầu nhanh');
    expect(html).toContain('Sprint 7');
  });

  it('fetches dashboard with no-store cache and fails closed on unauthorized, forbidden, or malformed response', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json(baseFullData));

    const data = await fetchStudentDashboard(
      new AbortController().signal,
      async () => 'tok-123',
    );
    expect(data.hasData).toBe(true);
    expect(fetchSpy).toHaveBeenCalledWith('/api/v1/analytics/dashboard', {
      headers: { Authorization: 'Bearer tok-123' },
      cache: 'no-store',
      signal: expect.any(AbortSignal),
    });

    await expect(
      fetchStudentDashboard(
        new AbortController().signal,
        async () => undefined,
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof DashboardRequestError && err.kind === 'unauthorized',
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(null, { status: 403 }),
    );
    await expect(
      fetchStudentDashboard(
        new AbortController().signal,
        async () => 'tok-123',
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof DashboardRequestError && err.kind === 'forbidden',
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({ ...baseFullData, correct_option_id: 'leak' }),
    );
    await expect(
      fetchStudentDashboard(
        new AbortController().signal,
        async () => 'tok-123',
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof DashboardRequestError && err.kind === 'unavailable',
    );
  });
});
