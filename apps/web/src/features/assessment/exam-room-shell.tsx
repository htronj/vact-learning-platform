import type { SubmitAttemptResponse } from '@vact/contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import { MathText } from '../../components/math-text';
import { Modal } from '../workspace/workspace';
import type { AutosaveQueueStatus } from './attempt-autosave-queue';
import { ExamAutosaveStatus } from './exam-autosave-status';
import { ExamNavigationBar, ExamProgressStrip } from './exam-navigation-bar';
import { ExamQuestionOptions } from './exam-question-options';
import { ExamQuestionPalette } from './exam-question-palette';
import {
  clearAnswer,
  getAdjacentQuestionOrder,
  getExamProgress,
  getNextUnansweredOrder,
  removeEliminatedOption,
  resolveExamMarkShortcut,
  resolveExamNavShortcut,
  selectAnswer,
  toggleEliminatedOption,
  toggleMarkedQuestion,
  type ExamAnswerMap,
  type ExamEliminatedMap,
} from './exam-state';
import { ExamStimulusPanel } from './exam-stimulus-panel';
import { ExamSubmitDialog, ExamSubmittedSummary } from './exam-submit-dialog';
import {
  createAutoSubmitCoordinator,
  getCountdownWarningBanner,
  getCountdownWarningLevel,
} from './exam-timer-policy';
import type { ExamAttemptSnapshot, ExamQuestion } from './exam-types';
import { useAttemptCountdown } from './use-attempt-countdown';

function formatDuration(minutes: number) {
  const safeMinutes = Math.max(0, Math.floor(minutes));
  return `${String(safeMinutes).padStart(2, '0')}:00`;
}

export type ExamRoomShellProps = {
  attempt: ExamAttemptSnapshot;
  currentOrder?: number;
  onSelectOrder?: (order: number) => void;
  answers?: ExamAnswerMap;
  onChangeAnswers?: (answers: ExamAnswerMap) => void;
  markedIds?: readonly string[];
  onChangeMarkedIds?: (markedIds: string[]) => void;
  locked?: boolean;
  initialConfirmSubmitOpen?: boolean;
  initialSubmitted?: boolean;
  submissionResult?: SubmitAttemptResponse | null;
  submitting?: boolean;
  submitError?: string | null;
  disableOptimisticSubmit?: boolean;
  onSubmitAttempt?: (answers: ExamAnswerMap) => void;
  onAutoSubmit?: (answers: ExamAnswerMap) => void;
  onRetrySubmit?: () => void;
  getMonotonicNow?: () => number;
  timerText?: string;
  autosaveStatus?: AutosaveQueueStatus;
  autosaveErrorCode?: string | null;
  autosaveRetryCount?: number;
  onRetryAutosave?: () => void;
  dark?: boolean;
  onToggleTheme?: () => void;
  headerActions?: ReactNode;
  renderQuestionArea?: (question: ExamQuestion) => ReactNode;
  renderPalette?: (inModal: boolean) => ReactNode;
  paletteFooter?: ReactNode;
  footerActions?: ReactNode;
};

/**
 * Focus Mode two-region exam room shell following wireframe T003.4:
 * left region renders the active question (and shared stimulus when present),
 * right region renders the 4-section question palette (modal drawer on mobile).
 */
