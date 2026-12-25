import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AuthoringQuestion,
  QuestionGroupSummary,
  SaveQuestionGroupDraftBody,
} from '@vact/contracts';
import { useState } from 'react';
import { Icon } from '../../components/icon';
import { statusLabels } from './question-preview-types';
import {
  createQuestionGroupVersion,
  fetchQuestionGroups,
  fetchQuestionGroupVersions,
  questionGroupErrorMessage,
  questionGroupKeys,
  saveQuestionGroupDraft,
} from './question-group-api';
import { QuestionGroupForm } from './question-group-form';
import {
  createEmptyGroupDraftState,
  groupDraftFromSerializedContent,
  type QuestionGroupDraftState,
} from './question-group-stimulus';

export interface QuestionGroupPanelProps {
  questions: readonly AuthoringQuestion[];
}

/**
 * Container for managing versioned shared stimulus groups inside the Question
 * Bank workspace (T025.3).
 */
export function QuestionGroupPanel({ questions }: QuestionGroupPanelProps) {
  const queryClient = useQueryClient();
  const [selectedGroup, setSelectedGroup] =
    useState<QuestionGroupSummary | null>(null);
  const [draftState, setDraftState] = useState<QuestionGroupDraftState>(() =>
    createEmptyGroupDraftState(),
  );
  const [formKey, setFormKey] = useState(0);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const groupsQuery = useQuery({
    queryKey: questionGroupKeys.list(),
    queryFn: ({ signal }) => fetchQuestionGroups(signal),
  });

  const selectedGroupId = selectedGroup?.groupId ?? '';
  const versionsQuery = useQuery({
    queryKey: questionGroupKeys.versions(selectedGroupId),
    queryFn: ({ signal }) =>
      fetchQuestionGroupVersions(selectedGroupId, signal),
    enabled: Boolean(selectedGroupId),
  });

  const groups = groupsQuery.data?.items ?? [];
  const versions = [...(versionsQuery.data?.items ?? [])].sort(
    (a, b) => b.versionNo - a.versionNo,
  );
  const latestVersion = versions[0];
  const activeVersionNo = latestVersion?.versionNo ?? selectedGroup?.versionNo;
  const activeVersionStatus =
    latestVersion?.versionStatus ?? selectedGroup?.versionStatus ?? 'draft';

  const saveMutation = useMutation({
    mutationFn: (payload: {
      groupId?: string;
      body: SaveQuestionGroupDraftBody;
      wasUpdate: boolean;
    }) => saveQuestionGroupDraft(payload.groupId, payload.body),
    onSuccess: async (saved, variables) => {
      setSaveError(null);
      setSaveMessage(
        variables.wasUpdate
          ? `Đã lưu bản nháp nhóm dữ kiện (v${saved.versionNo}).`
          : `Đã tạo nhóm dữ kiện nháp mới (v${saved.versionNo}).`,
      );
      await queryClient.invalidateQueries({ queryKey: questionGroupKeys.all });
      const refreshed = queryClient.getQueryData<{
        items: QuestionGroupSummary[];
      }>(questionGroupKeys.list());
      const matched = refreshed?.items.find(
        (item) => item.groupId === saved.groupId,
      );
      if (matched) {
        setSelectedGroup(matched);
      }
    },
    onError: (error) => {
      setSaveMessage(null);
      setSaveError(questionGroupErrorMessage(error));
    },
  });

  const createVersionMutation = useMutation({
    mutationFn: (groupId: string) => createQuestionGroupVersion(groupId),
    onMutate: () => {
      setSaveMessage(null);
      setSaveError(null);
    },
    onSuccess: async (created) => {
      setSaveError(null);
      setSaveMessage(
        `Đã tạo bản nháp nhóm v${created.versionNo}. Các câu hỏi cũ vẫn gắn với phiên bản trước.`,
      );
      await queryClient.invalidateQueries({ queryKey: questionGroupKeys.all });
      const refreshed = queryClient.getQueryData<{
        items: QuestionGroupSummary[];
      }>(questionGroupKeys.list());
      const matched = refreshed?.items.find(
        (item) => item.groupId === created.groupId,
      );
      if (matched) {
        setSelectedGroup(matched);
        setDraftState((current) => ({
          ...groupDraftFromSerializedContent(matched.title, matched.content),
          attachedQuestionIds: current.attachedQuestionIds,
        }));
        setFormKey((key) => key + 1);
      }
    },
    onError: (error) => {
      setSaveMessage(null);
      setSaveError(questionGroupErrorMessage(error));
    },
  });

  const isMutating = saveMutation.isPending || createVersionMutation.isPending;

  const handleSelectGroup = (group: QuestionGroupSummary) => {
    if (isMutating) return;
    setSelectedGroup(group);
    setDraftState(groupDraftFromSerializedContent(group.title, group.content));
    setFormKey((key) => key + 1);
    setSaveError(null);
    setSaveMessage(null);
  };

  const handleStartNew = () => {
    if (isMutating) return;
    setSelectedGroup(null);
    setDraftState(createEmptyGroupDraftState());
    setFormKey((key) => key + 1);
    setSaveError(null);
    setSaveMessage(null);
  };

  return (
    <div className="stack">
      <section
        className="card stack question-list-card"
        aria-label="Danh sách nhóm dữ kiện dùng chung"
      >
        <div className="between wrap">
          <h2>Nhóm dữ kiện dùng chung ({groups.length})</h2>
          <div className="row wrap">
            <button
              type="button"
              className="button small"
              onClick={() => void groupsQuery.refetch()}
              disabled={groupsQuery.isFetching}
            >
              <Icon name="refresh" size={16} />
              <span>{groupsQuery.isFetching ? 'Đang tải…' : 'Làm mới'}</span>
            </button>
            <button
              type="button"
              className="button primary small"
              onClick={handleStartNew}
              disabled={isMutating}
            >
              Tạo nhóm mới
            </button>
          </div>
        </div>

        {groupsQuery.isPending && (
          <p className="muted small" role="status">
            Đang tải danh sách nhóm dữ kiện…
          </p>
        )}

        {groupsQuery.isError && (
          <div className="question-save-banner is-error" role="alert">
            <span>Không tải được danh sách nhóm dữ kiện. Vui lòng thử lại.</span>
            <button
              type="button"
              className="button small"
              onClick={() => void groupsQuery.refetch()}
            >
              Thử lại
            </button>
          </div>
        )}

        {groupsQuery.isSuccess && groups.length === 0 && (
          <p className="muted small">
            Chưa có nhóm dữ kiện nào. Soạn đoạn văn, bảng số liệu hoặc hình minh
            họa chung ở biểu mẫu bên dưới.
          </p>
        )}

        {groupsQuery.isSuccess && groups.length > 0 && (
          <ul className="question-authoring-list">
            {groups.map((item) => {
              const isSelected = selectedGroup?.groupId === item.groupId;
              return (
                <li key={item.groupId}>
                  <button
                    type="button"
                    className={
                      isSelected
                        ? 'question-authoring-row is-selected'
                        : 'question-authoring-row'
                    }
                    aria-current={isSelected ? 'true' : undefined}
                    disabled={isMutating}
                    onClick={() => handleSelectGroup(item)}
                  >
                    <div className="question-authoring-row-meta">
                      <span className="badge muted">
                        {statusLabels[item.versionStatus]}
                      </span>
                      <span className="badge muted exam-numeric">
                        v{item.versionNo}
                      </span>
                      <span className="badge muted exam-numeric">
                        {item.questionCount} câu gắn
                      </span>
                    </div>
                    <p className="question-authoring-row-excerpt">
                      {item.title ?? item.content}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {selectedGroup && versionsQuery.isPending && (
        <p className="muted small" role="status">
          Đang tải lịch sử phiên bản nhóm dữ kiện…
        </p>
      )}

      {selectedGroup && versionsQuery.isError && (
        <div className="card question-save-banner is-error" role="alert">
          <span>
            Không tải được lịch sử phiên bản nhóm dữ kiện. Form tạm khóa để tránh
            ghi đè nhầm phiên bản đã xuất bản.
          </span>
          <button
            type="button"
            className="button small"
            onClick={() => void versionsQuery.refetch()}
          >
            Thử lại
          </button>
        </div>
      )}

      <QuestionGroupForm
        key={`${selectedGroup?.groupId ?? 'new-group'}-${formKey}`}
        state={draftState}
        questions={questions}
        groupId={selectedGroup?.groupId}
        versionNo={activeVersionNo}
        status={activeVersionStatus}
        readOnly={
          selectedGroup !== null &&
          (!versionsQuery.isSuccess || activeVersionStatus !== 'draft')
        }
        readOnlyReason={
          selectedGroup !== null && !versionsQuery.isSuccess
            ? versionsQuery.isError
              ? 'Tạm thời khóa chỉnh sửa vì chưa tải được lịch sử phiên bản nhóm.'
              : 'Đang kiểm tra trạng thái phiên bản mới nhất của nhóm…'
            : undefined
        }
        saving={saveMutation.isPending}
        creatingVersion={createVersionMutation.isPending}
        saveError={saveError}
        saveSuccess={saveMessage}
        onChange={setDraftState}
        onSubmit={(body) => {
          setSaveMessage(null);
          setSaveError(null);
          saveMutation.mutate({
            groupId: selectedGroup?.groupId,
            body,
            wasUpdate: Boolean(selectedGroup),
          });
        }}
        onCreateVersion={
          selectedGroup &&
          versionsQuery.isSuccess &&
          activeVersionStatus === 'published' &&
          !isMutating
            ? () => createVersionMutation.mutate(selectedGroup.groupId)
            : undefined
        }
        onReset={handleStartNew}
      />

      {selectedGroup && versionsQuery.isSuccess && versions.length > 0 && (
        <section
          className="card stack"
          aria-label="Lịch sử phiên bản nhóm dữ kiện"
        >
          <h2>Lịch sử phiên bản nhóm ({versions.length})</h2>
          <ul className="question-authoring-list">
            {versions.map((ver) => (
              <li key={ver.groupVersionId} className="question-authoring-row">
                <div className="question-authoring-row-meta">
                  <span className="badge muted exam-numeric">
                    v{ver.versionNo}
                  </span>
                  <span className="badge muted">
                    {statusLabels[ver.versionStatus]}
                  </span>
                  <span className="badge muted exam-numeric">
                    {ver.questionCount} câu đang gắn
                  </span>
                </div>
                <p className="question-authoring-row-excerpt">
                  {ver.title ?? ver.content}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
