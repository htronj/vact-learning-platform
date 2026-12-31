import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  AnalyticsBucketUnit,
  AnalyticsPeriod,
  StudentAnalyticsChartsResponse,
} from '@vact/contracts';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Icon } from '../../components/icon';
import {
  dashboardFailureKind,
  studentAnalyticsChartsQueryOptions,
} from './dashboard-api';

const vietnameseNumber = new Intl.NumberFormat('vi-VN');

export const ANALYTICS_PERIOD_OPTIONS: readonly {
  readonly value: AnalyticsPeriod;
  readonly label: string;
  readonly description: string;
}[] = [
  { value: 'day', label: 'Ngày', description: '7 ngày gần nhất' },
  { value: 'week', label: 'Tuần', description: '8 tuần gần nhất' },
  { value: 'month', label: 'Tháng', description: '30 ngày gần nhất' },
  {
    value: 'all',
    label: 'Toàn thời gian',
    description: 'Mọi dữ liệu đã công bố',
  },
];

export function formatShortDate(iso: string): string {
  const datePart = iso.slice(0, 10);
  const parts = datePart.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

export function formatRecordedDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return formatShortDate(iso);
  const parts = new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
  }).formatToParts(parsed);
  const day = parts.find((part) => part.type === 'day')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  if (!day || !month) return formatShortDate(iso);
  return `${day}/${month}`;
}

export function formatBucketLabel(
  bucketStart: string,
  unit: AnalyticsBucketUnit,
): string {
  const short = formatShortDate(bucketStart);
  return unit === 'week' ? `Tuần ${short}` : short;
}

export interface ScoreChartDatum {
  readonly attemptId: string;
  readonly label: string;
  readonly examTitle: string;
  readonly rawScore: number;
  readonly maxScore: number;
  readonly recordedAt: string;
}

export interface QuestionChartDatum {
  readonly bucketStart: string;
  readonly label: string;
  readonly answeredCount: number;
  readonly correctCount: number;
  readonly wrongCount: number;
  readonly blankCount: number;
}

export function mapScoreChartData(
  data: StudentAnalyticsChartsResponse,
): ScoreChartDatum[] {
  return data.scoreSeries.map((point) => ({
    attemptId: point.attemptId,
    label: formatRecordedDate(point.recordedAt),
    examTitle: point.examTitle ?? 'Đề thi thử',
    rawScore: point.rawScore,
    maxScore: point.maxScore,
    recordedAt: point.recordedAt,
  }));
}

export function mapQuestionChartData(
  data: StudentAnalyticsChartsResponse,
): QuestionChartDatum[] {
  return data.questionSeries.map((point) => ({
    bucketStart: point.bucketStart,
    label: formatBucketLabel(point.bucketStart, data.bucketUnit),
    answeredCount: point.answeredCount,
    correctCount: point.correctCount,
    wrongCount: point.wrongCount,
    blankCount: point.blankCount,
  }));
}

