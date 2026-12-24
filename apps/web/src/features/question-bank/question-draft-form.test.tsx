import type { Subject } from '@vact/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  questionSaveErrorMessage,
  QuestionRequestError,
} from './question-api';
import { QuestionDraftForm } from './question-draft-form';
import {
  addDraftOption,
  createEmptyDraftState,
  MAX_QUESTION_OPTIONS,
  MIN_QUESTION_OPTIONS,
  removeDraftOption,
  toSaveQuestionDraftBody,
  updateDraftOptionContent,
  validateQuestionDraft,
} from './question-draft-state';

const sampleSubjects: Subject[] = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    name: 'Toán',
    code: 'math',
    sortOrder: 3,
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    name: 'Tiếng Việt',
    code: 'vi',
    sortOrder: 1,
  },
];

describe('T023.4 question draft state helpers', () => {
  it('adds options up to 8 and enforces minimum of 2 when removing', () => {
    let state = createEmptyDraftState(sampleSubjects[0]?.id);
    expect(state.options).toHaveLength(4);

    for (let i = 0; i < 6; i += 1) {
      state = addDraftOption(state, `opt-extra-${i}`);
    }
    expect(state.options).toHaveLength(MAX_QUESTION_OPTIONS);

    while (state.options.length > MIN_QUESTION_OPTIONS) {
      state = removeDraftOption(state, state.options.length - 1);
    }
    expect(state.options).toHaveLength(MIN_QUESTION_OPTIONS);

    const blocked = removeDraftOption(state, 0);
    expect(blocked.options).toHaveLength(MIN_QUESTION_OPTIONS);
  });

  it('shifts correctOptionIndex when removing an option before or at the correct index', () => {
    let state = createEmptyDraftState(sampleSubjects[0]?.id);
    state = { ...state, correctOptionIndex: 3 };
    state = updateDraftOptionContent(state, 0, 'A');
    state = updateDraftOptionContent(state, 1, 'B');
    state = updateDraftOptionContent(state, 2, 'C');
    state = updateDraftOptionContent(state, 3, 'D');

    // Remove option A (index 0): option C moves from 1-based #3 to #2.
    state = removeDraftOption(state, 0);
    expect(state.correctOptionIndex).toBe(2);
    expect(state.options[state.correctOptionIndex - 1]?.content).toBe('C');

    // Remove option D (index 2): option C stays #2.
    state = removeDraftOption(state, 2);
    expect(state.correctOptionIndex).toBe(2);
    expect(state.options[state.correctOptionIndex - 1]?.content).toBe('C');
  });

  it('validates required fields and estimatedSeconds with Vietnamese messages', () => {
    const empty = createEmptyDraftState('');
    empty.estimatedSecondsText = '-5';

    const errors = validateQuestionDraft(empty);
    expect(errors.subjectId).toContain('môn học');
    expect(errors.content).toContain('nội dung câu hỏi');
    expect(errors.estimatedSeconds).toContain('1 đến 7200 giây');
    expect(Object.keys(errors.options)).toHaveLength(4);
  });

  it('maps a valid state to SaveQuestionDraftBody', () => {
    let state = createEmptyDraftState(sampleSubjects[0]?.id);
    state = {
      ...state,
      content: '  Tính $2^3$.  ',
      difficulty: 'easy',
      estimatedSecondsText: '45',
      hint: '  Nhân 2 ba lần  ',
      explanation: '  $2^3 = 8$.  ',
      correctOptionIndex: 2,
    };
    state = updateDraftOptionContent(state, 0, ' $4$ ');
    state = updateDraftOptionContent(state, 1, ' $8$ ');
    state = updateDraftOptionContent(state, 2, ' $16$ ');
    state = updateDraftOptionContent(state, 3, ' $6$ ');

    expect(validateQuestionDraft(state)).toEqual({ options: {} });
    expect(toSaveQuestionDraftBody(state)).toEqual({
      subjectId: sampleSubjects[0]?.id,
      content: 'Tính $2^3$.',
      options: ['$4$', '$8$', '$16$', '$6$'],
      correctOptionIndex: 2,
      difficulty: 'easy',
      hint: 'Nhân 2 ba lần',
      explanation: '$2^3 = 8$.',
      estimatedSeconds: 45,
    });
  });
});

describe('T023.4 QuestionDraftForm SSR rendering', () => {
  it('renders Vietnamese fields, points convention note, and live LaTeX preview', () => {
    let state = createEmptyDraftState(sampleSubjects[0]?.id);
    state = {
      ...state,
      content: 'Giá trị của $3^2 + 1$ là bao nhiêu?',
      hint: 'Tính lũy thừa trước.',
      explanation: 'Ta có $3^2 + 1 = 10$.',
      correctOptionIndex: 2,
    };
    state = updateDraftOptionContent(state, 0, '$9$');
    state = updateDraftOptionContent(state, 1, '$10$');
    state = updateDraftOptionContent(state, 2, '$11$');
    state = updateDraftOptionContent(state, 3, '$12$');

    const html = renderToStaticMarkup(
      <QuestionDraftForm
        state={state}
        subjects={sampleSubjects}
        onChange={() => {}}
        onSubmit={() => {}}
      />,
    );

    expect(html).toContain('Tạo câu hỏi nháp mới');
    expect(html).toContain('exam_questions.points');
    expect(html).toContain('T031');
    expect(html).toContain('Thêm phương án (4/8)');
    expect(html).toContain('Đáp án đúng');
    expect(html).toContain('data-preview-audience="teacher"');
    expect(html).toContain('katex');
    expect(html).toContain('Tính lũy thừa trước.');
  });

  it('renders focusable error summary and inline field alerts when invalid', () => {
    const empty = createEmptyDraftState('');
    const errors = validateQuestionDraft(empty);

    const html = renderToStaticMarkup(
      <QuestionDraftForm
        state={empty}
        subjects={sampleSubjects}
        initialErrors={errors}
        onChange={() => {}}
        onSubmit={() => {}}
      />,
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('Vui lòng chọn môn học.');
    expect(html).toContain('Vui lòng nhập nội dung câu hỏi.');
    expect(html).toContain('href="#question-content"');
    expect(html).toContain('aria-invalid="true"');
  });

  it('locks editing and explains version policy for published questions', () => {
    let state = createEmptyDraftState(sampleSubjects[0]?.id);
    state = { ...state, content: 'Câu hỏi đã xuất bản' };

    const html = renderToStaticMarkup(
      <QuestionDraftForm
        state={state}
        subjects={sampleSubjects}
        questionId="00000000-0000-4000-8000-000000002399"
        versionNo={2}
        status="published"
        readOnly
        onChange={() => {}}
        onSubmit={() => {}}
      />,
    );

    expect(html).toContain('Đã xuất bản');
    expect(html).toContain('phiên bản mới');
    expect(html).not.toContain('Lưu thay đổi bản nháp');
  });

  it('includes option letters in radio labels and maps QUESTION_SUBJECT_CONFLICT', () => {
    const state = createEmptyDraftState(sampleSubjects[0]?.id);
    const html = renderToStaticMarkup(
      <QuestionDraftForm
        state={state}
        subjects={sampleSubjects}
        onChange={() => {}}
        onSubmit={() => {}}
      />,
    );

    expect(html).toContain('<span class="sr-only">Phương án </span>A');
    expect(
      questionSaveErrorMessage(
        new QuestionRequestError('conflict', 'QUESTION_SUBJECT_CONFLICT'),
      ),
    ).toContain('Môn học đã chọn không tồn tại');
  });
});
