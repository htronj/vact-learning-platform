import type { StudentAnalyticsChartsResponse } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AnalyticsChartsView,
  mapQuestionChartData,
  mapScoreChartData,
} from './analytics-charts';
import {
  DashboardRequestError,
  fetchStudentAnalyticsCharts,
  studentAnalyticsChartsQueryOptions,
} from './dashboard-api';
import * as accessTokenModule from '../auth/access-token';

const sampleChartsData: StudentAnalyticsChartsResponse = {
  period: 'month',
  bucketUnit: 'day',
  rangeStart: '2026-12-02',
  rangeEnd: '2026-12-31',
  scoreSeries: [
    {
      attemptId: '00000000-0000-4000-8000-000000443001',
      examId: '00000000-0000-4000-8000-000000443101',
      examTitle: 'Đề thi thử 01',
      mode: 'EXAM',
      rawScore: 680,
      maxScore: 1200,
      recordedAt: '2026-12-10T08:00:00.000Z',
    },
    {
      attemptId: '00000000-0000-4000-8000-000000443002',
      examId: '00000000-0000-4000-8000-000000443102',
      examTitle: 'Đề thi thử 02',
      mode: 'EXAM',
      rawScore: 820,
      maxScore: 1200,
      recordedAt: '2026-12-20T08:00:00.000Z',
    },
  ],
  questionSeries: [
    {
      bucketStart: '2026-12-10',
      answeredCount: 20,
      correctCount: 14,
      wrongCount: 6,
      blankCount: 2,
    },
    {
      bucketStart: '2026-12-20',
      answeredCount: 30,
      correctCount: 24,
      wrongCount: 6,
      blankCount: 0,
    },
  ],
  serverNow: '2026-12-31T08:00:00.000Z',
};

describe('AnalyticsCharts (T044.1–T044.4)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('maps chronological score and question-count series with Vietnamese labels', () => {
    const scorePoints = mapScoreChartData(sampleChartsData);
    expect(scorePoints).toHaveLength(2);
    expect(scorePoints[0]).toMatchObject({
      label: '10/12',
      rawScore: 680,
      examTitle: 'Đề thi thử 01',
    });
    expect(scorePoints[1]).toMatchObject({
      label: '20/12',
      rawScore: 820,
      examTitle: 'Đề thi thử 02',
    });

    const dailyQuestions = mapQuestionChartData(sampleChartsData);
    expect(dailyQuestions[0]).toMatchObject({
      label: '10/12',
      answeredCount: 20,
      correctCount: 14,
      wrongCount: 6,
      blankCount: 2,
    });

    const weeklyQuestions = mapQuestionChartData({
      ...sampleChartsData,
      period: 'week',
      bucketUnit: 'week',
    });
    expect(weeklyQuestions[0].label).toBe('Tuần 10/12');
  });

  it('renders Recharts line & bar charts with Vietnamese period selector controls', () => {
    const html = renderToStaticMarkup(
      <AnalyticsChartsView period="month" data={sampleChartsData} isFetching />,
    );

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('Đang cập nhật…');
    expect(html).toContain('Biểu đồ tiến độ học tập');
    expect(html).toContain('Điểm mô phỏng qua các đề');
    expect(html).toContain('Số câu đã luyện theo ngày');
    expect(html).toContain('aria-label="Chọn khoảng thời gian biểu đồ"');
    expect(html).toContain('>Ngày<');
    expect(html).toContain('>Tuần<');
    expect(html).toContain('>Tháng<');
    expect(html).toContain('>Toàn thời gian<');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('recharts-wrapper');
  });

  it('renders clear Vietnamese empty-data messages instead of blank charts (T044.4)', () => {
    const html = renderToStaticMarkup(
      <AnalyticsChartsView
        period="day"
        data={{
          ...sampleChartsData,
          period: 'day',
          bucketUnit: 'day',
          scoreSeries: [],
          questionSeries: [],
        }}
      />,
    );

    expect(html).toContain(
      'Chưa có dữ liệu điểm đã công bố trong khoảng thời gian này để vẽ biểu đồ.',
    );
    expect(html).toContain(
      'Chưa có dữ liệu số câu đã luyện trong khoảng thời gian này để vẽ biểu đồ.',
    );
    expect(html).not.toContain('recharts-wrapper');
  });

  it('fetches charts with period query param, no-store, expectedUserId, and fails closed', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json(sampleChartsData));

    const result = await fetchStudentAnalyticsCharts(
      'week',
      new AbortController().signal,
      async () => 'tok-charts',
    );
    expect(result.scoreSeries).toHaveLength(2);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/analytics/charts?period=week',
      {
        headers: { Authorization: 'Bearer tok-charts' },
        cache: 'no-store',
        signal: expect.any(AbortSignal),
      },
    );

    const tokenSpy = vi
      .spyOn(accessTokenModule, 'readAccessToken')
      .mockResolvedValueOnce('tok-u1');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json(sampleChartsData),
    );
    const options = studentAnalyticsChartsQueryOptions('all', 'user-1');
    await (
      options.queryFn as (ctx: { signal: AbortSignal }) => Promise<unknown>
    )({ signal: new AbortController().signal });
    expect(tokenSpy).toHaveBeenCalledWith('user-1');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      Response.json({ ...sampleChartsData, is_correct: true }),
    );
    await expect(
      fetchStudentAnalyticsCharts(
        'month',
        new AbortController().signal,
        async () => 'tok-charts',
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof DashboardRequestError && err.kind === 'unavailable',
    );
  });
});
