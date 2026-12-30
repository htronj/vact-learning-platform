const subjectId = '00000000-0000-4000-8000-000000001700';
export const questionId = '00000000-0000-4000-8000-000000002450';
export const v1Id = '00000000-0000-4000-8000-000000002451';
export const v2Id = '00000000-0000-4000-8000-000000002452';
const stamp = '2026-12-25T06:00:00+00:00';

export const versionHistoryRows = [
  {
    question_version_id: v2Id,
    version_no: 2,
    version_status: 'published',
    subject_id: subjectId,
    content: 'V2 revised prompt: $1 + 2 = ?$',
    difficulty: 'medium',
    explanation: 'V2 explanation: 1 + 2 = 3',
    hint: 'V2 hint',
    estimated_seconds: 45,
    created_at: stamp,
    options: ['$2$', '$3$', '$4$', '$5$'].map((content, idx) => ({
      id: `00000000-0000-4000-8000-00000000247${idx + 1}`,
      content,
      sortOrder: idx + 1,
    })),
    correct_option_index: 2,
  },
  {
    question_version_id: v1Id,
    version_no: 1,
    version_status: 'archived',
    subject_id: subjectId,
    content: 'V1 historical prompt: $1 + 1 = ?$',
    difficulty: 'easy',
    explanation: 'V1 explanation: 1 + 1 = 2',
    hint: 'V1 hint',
    estimated_seconds: 30,
    created_at: stamp,
    options: ['$2$', '$3$', '$4$', '$5$'].map((content, idx) => ({
      id: `00000000-0000-4000-8000-00000000246${idx + 1}`,
      content,
      sortOrder: idx + 1,
    })),
    correct_option_index: 1,
  },
];
