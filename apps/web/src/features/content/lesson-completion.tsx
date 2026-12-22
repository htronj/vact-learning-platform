import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  lessonCompletionMutationOptions,
  topicProgressQueryOptions,
} from './learner-lesson-api';

export function LessonCompletion({
  userId,
  lessonId,
  topicId,
}: {
  userId: string;
  lessonId: string;
  topicId: string;
}) {
  const queryClient = useQueryClient();
  const progress = useQuery(topicProgressQueryOptions(topicId, userId));
  const save = useMutation(
    lessonCompletionMutationOptions(queryClient, topicId, userId, lessonId),
  );
  const current = progress.data?.lessons.find(
    (row) => row.lessonId === lessonId,
  );
  const completed = current?.status === 'completed';

  return (
    <footer className="lesson-completion">
      {progress.isPending && (
        <p className="muted" role="status">
          Đang tải tiến độ…
        </p>
      )}
      {progress.isError && (
        <div>
          <p className="muted" role="status">
            Không tải được tiến độ bài giảng.
          </p>
          <button
            type="button"
            className="button"
            disabled={progress.isFetching}
            onClick={() => void progress.refetch()}
          >
            Thử lại
          </button>
        </div>
      )}
      {progress.data && (
        <>
          <div role="status">
            {completed && (
              <p>
                <strong>Đã hoàn thành</strong>
                {current.completedAt && (
                  <>
                    {' · '}
                    <time dateTime={current.completedAt}>
                      {new Date(current.completedAt).toLocaleDateString(
                        'vi-VN',
                      )}
                    </time>
                  </>
                )}
              </p>
            )}
          </div>
          <button
            type="button"
            className={completed ? 'button' : 'button primary'}
            disabled={save.isPending}
            onClick={() => save.mutate(!completed)}
          >
            {save.isPaused
              ? 'Đang chờ kết nối…'
              : save.isPending
                ? 'Đang lưu tiến độ…'
                : completed
                  ? 'Bỏ đánh dấu'
                  : 'Đánh dấu hoàn thành'}
          </button>
        </>
      )}
      {save.isError && <p role="alert">Không lưu được tiến độ. Thử lại.</p>}
    </footer>
  );
}