export function ExamRoomShell({
  attempt,
  currentOrder: controlledOrder,
  onSelectOrder,
  answers: controlledAnswers,
  onChangeAnswers,
  markedIds: controlledMarkedIds,
  onChangeMarkedIds,
  locked = false,
  initialConfirmSubmitOpen = false,
  initialSubmitted = false,
  submissionResult = null,
  submitting = false,
  submitError = null,
  disableOptimisticSubmit = false,
  onSubmitAttempt,
  onAutoSubmit,
  onRetrySubmit,
  getMonotonicNow,
  timerText,
  autosaveStatus,
  autosaveErrorCode,
  autosaveRetryCount,
  onRetryAutosave,
  dark = false,
  onToggleTheme,
  headerActions,
  renderQuestionArea,
  renderPalette,
  paletteFooter,
  footerActions,
}: ExamRoomShellProps) {
  const firstOrder = attempt.questions[0]?.order ?? 1;
  const [uncontrolledOrder, setUncontrolledOrder] = useState(firstOrder);
  const [uncontrolledAnswers, setUncontrolledAnswers] = useState<ExamAnswerMap>(
    {},
  );
  const [uncontrolledMarkedIds, setUncontrolledMarkedIds] = useState<string[]>(
    [],
  );
  const [eliminated, setEliminated] = useState<ExamEliminatedMap>({});
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(
    initialConfirmSubmitOpen,
  );
  const [submitted, setSubmitted] = useState(initialSubmitted);
  const [stacked, setStacked] = useState(false);

  const activeOrder = controlledOrder ?? uncontrolledOrder;
  const activeAnswers = controlledAnswers ?? uncontrolledAnswers;
  const activeMarkedIds = controlledMarkedIds ?? uncontrolledMarkedIds;
  const countdown = useAttemptCountdown({
    serverNow: attempt.serverNow ?? '',
    expiresAt:
      attempt.serverNow !== undefined ? (attempt.expiresAt ?? null) : null,
    getMonotonicNow,
  });
  const warningLevel = countdown.isTimed
    ? getCountdownWarningLevel(countdown.remainingMs)
    : 'none';
  const warningBanner = getCountdownWarningBanner(warningLevel);
  const isExpired = countdown.isExpired;
  const isSubmitted = submitted || Boolean(submissionResult);
  const isLocked = locked || isSubmitted || isExpired || submitting;

  const answersRef = useRef(activeAnswers);
  const autoSubmitHandlerRef = useRef(onAutoSubmit ?? onSubmitAttempt);
  const autoSubmitCoordinatorRef = useRef<ReturnType<
    typeof createAutoSubmitCoordinator
  > | null>(null);

  useEffect(() => {
    answersRef.current = activeAnswers;
  }, [activeAnswers]);

  useEffect(() => {
    autoSubmitHandlerRef.current = onAutoSubmit ?? onSubmitAttempt;
  }, [onAutoSubmit, onSubmitAttempt]);

  const hasAutoSubmitHandler = Boolean(onAutoSubmit ?? onSubmitAttempt);

  useEffect(() => {
    if (!autoSubmitCoordinatorRef.current) {
      autoSubmitCoordinatorRef.current = createAutoSubmitCoordinator();
    }
    if (!isExpired) {
      autoSubmitCoordinatorRef.current.reset();
      return;
    }
    if (isSubmitted) return;
    setPaletteOpen((open) => (open ? false : open));
    setConfirmSubmitOpen((open) => (open ? false : open));
    if (!hasAutoSubmitHandler) return;
    autoSubmitCoordinatorRef.current.tryTrigger(attempt.attemptId, true, () => {
      autoSubmitHandlerRef.current?.(answersRef.current);
    });
  }, [attempt.attemptId, hasAutoSubmitHandler, isExpired, isSubmitted]);
  const currentQuestion =
    attempt.questions.find((item) => item.order === activeOrder) ??
    attempt.questions[0];

  const selectOrder = (order: number) => {
    if (onSelectOrder) onSelectOrder(order);
    else setUncontrolledOrder(order);
    setPaletteOpen(false);
    setConfirmSubmitOpen(false);
  };

  const openSubmitConfirm = () => {
    if (isLocked) return;
    setPaletteOpen(false);
    setConfirmSubmitOpen(true);
  };

  const confirmSubmit = () => {
    if (isLocked) return;
    if (disableOptimisticSubmit) {
      onSubmitAttempt?.(activeAnswers);
      return;
    }
    setConfirmSubmitOpen(false);
    setSubmitted(true);
    onSubmitAttempt?.(activeAnswers);
  };

  const restartSample = () => {
    setSubmitted(false);
    setConfirmSubmitOpen(false);
    setEliminated({});
    if (onSelectOrder) onSelectOrder(firstOrder);
    else setUncontrolledOrder(firstOrder);
    if (onChangeAnswers) onChangeAnswers({});
    else setUncontrolledAnswers({});
    if (onChangeMarkedIds) onChangeMarkedIds([]);
    else setUncontrolledMarkedIds([]);
  };

  const previousOrder = currentQuestion
    ? getAdjacentQuestionOrder(attempt.questions, currentQuestion.order, 'prev')
    : null;
  const nextOrder = currentQuestion
    ? getAdjacentQuestionOrder(attempt.questions, currentQuestion.order, 'next')
    : null;
  const nextUnansweredOrder = currentQuestion
    ? getNextUnansweredOrder(
        attempt.questions,
        activeAnswers,
        currentQuestion.order,
      )
    : null;
  const progress = getExamProgress(attempt.questions, activeAnswers);

  useEffect(() => {
    if (paletteOpen || confirmSubmitOpen || isSubmitted || !currentQuestion) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const dialogOpen = Boolean(document.querySelector('dialog[open]'));
      const keyInput = {
        key: event.key,
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        repeat: event.repeat,
        targetTagName: target?.tagName,
        targetEditable: target?.isContentEditable,
      };
      if (resolveExamMarkShortcut(keyInput, { dialogOpen, locked: isLocked })) {
        event.preventDefault();
        const next = toggleMarkedQuestion(activeMarkedIds, currentQuestion.id);
        if (onChangeMarkedIds) onChangeMarkedIds(next);
        else setUncontrolledMarkedIds(next);
        return;
      }
      const direction = resolveExamNavShortcut(keyInput, { dialogOpen });
      if (!direction) return;
      event.preventDefault();
      const targetOrder = direction === 'prev' ? previousOrder : nextOrder;
      if (targetOrder === null) return;
      if (onSelectOrder) onSelectOrder(targetOrder);
      else setUncontrolledOrder(targetOrder);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    paletteOpen,
    confirmSubmitOpen,
    isSubmitted,
    isLocked,
    activeMarkedIds,
    currentQuestion,
    previousOrder,
    nextOrder,
    onSelectOrder,
    onChangeMarkedIds,
  ]);

  const updateAnswers = (next: ExamAnswerMap) => {
    if (onChangeAnswers) onChangeAnswers(next);
    else setUncontrolledAnswers(next);
  };

  const handleToggleMark = (questionId: string) => {
    if (isLocked) return;
    const next = toggleMarkedQuestion(activeMarkedIds, questionId);
    if (onChangeMarkedIds) onChangeMarkedIds(next);
    else setUncontrolledMarkedIds(next);
  };

  const handleSelectOption = (questionId: string, optionId: string) => {
    if (isLocked) return;
    updateAnswers(selectAnswer(activeAnswers, questionId, optionId));
    setEliminated((prev) => removeEliminatedOption(prev, questionId, optionId));
  };

  const handleClearOption = (questionId: string) => {
    if (isLocked) return;
    updateAnswers(clearAnswer(activeAnswers, questionId));
  };

  const handleToggleEliminate = (questionId: string, optionId: string) => {
    if (isLocked) return;
    setEliminated((prev) => toggleEliminatedOption(prev, questionId, optionId));
  };

  const activeMarkedSet = new Set(activeMarkedIds);
  const markedCount = attempt.questions.filter((item) =>
    activeMarkedSet.has(item.id),
  ).length;
  const unansweredOrders = attempt.questions
    .filter((item) => {
      const selected = activeAnswers[item.id];
      return (
        !selected || !item.options.some((option) => option.id === selected)
      );
    })
    .map((item) => item.order);

  if (isSubmitted) {
    return (
      <ExamSubmittedSummary
        attempt={attempt}
        progress={progress}
        markedCount={markedCount}
        submissionResult={submissionResult ?? undefined}
        onRestartSample={restartSample}
      />
    );
  }

  if (!currentQuestion) {
    return (
      <div className="exam-page">
        <section className="card">
          <h1>{attempt.title}</h1>
          <p className="muted">Đề thi này chưa có câu hỏi để hiển thị.</p>
          <Link className="button primary" to="/exam">
            Về sảnh luyện đề
          </Link>
        </section>
      </div>
    );
  }

  const activeSection = attempt.sections.find(
    (section) => section.code === currentQuestion.sectionCode,
  );
  const activeGroup = currentQuestion.groupId
    ? attempt.groups.find((group) => group.id === currentQuestion.groupId)
    : undefined;

  const defaultPaletteFooter = (
    <button
      type="button"
      className="button primary full-width"
      disabled={isLocked}
      onClick={openSubmitConfirm}
    >
      Nộp bài
    </button>
  );

  const renderDefaultPalette = (inModal: boolean) => (
    <ExamQuestionPalette
      attempt={attempt}
      currentOrder={currentQuestion.order}
      answers={activeAnswers}
      markedIds={activeMarkedIds}
      inModal={inModal}
      onSelectOrder={selectOrder}
      footer={paletteFooter ?? defaultPaletteFooter}
    />
  );

  const asidePalette = renderPalette
    ? renderPalette(false)
    : renderDefaultPalette(false);
  const modalPalette = renderPalette
    ? renderPalette(true)
    : renderDefaultPalette(true);
  const isCurrentMarked = activeMarkedIds.includes(currentQuestion.id);

  const defaultQuestionArea = (
    <div className={stacked ? 'question-grid stacked' : 'question-grid'}>
      {activeGroup && (
        <ExamStimulusPanel
          group={activeGroup}
          stacked={stacked}
          onToggleStacked={() => setStacked((value) => !value)}
        />
      )}
      <section className="card exam-question-card" aria-live="polite">
        <div className="between wrap">
          <h2>
            Câu {currentQuestion.order}{' '}
            <span className="muted small exam-numeric">
              / {attempt.questions.length}
            </span>
          </h2>
          <div className="row wrap">
            {activeSection && (
              <span className="badge primary">{activeSection.name}</span>
            )}
            <button
              type="button"
              className="button small exam-mark-btn"
              disabled={isLocked}
              aria-pressed={isCurrentMarked}
              aria-label={
                isCurrentMarked
                  ? `Đã đánh dấu câu ${currentQuestion.order}`
                  : `Đánh dấu câu ${currentQuestion.order}`
              }
              data-is-marked={isCurrentMarked ? 'true' : 'false'}
              title="Phím tắt: F"
              onClick={() => handleToggleMark(currentQuestion.id)}
            >
              <Icon name="flag" size={15} />
              {isCurrentMarked ? 'Đã đánh dấu' : 'Đánh dấu'}
            </button>
          </div>
        </div>
        <div className="question-text">
          <MathText text={currentQuestion.prompt} />
        </div>
        <ExamQuestionOptions
          question={currentQuestion}
          selectedOptionId={activeAnswers[currentQuestion.id]}
          eliminatedOptionIds={eliminated[currentQuestion.id]}
          locked={isLocked}
          onSelect={(optionId) =>
            handleSelectOption(currentQuestion.id, optionId)
          }
          onClear={() => handleClearOption(currentQuestion.id)}
          onToggleEliminate={(optionId) =>
            handleToggleEliminate(currentQuestion.id, optionId)
          }
        />
      </section>
    </div>
  );

  return (
    <div className="exam-page">
      <header className="exam-header between wrap">
        <div className="row wrap">
          <Link to="/exam" className="button small">
            <Icon name="arrowLeft" size={16} />
            Thoát
          </Link>
          <div className="exam-title-inline">
            <h1>{attempt.title}</h1>
            <span className="muted small exam-mode-meta">
              {attempt.mode === 'exam'
                ? 'Chế độ phòng thi'
                : 'Chế độ luyện tập'}
              {attempt.isSample ? ' · Đề mẫu' : ''} · {attempt.questions.length}{' '}
              câu
            </span>
          </div>
        </div>
        <div className="row wrap">
          {onToggleTheme && (
            <button
              type="button"
              className="icon-button"
              aria-label={dark ? 'Chuyển chế độ sáng' : 'Chuyển chế độ tối'}
              onClick={onToggleTheme}
            >
              <Icon name={dark ? 'sun' : 'moon'} />
            </button>
          )}
          {autosaveStatus !== undefined && (
            <ExamAutosaveStatus
              status={autosaveStatus}
              errorCode={autosaveErrorCode}
              retryCount={autosaveRetryCount}
              onRetry={onRetryAutosave}
            />
          )}
          <span
            className={`badge ${warningLevel === 'one-minute' || warningLevel === 'expired' ? 'danger' : 'warning'} exam-numeric`}
            aria-label="Thời gian làm bài"
            data-timer-warning={warningLevel}
          >
            <Icon name="timer" size={15} />
            {countdown.isTimed
              ? countdown.formattedTime
              : (timerText ?? formatDuration(attempt.durationMinutes))}
          </span>
          <button
            type="button"
            className="button small palette-toggle"
            aria-expanded={paletteOpen}
            aria-label={
              markedCount > 0
                ? `Bảng câu, ${markedCount} câu đã đánh dấu`
                : 'Bảng câu'
            }
            onClick={() => setPaletteOpen(true)}
          >
            <Icon name="grid" size={16} />
            Bảng câu
            {markedCount > 0 && (
              <span
                className="badge palette-flag-badge exam-numeric"
                aria-hidden="true"
                data-mobile-marked-count={markedCount}
              >
                <Icon name="flag" size={12} />
                {markedCount}
              </span>
            )}
          </button>
          <button
            type="button"
            className="button small primary"
            disabled={isLocked}
            onClick={openSubmitConfirm}
          >
            Nộp bài
          </button>
          {headerActions}
        </div>
      </header>

      <div className="exam-grid">
        <section className="stack" aria-label="Vùng câu hỏi">
          {warningBanner && (
            <div
              key={warningLevel}
              className={`feedback ${warningBanner.tone}`}
              role={warningBanner.role}
              data-timer-banner={warningLevel}
            >
              {warningBanner.text}
            </div>
          )}
          <ExamProgressStrip
            progress={progress}
            currentOrder={currentQuestion.order}
          />
          {renderQuestionArea
            ? renderQuestionArea(currentQuestion)
            : defaultQuestionArea}
          <ExamNavigationBar
            previousOrder={previousOrder}
            nextOrder={nextOrder}
            nextUnansweredOrder={nextUnansweredOrder}
            onSelectOrder={selectOrder}
          />
          {footerActions}
          {submitError && !isSubmitted && (!confirmSubmitOpen || isExpired) && (
            <div className="feedback danger between wrap" role="alert">
              <span>{submitError}</span>
              {onRetrySubmit && (
                <button
                  type="button"
                  className="button small"
                  disabled={submitting}
                  onClick={onRetrySubmit}
                >
                  {submitting ? 'Đang nộp bài…' : 'Thử nộp lại'}
                </button>
              )}
            </div>
          )}
        </section>
        <aside className="card exam-palette" aria-label="Bảng câu hỏi">
          {asidePalette}
        </aside>
      </div>

      {paletteOpen && (
        <Modal title="Bảng câu hỏi" onClose={() => setPaletteOpen(false)}>
          {modalPalette}
        </Modal>
      )}

      {confirmSubmitOpen && !isExpired && (
        <ExamSubmitDialog
          attemptTitle={attempt.title}
          progress={progress}
          markedCount={markedCount}
          unansweredOrders={unansweredOrders}
          submitting={submitting}
          submitError={submitError}
          onCancel={() => setConfirmSubmitOpen(false)}
          onJumpToQuestion={selectOrder}
          onConfirm={confirmSubmit}
        />
      )}
    </div>
  );
}
