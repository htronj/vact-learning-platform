import type { QuestionVersion, Subject } from '@vact/contracts';
import { useId, useState } from 'react';
import { Icon } from '../../components/icon';
import { isSubjectCode, type SubjectCode } from '../curriculum/topic-route';
import { optionLabelForIndex } from './question-draft-state';
import { QuestionPreview } from './question-preview';
import {
  statusLabels,
  type QuestionPreviewItem,
  type TeacherSolutionData,
} from './question-preview-types';

function toVersionPreview(
  version: QuestionVersion,
  subjects: readonly Subject[],
): { question: QuestionPreviewItem; solution: TeacherSolutionData } {
  const subject = subjects.find((item) => item.id === version.subjectId);
  const subjectCode: SubjectCode = isSubjectCode(subject?.code)
    ? subject.code
    : 'math';
  const orderedOptions = [...version.options].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const previewOptions = orderedOptions.map((opt, idx) => ({
    id: opt.id,
    label: optionLabelForIndex(idx),
    content: opt.content,
  }));
  const correctOption =
    version.correctOptionIndex !== null
      ? previewOptions[version.correctOptionIndex - 1]
      : undefined;

  return {
    question: {
      id: version.questionVersionId,
      versionNumber: version.versionNo,
      status: version.versionStatus,
      subjectCode,
      sectionLabel: subject?.name ?? 'Chuyên đề',
      difficulty: version.difficulty ?? undefined,
      points: 10,
      estimatedMinutes:
        version.estimatedSeconds !== null
          ? Math.max(1, Math.round(version.estimatedSeconds / 60))
          : undefined,
      prompt: version.content,
      options: previewOptions,
    },
    solution: {
      correctOptionId: correctOption?.id ?? '',
      hint: version.hint ?? undefined,
      explanation:
        version.explanation ?? 'Chưa có lời giải chi tiết cho phiên bản này.',
    },
  };
}

function formatVersionDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('vi-VN');
}

