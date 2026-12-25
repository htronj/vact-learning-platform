import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AuthoringQuestion, SaveQuestionDraftBody } from '@vact/contracts';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/icon';
import { PageHeader } from '../workspace/workspace';
import {
  createQuestionVersion,
  fetchAuthoringQuestions,
  fetchQuestionSubjects,
  fetchQuestionVersions,
  questionKeys,
  questionSaveErrorMessage,
  saveQuestionDraft,
} from './question-api';
import { QuestionDraftForm } from './question-draft-form';
import {
  createEmptyDraftState,
  draftStateFromQuestion,
  type QuestionDraftState,
} from './question-draft-state';
import { QuestionGroupPanel } from './question-group-panel';
import { difficultyLabels, statusLabels } from './question-preview-types';
import { QuestionVersionHistory } from './question-version-history';

/**
 * Teacher/Admin question bank workspace (T023.4): lists authored questions and
 * provides the draft editor form with live exam-faithful LaTeX preview.
 */
export function QuestionBankPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'questions' | 'groups'>(
    'questions',
  );
  const [selectedQuestion, setSelectedQuestion] =
    useState<AuthoringQuestion | null>(null);
  const [draftState, setDraftState] = useState<QuestionDraftState>(() =>
    createEmptyDraftState(),
  );
  const [formKey, setFormKey] = useState(0);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const initializedSubjectRef = useRef(false);

  const subjectsQuery = useQuery({
    queryKey: questionKeys.subjects(),
    queryFn: ({ signal }) => fetchQuestionSubjects(signal),
  });

  const questionsQuery = useQuery({
    queryKey: questionKeys.list(),
    queryFn: ({ signal }) => fetchAuthoringQuestions(signal),
  });

  const selectedQuestionId = selectedQuestion?.questionId ?? '';
  const versionsQuery = useQuery({
    queryKey: questionKeys.versions(selectedQuestionId),
    queryFn: ({ signal }) => fetchQuestionVersions(selectedQuestionId, signal),
    enabled: Boolean(selectedQuestionId),
  });

  const subjects = subjectsQuery.data?.items ?? [];
  const questions = questionsQuery.data?.items ?? [];
  const versions = [...(versionsQuery.data?.items ?? [])].sort(
    (a, b) => b.versionNo - a.versionNo,
  );
  const latestVersion = versions[0];
  const activeVersionNo = latestVersion?.versionNo ?? selectedQuestion?.versionNo;
  const activeVersionStatus =
    latestVersion?.versionStatus ?? selectedQuestion?.status ?? 'draft';
  const defaultSubjectId = subjects[0]?.id ?? '';

  // Preselect the first subject once after initial load without preventing the
  // user from clearing the select back to the empty option afterwards.
  useEffect(() => {
    if (
      !initializedSubjectRef.current &&
      !selectedQuestion &&
      defaultSubjectId
    ) {
      initializedSubjectRef.current = true;
      setDraftState((current) =>
        current.subjectId ? current : { ...current, subjectId: defaultSubjectId },
      );
    }
  }, [defaultSubjectId, selectedQuestion]);

  const saveMutation = useMutation({
    mutationFn: (payload: {
      questionId?: string;
      body: SaveQuestionDraftBody;
      wasUpdate: boolean;
    }) => saveQuestionDraft(payload.questionId, payload.body),
    onSuccess: async (saved, variables) => {
      setSaveError(null);
      setSaveMessage(
        variables.wasUpdate
          ? `Đã lưu thay đổi câu hỏi (v${saved.versionNo}).`
          : `Đã tạo câu hỏi nháp mới (v${saved.versionNo}).`,
      );
      await queryClient.invalidateQueries({ queryKey: questionKeys.all });
      const refreshed = queryClient.getQueryData<{
        items: AuthoringQuestion[];
      }>(questionKeys.list());
      const matched = refreshed?.items.find(
        (item) => item.questionId === saved.questionId,
      );
      if (matched) {
        setSelectedQuestion(matched);
        setDraftState(draftStateFromQuestion(matched));
      }
    },
    onError: (error) => {
      setSaveMessage(null);
      setSaveError(questionSaveErrorMessage(error));
    },
  });

  const createVersionMutation = useMutation({
    mutationFn: (questionId: string) => createQuestionVersion(questionId),
    onMutate: () => {
      setSaveMessage(null);
      setSaveError(null);
    },
    onSuccess: async (created) => {
      setSaveError(null);
      setSaveMessage(
        `Đã tạo bản nháp mới v${created.versionNo} từ phiên bản đã xuất bản.`,
      );
      await queryClient.invalidateQueries({ queryKey: questionKeys.all });
      const refreshed = queryClient.getQueryData<{
        items: AuthoringQuestion[];
      }>(questionKeys.list());
      const matched = refreshed?.items.find(
        (item) => item.questionId === created.questionId,
      );
      if (matched) {
        setSelectedQuestion(matched);
        setDraftState(draftStateFromQuestion(matched));
        setFormKey((key) => key + 1);
      }
    },
    onError: (error) => {
      setSaveMessage(null);
      setSaveError(questionSaveErrorMessage(error));
    },
  });

  const isMutating = saveMutation.isPending || createVersionMutation.isPending;

  const handleSelectQuestion = (question: AuthoringQuestion) => {
    if (isMutating) return;
    setSelectedQuestion(question);
    setDraftState(draftStateFromQuestion(question));
    setFormKey((key) => key + 1);
    setSaveError(null);
    setSaveMessage(null);
  };

  const handleStartNew = () => {
    if (isMutating) return;
    setSelectedQuestion(null);
    setDraftState(createEmptyDraftState(defaultSubjectId));
    setFormKey((key) => key + 1);
    setSaveError(null);
    setSaveMessage(null);
  };

  const handleSubmit = (body: SaveQuestionDraftBody) => {
    setSaveMessage(null);
    setSaveError(null);
    saveMutation.mutate({
      questionId: selectedQuestion?.questionId,
      body,
      wasUpdate: Boolean(selectedQuestion),
    });
  };

  const subjectNameById = new Map(subjects.map((s) => [s.id, s.name]));

  return (
    <div className="stack question-bank-page">
      <PageHeader
        title="Ngân hàng câu hỏi"
        description="Soạn thảo câu hỏi nháp với đáp án tách biệt, công thức LaTeX và bản xem trước đồng nhất phòng thi."
      >
        {activeTab === 'questions' && (
          <button
            type="button"
            className="button primary"
            onClick={handleStartNew}
            disabled={isMutating}
          >
            Tạo câu hỏi mới
          </button>
        )}
      </PageHeader>

      <div
        className="tabs"
        role="group"
        aria-label="Khu vực soạn thảo ngân hàng câu hỏi"
      >
        <button
          type="button"
          aria-pressed={activeTab === 'questions'}
          onClick={() => setActiveTab('questions')}
        >
          Câu hỏi đơn ({questions.length})
        </button>
        <button
          type="button"
          aria-pressed={activeTab === 'groups'}
          onClick={() => setActiveTab('groups')}
        >
          Nhóm dữ kiện chung
        </button>
      </div>

      {activeTab === 'groups' ? (
        <QuestionGroupPanel questions={questions} />
      ) : (
        <>

      {subjectsQuery.isError && (
        <div className="card question-save-banner is-error" role="alert">
          <div className="row">
            <Icon name="alert" size={18} />
            <span>
              Không tải được danh sách môn học. Kiểm tra kết nối và thử lại.
            </span>
          </div>
          <button
            type="button"
            className="button small"
            onClick={() => void subjectsQuery.refetch()}
          >
            <Icon name="refresh" size={16} />
            <span>Tải lại môn học</span>
          </button>
        </div>
      )}

      <section
        className="card stack question-list-card"
        aria-label="Danh sách câu hỏi đã soạn"
      >
        <div className="between wrap">
          <h2>Danh sách câu hỏi ({questions.length})</h2>
          <button
            type="button"
            className="button small"
            onClick={() => void questionsQuery.refetch()}
            disabled={questionsQuery.isFetching}
          >
            <Icon name="refresh" size={16} />
            <span>{questionsQuery.isFetching ? 'Đang tải…' : 'Làm mới'}</span>
          </button>
        </div>

        {questionsQuery.isPending && (
          <p className="muted small" role="status">
            Đang tải danh sách câu hỏi…
          </p>
        )}

        {questionsQuery.isError && (
          <div className="question-save-banner is-error" role="alert">
            <span>Không tải được danh sách câu hỏi. Vui lòng thử lại.</span>
            <button
              type="button"
              className="button small"
              onClick={() => void questionsQuery.refetch()}
            >
              Thử lại
            </button>
          </div>
        )}

        {questionsQuery.isSuccess && questions.length === 0 && (
          <p className="muted small">
            Chưa có câu hỏi nào. Sử dụng biểu mẫu bên dưới để tạo câu hỏi nháp
            đầu tiên.
          </p>
        )}

        {questionsQuery.isSuccess && questions.length > 0 && (
          <ul className="question-authoring-list">
            {questions.map((item) => {
              const isSelected =
                selectedQuestion?.questionId === item.questionId;
              const subjectLabel =
                subjectNameById.get(item.subjectId) ?? 'Chuyên đề';

              return (
                <li key={item.questionId}>
                  <button
                    type="button"
                    className={
                      isSelected
                        ? 'question-authoring-row is-selected'
                        : 'question-authoring-row'
                    }
                    aria-current={isSelected ? 'true' : undefined}
                    disabled={isMutating}
                    onClick={() => handleSelectQuestion(item)}
                  >
                    <div className="question-authoring-row-meta">
                      <span className="badge muted">{subjectLabel}</span>
                      <span className="badge muted">
                        {statusLabels[item.status]}
                      </span>
                      <span className="badge muted exam-numeric">
                        v{item.versionNo}
                      </span>
                      {item.difficulty && (
                        <span className="badge muted">
                          {difficultyLabels[item.difficulty]}
                        </span>
                      )}
                    </div>
                    <p className="question-authoring-row-excerpt">
                      {item.content}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <QuestionDraftForm
        key={`${selectedQuestion?.questionId ?? 'new-draft'}-${formKey}`}
        state={draftState}
        subjects={subjects}
        questionId={selectedQuestion?.questionId}
        versionNo={activeVersionNo}
        status={activeVersionStatus}
        readOnly={
          selectedQuestion !== null &&
          (!versionsQuery.isSuccess || activeVersionStatus !== 'draft')
        }
        saving={saveMutation.isPending}
        creatingVersion={createVersionMutation.isPending}
        saveError={saveError}
        saveSuccess={saveMessage}
        onChange={setDraftState}
        onSubmit={handleSubmit}
        onCreateVersion={
          selectedQuestion &&
          versionsQuery.isSuccess &&
          activeVersionStatus === 'published' &&
          !isMutating
            ? () => createVersionMutation.mutate(selectedQuestion.questionId)
            : undefined
        }
        onReset={handleStartNew}
      />

      {selectedQuestion && (
        <QuestionVersionHistory
          key={selectedQuestion.questionId}
          versions={versions}
          subjects={subjects}
          loading={versionsQuery.isPending}
          error={
            versionsQuery.isError
              ? 'Không tải được lịch sử phiên bản câu hỏi.'
              : null
          }
          onRetry={() => void versionsQuery.refetch()}
        />
      )}
        </>
      )}
    </div>
  );
}
