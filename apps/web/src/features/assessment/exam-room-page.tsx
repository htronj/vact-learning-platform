import { useQuery } from '@tanstack/react-query';
import type { StudentAttemptPayload } from '@vact/contracts';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router';
import type { AppOutletContext } from '../../layouts/app-layout';
import { useAccount } from '../auth/account-context';
import { EmptyPage, isDemo } from '../workspace/workspace';
import {
  attemptFailureKind,
  attemptQueryOptions,
  saveStudentAttemptAnswers,
} from './attempt-api';
import { hydrateAttemptPayload } from './attempt-hydration';
import { useAttemptAutosave } from './exam-autosave-status';
import { ExamRoomShell } from './exam-room-shell';
import type { ExamAnswerMap } from './exam-state';
import { sampleExamAttempt } from './sample-exam';

const sampleAttemptIds = new Set(['sample', '3']);
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function AttemptNotFound() {
  return (
    <EmptyPage title="Không tìm thấy lượt làm bài">
      <p>
        Phiên làm bài không tồn tại hoặc chưa có dữ liệu từ máy chủ. Bạn có thể
        mở đề mẫu để kiểm tra giao diện phòng thi.
      </p>
      <div className="row wrap">
        <Link className="button primary" to="/exam/sample">
          Mở đề mẫu V-ACT
        </Link>
        <Link className="button" to="/exam">
          Về sảnh luyện đề
        </Link>
      </div>
    </EmptyPage>
  );
}

function HydratedExamRoom({
  payload,
  dark,
  onToggleTheme,
  onReloadLatest,
}: {
  payload: StudentAttemptPayload;
  dark: boolean;
  onToggleTheme?: () => void;
  onReloadLatest: () => Promise<StudentAttemptPayload | undefined>;
}) {
  const hydrated = useMemo(() => hydrateAttemptPayload(payload), [payload]);
  const [answers, setAnswers] = useState<ExamAnswerMap>(
    () => hydrated.initialAnswers,
  );
  const [markedIds, setMarkedIds] = useState<string[]>(() => [
    ...hydrated.initialMarkedIds,
  ]);
  const [reloading, setReloading] = useState(false);
  const [reloadFailed, setReloadFailed] = useState(false);

  const answersRef = useRef(answers);
  const markedIdsRef = useRef(markedIds);

  const autosave = useAttemptAutosave({
    attemptId: hydrated.snapshot.attemptId,
    initialRevision: hydrated.initialRevision,
    sendBatch: saveStudentAttemptAnswers,
  });

  const handleChangeAnswers = useCallback(
    (next: ExamAnswerMap) => {
      const prevAnswers = answersRef.current;
      const markedSet = new Set(markedIdsRef.current);
      const changedIds = new Set<string>([
        ...Object.keys(prevAnswers),
        ...Object.keys(next),
      ]);
      for (const questionId of changedIds) {
        const prevOption = prevAnswers[questionId] ?? null;
        const nextOption = next[questionId] ?? null;
        if (prevOption !== nextOption) {
          autosave.enqueue({
            attemptQuestionId: questionId,
            selectedOptionId: nextOption,
            isMarked: markedSet.has(questionId),
          });
        }
      }
      answersRef.current = next;
      setAnswers(next);
    },
    [autosave],
  );

  const handleChangeMarkedIds = useCallback(
    (next: string[]) => {
      const prevSet = new Set(markedIdsRef.current);
      const nextSet = new Set(next);
      const currentAnswers = answersRef.current;
      const changedIds = new Set<string>([...prevSet, ...nextSet]);
      for (const questionId of changedIds) {
        const wasMarked = prevSet.has(questionId);
        const isMarked = nextSet.has(questionId);
        if (wasMarked !== isMarked) {
          autosave.enqueue({
            attemptQuestionId: questionId,
            selectedOptionId: currentAnswers[questionId] ?? null,
            isMarked,
          });
        }
      }
      markedIdsRef.current = next;
      setMarkedIds(next);
    },
    [autosave],
  );

  const handleReloadConflict = useCallback(async () => {
    setReloading(true);
    setReloadFailed(false);
    try {
      const latest = await onReloadLatest();
      if (!latest) {
        setReloadFailed(true);
        return;
      }
      const nextHydrated = hydrateAttemptPayload(latest);
      const nextMarked = [...nextHydrated.initialMarkedIds];
      answersRef.current = nextHydrated.initialAnswers;
      markedIdsRef.current = nextMarked;
      setAnswers(nextHydrated.initialAnswers);
      setMarkedIds(nextMarked);
      autosave.resetToServerState(nextHydrated.initialRevision);
    } finally {
      setReloading(false);
    }
  }, [autosave, onReloadLatest]);

  const hasRevisionConflict =
    autosave.snapshot.lastErrorCode === 'ATTEMPT_REVISION_CONFLICT';
  const locked =
    hydrated.isLocked ||
    autosave.snapshot.isLocked ||
    autosave.snapshot.status === 'expired' ||
    hasRevisionConflict;

  return (
    <ExamRoomShell
      attempt={hydrated.snapshot}
      answers={answers}
      onChangeAnswers={handleChangeAnswers}
      markedIds={markedIds}
      onChangeMarkedIds={handleChangeMarkedIds}
      locked={locked}
      autosaveStatus={autosave.snapshot.status}
      autosaveErrorCode={autosave.snapshot.lastErrorCode}
      autosaveRetryCount={autosave.snapshot.retryCount}
      onRetryAutosave={() => void autosave.retryNow()}
      dark={dark}
      onToggleTheme={onToggleTheme}
      footerActions={
        hasRevisionConflict ? (
          <div className="feedback danger between wrap" role="alert">
            <span>
              Phiên làm bài đã được cập nhật ở nơi khác. Hãy tải lại trạng thái
              mới nhất để tiếp tục lưu.
              {reloadFailed ? ' Không thể tải lại, vui lòng thử lại.' : ''}
            </span>
            <button
              type="button"
              className="button small"
              disabled={reloading}
              onClick={() => void handleReloadConflict()}
            >
              {reloading ? 'Đang tải...' : 'Tải lại trạng thái mới nhất'}
            </button>
          </div>
        ) : undefined
      }
    />
  );
}

