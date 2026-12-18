import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Lesson } from '@vact/contracts';
import { useState } from 'react';
import {
  fetchTopicAuthoringLessons,
  lessonFailureKind,
  lessonKeys,
  reorderLessons,
} from './lesson-api';

/** Swaps the lesson at `index` with its neighbour; returns the new id order. */
export function moveLesson(
  ids: readonly string[],
  index: number,
  step: -1 | 1,
): string[] {
  const target = index + step;
  if (index < 0 || target < 0 || target >= ids.length) return [...ids];
  const next = [...ids];
  [next[index], next[target]] = [next[target] as string, next[index] as string];
  return next;
}

export function orderErrorMessage(error: unknown): string {
  switch (lessonFailureKind(error)) {
    case 'not-found':
      return 'Danh sách bài đã thay đổi. Tải lại rồi thử lại.';
    case 'unauthorized':
      return 'Phiên đăng nhập đã hết. Đăng nhập lại để tiếp tục.';
    case 'forbidden':
      return 'Bạn không có quyền sắp xếp bài giảng này.';
    default:
      return 'Không lưu được thứ tự. Thử lại sau giây lát.';
  }
}

/**
 * Lessons of the current lesson's topic with move up/down controls. Each move
 * is saved at once; lessons the caller does not manage keep their places.
 */
export function LessonOrder({
  lesson,
  locked,
  onSaved,
}: {
  lesson: Lesson;
  /** True while the editor has unsaved changes that would overwrite order. */
  locked: boolean;
  onSaved: (sortOrder: number) => void;
}) {
  const queryClient = useQueryClient();
  const [announce, setAnnounce] = useState('');
  const siblings = useQuery({
    queryKey: lessonKeys.topic(lesson.topicId),
    queryFn: ({ signal }) => fetchTopicAuthoringLessons(lesson.topicId, signal),
    retry: (count, error) =>
      lessonFailureKind(error) === 'unavailable' && count < 1,
    refetchOnWindowFocus: false,
  });
  const reorder = useMutation({
    mutationFn: ({ ids }: { ids: string[]; movedId: string }) =>
      reorderLessons(lesson.topicId, ids),
    onSuccess: async (_saved, { movedId }) => {
      // Refetches this list (and the other authoring views) once.
      await queryClient.invalidateQueries({ queryKey: lessonKeys.all });
      // Learners read the new order on their next visit.
      queryClient.removeQueries({ queryKey: ['topic-lessons'] });
      const items =
        queryClient.getQueryData<{ items: Lesson[] }>(
          lessonKeys.topic(lesson.topicId),
        )?.items ?? [];
      const current = items.find((item) => item.id === lesson.id);
      if (current) onSaved(current.sortOrder);
      const position = items.findIndex((item) => item.id === movedId);
      // Keep keyboard focus on the moved lesson's controls.
      requestAnimationFrame(() => {
        const buttons = [
          ...document.querySelectorAll<HTMLButtonElement>(
            `[data-move-id="${movedId}"]`,
          ),
        ];
        (buttons.find((button) => !button.disabled) ?? buttons[0])?.focus();
      });
      setAnnounce(
        position >= 0
          ? `Đã lưu thứ tự. Bài được chuyển tới vị trí ${position + 1}.`
          : 'Đã lưu thứ tự.',
      );
    },
  });
  const items = siblings.data?.items ?? [];
  const orderBefore = items.map((item) => item.id);

  if (siblings.isPending) {
    return (
      <section className="card lesson-order" aria-busy="true">
        <h2>Thứ tự trong chuyên đề</h2>
        <p role="status">Đang tải danh sách bài…</p>
      </section>
    );
  }
  if (siblings.isError && !siblings.data) {
    return (
      <section className="card lesson-order">
        <h2>Thứ tự trong chuyên đề</h2>
        <p role="alert">Không tải được danh sách bài trong chuyên đề.</p>
        <button
          type="button"
          className="button small"
          disabled={siblings.isFetching}
          onClick={() => void siblings.refetch()}
        >
          Thử lại
        </button>
      </section>
    );
  }
  if (items.length < 2) return null;

  // The mutation stays pending until the refreshed order has loaded.
  const busy = locked || reorder.isPending;
  const move = (index: number, step: -1 | 1) => {
    setAnnounce('');
    reorder.mutate({
      ids: moveLesson(orderBefore, index, step),
      movedId: orderBefore[index] ?? '',
    });
  };

  return (
    <section
      className="card lesson-order"
      aria-labelledby="lesson-order-heading"
    >
      <h2 id="lesson-order-heading">Thứ tự trong chuyên đề</h2>
      <p className="muted">
        Học sinh thấy bài theo thứ tự này. Mỗi lần đổi được lưu ngay; bài của
        người khác giữ nguyên vị trí.
      </p>
      {locked && (
        <p className="muted" id="order-hint">
          Lưu thay đổi trước khi đổi thứ tự.
        </p>
      )}
      <ol className="lesson-order-list">
        {items.map((item, index) => (
          <li
            key={item.id}
            className="lesson-order-row"
            aria-current={item.id === lesson.id ? 'true' : undefined}
          >
            <span>
              {item.title}
              {item.status === 'draft' && (
                <small className="muted"> · nháp</small>
              )}
            </span>
            <span className="row">
              <button
                type="button"
                className="button small"
                data-move-id={item.id}
                disabled={busy || index === 0}
                aria-describedby={locked ? 'order-hint' : undefined}
                aria-label={`Đưa “${item.title}” lên`}
                onClick={() => move(index, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="button small"
                data-move-id={item.id}
                disabled={busy || index === items.length - 1}
                aria-describedby={locked ? 'order-hint' : undefined}
                aria-label={`Đưa “${item.title}” xuống`}
                onClick={() => move(index, 1)}
              >
                ↓
              </button>
            </span>
          </li>
        ))}
      </ol>
      {siblings.data && siblings.data.totalItems > items.length && (
        <p className="muted">
          Chỉ hiện {items.length} bài đầu tiên của chuyên đề.
        </p>
      )}
      {reorder.isError && (
        <p role="alert" className="form-alert">
          {orderErrorMessage(reorder.error)}
        </p>
      )}
      <p role="status" className="muted">
        {announce}
      </p>
    </section>
  );
}