export type QuestionVersionHistoryProps = {
  versions: readonly QuestionVersion[];
  subjects: readonly Subject[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  initialCompareOpen?: boolean;
};

/**
 * Displays a question's version history (newest first) and allows side-by-side
 * teacher comparison (e.g., V1 vs V2) reusing QuestionPreview (T024.3).
 */
export function QuestionVersionHistory({
  versions,
  subjects,
  loading = false,
  error = null,
  onRetry,
  initialCompareOpen,
}: QuestionVersionHistoryProps) {
  const leftSelectId = useId();
  const rightSelectId = useId();
  const ordered = [...versions].sort((a, b) => b.versionNo - a.versionNo);
  const [comparePreference, setComparePreference] = useState<
    boolean | undefined
  >(initialCompareOpen);
  const [leftChoice, setLeftChoice] = useState<number | undefined>();
  const [rightChoice, setRightChoice] = useState<number | undefined>();

  // Derive defaults live so async loads and newly spawned V2 drafts always open cleanly.
  const compareOpen = comparePreference ?? ordered.length >= 2;
  const oldestVersion = ordered[ordered.length - 1];
  const newestVersion = ordered[0];
  const leftVersion =
    (leftChoice !== undefined
      ? ordered.find((item) => item.versionNo === leftChoice)
      : undefined) ?? oldestVersion;
  const rightVersion =
    (rightChoice !== undefined
      ? ordered.find((item) => item.versionNo === rightChoice)
      : undefined) ?? newestVersion;

  const leftPreview = leftVersion
    ? toVersionPreview(leftVersion, subjects)
    : undefined;
  const rightPreview = rightVersion
    ? toVersionPreview(rightVersion, subjects)
    : undefined;

  return (
    <section
      className="card stack question-version-history"
      aria-label="Lịch sử phiên bản câu hỏi"
    >
      <div className="between wrap">
        <div className="stack-tight">
          <h2>Lịch sử phiên bản ({ordered.length})</h2>
          <p className="muted small">
            Phiên bản đã xuất bản luôn giữ nguyên để bảo toàn kết quả đề thi và
            lượt làm cũ.
          </p>
        </div>
        {ordered.length >= 2 && (
          <button
            type="button"
            className="button small"
            aria-pressed={compareOpen}
            onClick={() => setComparePreference(!compareOpen)}
          >
            {compareOpen
              ? 'Ẩn so sánh cạnh nhau'
              : 'So sánh phiên bản cạnh nhau'}
          </button>
        )}
      </div>

      {loading && (
        <p className="muted small" role="status">
          Đang tải lịch sử phiên bản…
        </p>
      )}

      {error && (
        <div className="question-save-banner is-error" role="alert">
          <div className="row">
            <Icon name="alert" size={16} />
            <span>{error}</span>
          </div>
          {onRetry && (
            <button type="button" className="button small" onClick={onRetry}>
              <Icon name="refresh" size={16} />
              <span>Thử lại</span>
            </button>
          )}
        </div>
      )}

      {!loading && !error && ordered.length === 0 && (
        <p className="muted small">Chưa có lịch sử phiên bản cho câu hỏi này.</p>
      )}

      {!loading && !error && ordered.length > 0 && (
        <ul className="question-version-list">
          {ordered.map((version) => (
            <li key={version.questionVersionId} className="question-version-row">
              <div className="row wrap">
                <span className="badge muted exam-numeric">
                  v{version.versionNo}
                </span>
                <span
                  className={
                    version.versionStatus === 'published'
                      ? 'badge success'
                      : 'badge muted'
                  }
                >
                  {statusLabels[version.versionStatus]}
                </span>
                <span className="muted small">
                  {formatVersionDate(version.createdAt)}
                </span>
              </div>
              <p className="question-authoring-row-excerpt">
                {version.content}
              </p>
            </li>
          ))}
        </ul>
      )}

      {compareOpen &&
        ordered.length >= 2 &&
        leftVersion &&
        rightVersion &&
        leftPreview &&
        rightPreview && (
          <div className="stack question-version-compare">
            <div className="question-version-compare-controls">
              <div className="question-field">
                <label htmlFor={leftSelectId}>Phiên bản bên trái</label>
                <select
                  id={leftSelectId}
                  value={leftVersion.versionNo}
                  onChange={(event) =>
                    setLeftChoice(Number(event.target.value))
                  }
                >
                  {ordered.map((item) => (
                    <option key={item.questionVersionId} value={item.versionNo}>
                      v{item.versionNo} · {statusLabels[item.versionStatus]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="question-field">
                <label htmlFor={rightSelectId}>Phiên bản bên phải</label>
                <select
                  id={rightSelectId}
                  value={rightVersion.versionNo}
                  onChange={(event) =>
                    setRightChoice(Number(event.target.value))
                  }
                >
                  {ordered.map((item) => (
                    <option key={item.questionVersionId} value={item.versionNo}>
                      v{item.versionNo} · {statusLabels[item.versionStatus]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              className="question-version-compare-grid"
              data-compare-versions={`v${leftVersion.versionNo}-vs-v${rightVersion.versionNo}`}
            >
              <div className="stack">
                <p className="question-compare-label">
                  Phiên bản v{leftVersion.versionNo} ·{' '}
                  {statusLabels[leftVersion.versionStatus]}
                </p>
                <QuestionPreview
                  audience="teacher"
                  question={leftPreview.question}
                  teacherSolution={leftPreview.solution}
                />
              </div>
              <div className="stack">
                <p className="question-compare-label">
                  Phiên bản v{rightVersion.versionNo} ·{' '}
                  {statusLabels[rightVersion.versionStatus]}
                </p>
                <QuestionPreview
                  audience="teacher"
                  question={rightPreview.question}
                  teacherSolution={rightPreview.solution}
                />
              </div>
            </div>
          </div>
        )}
    </section>
  );
}