function PeriodSelector({
  period,
  onPeriodChange,
}: {
  period: AnalyticsPeriod;
  onPeriodChange?: (next: AnalyticsPeriod) => void;
}) {
  return (
    <div
      className="row wrap"
      role="group"
      aria-label="Chọn khoảng thời gian biểu đồ"
    >
      {ANALYTICS_PERIOD_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          className={
            option.value === period ? 'button small primary' : 'button small'
          }
          aria-pressed={option.value === period}
          onClick={() => onPeriodChange?.(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Pure presentational charts view for T044.1-T044.4 (Recharts + Vietnamese labels + empty states). */
export function AnalyticsChartsView({
  period,
  data,
  isFetching = false,
  onPeriodChange,
}: {
  period: AnalyticsPeriod;
  data: StudentAnalyticsChartsResponse;
  isFetching?: boolean;
  onPeriodChange?: (next: AnalyticsPeriod) => void;
}) {
  const scoreData = mapScoreChartData(data);
  const questionData = mapQuestionChartData(data);
  const currentOption = ANALYTICS_PERIOD_OPTIONS.find(
    (option) => option.value === period,
  );

  return (
    <section
      className="card stack"
      aria-labelledby="analytics-charts-heading"
      aria-busy={isFetching}
    >
      <div className="between wrap">
        <div>
          <h2 id="analytics-charts-heading">Biểu đồ tiến độ học tập</h2>
          {currentOption && (
            <p className="muted small">
              Khoảng thời gian: {currentOption.description}
              {isFetching ? ' · Đang cập nhật…' : ''}
            </p>
          )}
        </div>
        <PeriodSelector period={period} onPeriodChange={onPeriodChange} />
      </div>

      <div className="grid-two">
        <div className="card stack" aria-labelledby="score-trend-chart-heading">
          <h3 id="score-trend-chart-heading">Điểm mô phỏng qua các đề</h3>
          {scoreData.length === 0 ? (
            <p className="muted" role="status">
              Chưa có dữ liệu điểm đã công bố trong khoảng thời gian này để vẽ
              biểu đồ.
            </p>
          ) : (
            <div style={{ width: '100%', height: 240 }}>
              <ResponsiveContainer
                width="100%"
                height={240}
                initialDimension={{ width: 480, height: 240 }}
              >
                <LineChart
                  data={scoreData}
                  margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.35} />
                  <XAxis dataKey="label" />
                  <YAxis allowDecimals={false} />
                  <Tooltip
                    formatter={(value, _name, item) => {
                      const entry = item?.payload as
                        ScoreChartDatum | undefined;
                      const formattedValue = vietnameseNumber.format(
                        Number(value ?? 0),
                      );
                      const maxSuffix = entry
                        ? ` / ${vietnameseNumber.format(entry.maxScore)}`
                        : '';
                      return [
                        `${formattedValue}${maxSuffix} điểm`,
                        'Điểm mô phỏng',
                      ];
                    }}
                    labelFormatter={(label, payload) => {
                      const entry = payload?.[0]?.payload as
                        ScoreChartDatum | undefined;
                      return entry ? `${entry.examTitle} (${label})` : label;
                    }}
                  />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="rawScore"
                    name="Điểm mô phỏng"
                    stroke="var(--primary, #2563eb)"
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div
          className="card stack"
          aria-labelledby="question-count-chart-heading"
        >
          <h3 id="question-count-chart-heading">
            Số câu đã luyện theo {data.bucketUnit === 'week' ? 'tuần' : 'ngày'}
          </h3>
          {questionData.length === 0 ? (
            <p className="muted" role="status">
              Chưa có dữ liệu số câu đã luyện trong khoảng thời gian này để vẽ
              biểu đồ.
            </p>
          ) : (
            <div style={{ width: '100%', height: 240 }}>
              <ResponsiveContainer
                width="100%"
                height={240}
                initialDimension={{ width: 480, height: 240 }}
              >
                <BarChart
                  data={questionData}
                  margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.35} />
                  <XAxis dataKey="label" />
                  <YAxis allowDecimals={false} />
                  <Tooltip
                    formatter={(value, name) => [
                      `${vietnameseNumber.format(Number(value ?? 0))} câu`,
                      String(name),
                    ]}
                  />
                  <Legend />
                  <Bar
                    dataKey="correctCount"
                    name="Câu đúng"
                    stackId="questions"
                    fill="var(--success, #16a34a)"
                  />
                  <Bar
                    dataKey="wrongCount"
                    name="Câu sai"
                    stackId="questions"
                    fill="var(--danger, #dc2626)"
                  />
                  <Bar
                    dataKey="blankCount"
                    name="Bỏ trống"
                    stackId="questions"
                    fill="var(--muted, #94a3b8)"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function AnalyticsChartsSection({ userId }: { userId: string }) {
  const [period, setPeriod] = useState<AnalyticsPeriod>('month');
  const query = useQuery({
    ...studentAnalyticsChartsQueryOptions(period, userId),
    placeholderData: keepPreviousData,
  });

  if (query.isPending) {
    return (
      <section
        className="card stack"
        aria-labelledby="analytics-charts-heading"
        aria-busy="true"
      >
        <div className="between wrap">
          <h2 id="analytics-charts-heading">Biểu đồ tiến độ học tập</h2>
          <PeriodSelector period={period} onPeriodChange={setPeriod} />
        </div>
        <p className="muted" role="status">
          Đang tải biểu đồ tiến độ học tập…
        </p>
      </section>
    );
  }

  if (query.isError) {
    const kind = dashboardFailureKind(query.error);
    return (
      <section
        className="card stack"
        aria-labelledby="analytics-charts-heading"
        role="alert"
      >
        <div className="between wrap">
          <h2 id="analytics-charts-heading">Biểu đồ tiến độ học tập</h2>
          <PeriodSelector period={period} onPeriodChange={setPeriod} />
        </div>
        <p className="muted">
          {kind === 'unauthorized'
            ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
            : kind === 'forbidden'
              ? 'Tài khoản của bạn chưa được cấp quyền xem biểu đồ học tập.'
              : 'Không thể tải biểu đồ tiến độ học tập lúc này.'}
        </p>
        <div>
          {kind === 'unauthorized' ? (
            <Link className="button small primary" to="/login">
              Đăng nhập lại
            </Link>
          ) : (
            <button
              type="button"
              className="button small primary"
              onClick={() => {
                void query.refetch();
              }}
            >
              <Icon name="refresh" size={15} /> Thử lại
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <AnalyticsChartsView
      period={period}
      data={query.data}
      isFetching={query.isFetching}
      onPeriodChange={setPeriod}
    />
  );
}