function LiveExamRoom({
  attemptId,
  dark,
  onToggleTheme,
}: {
  attemptId: string;
  dark: boolean;
  onToggleTheme?: () => void;
}) {
  const account = useAccount();
  const query = useQuery(attemptQueryOptions(attemptId, account?.userId));

  const handleReloadLatest = useCallback(async () => {
    const result = await query.refetch();
    return result.isError ? undefined : result.data;
  }, [query]);

  const errorKind = query.isError ? attemptFailureKind(query.error) : null;

  if (errorKind === 'unauthorized') {
    return (
      <EmptyPage title="Cần đăng nhập để tiếp tục">
        <p>Bạn cần đăng nhập để khôi phục và làm tiếp lượt bài này.</p>
        <div className="row wrap">
          <Link className="button primary" to="/login">
            Đăng nhập
          </Link>
          <Link className="button" to="/exam">
            Về sảnh luyện đề
          </Link>
        </div>
      </EmptyPage>
    );
  }

  if (errorKind === 'forbidden') {
    return (
      <EmptyPage title="Không có quyền truy cập lượt làm bài">
        <p>Lượt làm bài này không thuộc tài khoản hiện tại.</p>
        <Link className="button" to="/exam">
          Về sảnh luyện đề
        </Link>
      </EmptyPage>
    );
  }

  if (query.data) {
    return (
      <HydratedExamRoom
        key={`${account?.userId ?? 'anonymous'}:${query.data.attemptId}`}
        payload={query.data}
        dark={dark}
        onToggleTheme={onToggleTheme}
        onReloadLatest={handleReloadLatest}
      />
    );
  }

  if (errorKind === 'not-found') {
    return <AttemptNotFound />;
  }

  if (query.isError) {
    return (
      <EmptyPage title="Không thể tải lượt làm bài">
        <p>Đã có lỗi kết nối khi khôi phục dữ liệu. Vui lòng thử lại.</p>
        <div className="row wrap">
          <button
            type="button"
            className="button primary"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {query.isFetching ? 'Đang tải...' : 'Thử lại'}
          </button>
          <Link className="button" to="/exam">
            Về sảnh luyện đề
          </Link>
        </div>
      </EmptyPage>
    );
  }

  return (
    <EmptyPage title="Đang khôi phục lượt làm bài">
      <p role="status" aria-live="polite">
        Đang tải câu hỏi và các đáp án đã lưu từ máy chủ…
      </p>
    </EmptyPage>
  );
}

/**
 * Route target for /exam/:id (T033.1, T036.6). Renders the sample attempt for
 * `/exam/sample` without network calls, and hydrates live UUID attempts via
 * `GET /api/v1/attempts/{attemptId}` so reloads restore saved answers.
 */
export function ExamRoomPage({ demo = isDemo }: { demo?: boolean }) {
  const { id } = useParams();
  const outlet = useOutletContext<AppOutletContext | undefined>();
  const canOpenSample =
    id === 'sample' || (demo && id !== undefined && sampleAttemptIds.has(id));

  if (canOpenSample) {
    return (
      <ExamRoomShell
        attempt={sampleExamAttempt}
        dark={outlet?.dark ?? false}
        onToggleTheme={outlet?.toggleTheme}
      />
    );
  }

  if (!id || !uuidPattern.test(id)) {
    return <AttemptNotFound />;
  }

  return (
    <LiveExamRoom
      attemptId={id.toLowerCase()}
      dark={outlet?.dark ?? false}
      onToggleTheme={outlet?.toggleTheme}
    />
  );
}
