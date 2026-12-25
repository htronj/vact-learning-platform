import {
  problemDetailsSchema,
  questionVersionsResponseSchema,
  type QuestionVersion,
} from '@vact/contracts';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import app from './index';

type Role = 'Student' | 'Teacher' | 'Admin';

interface AttemptAnswerSnapshot {
  attemptId: string;
  questionVersionId: string;
  selectedOptionId: string | null;
  points: number;
}

interface GradedAttemptResult {
  attemptId: string;
  questionVersionId: string;
  status: 'correct' | 'wrong' | 'blank';
  awardedPoints: number;
  content: string;
}

const subjectId = '00000000-0000-4000-8000-000000001700';
const questionId = '00000000-0000-4000-8000-000000002450';
const v1Id = '00000000-0000-4000-8000-000000002451';
const v2Id = '00000000-0000-4000-8000-000000002452';
const teacherId = '00000000-0000-4000-8000-000000000003';
const studentId = '00000000-0000-4000-8000-000000000001';
const stamp = '2026-12-25T06:00:00+00:00';

function gradePinnedAnswer(
  versions: QuestionVersion[],
  answer: AttemptAnswerSnapshot,
): GradedAttemptResult {
  const version = versions.find(
    (item) => item.questionVersionId === answer.questionVersionId,
  );
  if (!version) {
    throw new Error(`Missing pinned version ${answer.questionVersionId}`);
  }
  if (answer.selectedOptionId === null) {
    return {
      attemptId: answer.attemptId,
      questionVersionId: version.questionVersionId,
      status: 'blank',
      awardedPoints: 0,
      content: version.content,
    };
  }
  const correctOption = version.options.find(
    (opt) => opt.sortOrder === version.correctOptionIndex,
  );
  if (!correctOption) {
    throw new Error(`Missing correct option for ${version.questionVersionId}`);
  }
  const isCorrect = answer.selectedOptionId === correctOption.id;
  return {
    attemptId: answer.attemptId,
    questionVersionId: version.questionVersionId,
    status: isCorrect ? 'correct' : 'wrong',
    awardedPoints: isCorrect ? answer.points : 0,
    content: version.content,
  };
}

describe('T024.4 question version history & pinned grading contract', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-vh',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://vh-${crypto.randomUUID()}.supabase.co`;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function tokenFor(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-vh' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(key.privateKey);
  }

  function mockSupabase(role: Role) {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        return Response.json(jwks);
      }
      if (url.includes('/rest/v1/rpc/has_current_role')) {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as {
          role_name?: string;
        };
        return Response.json(parsed.role_name === role);
      }
      if (url.endsWith('/rest/v1/rpc/list_question_versions')) {
        return Response.json([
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
        ]);
      }
      return Response.json({ message: 'unexpected' }, { status: 500 });
    });
  }

  function env() {
    return {
      SUPABASE_URL: project,
      SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
    };
  }

  it('keeps V1 content and grading pinned to V1 answer key after V2 is published', async () => {
    mockSupabase('Teacher');
    const token = await tokenFor(teacherId);

    const res = await app.request(
      `/api/v1/admin/questions/${questionId}/versions`,
      { headers: { Authorization: `Bearer ${token}` } },
      env(),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');

    const payload = questionVersionsResponseSchema.parse(await res.json());
    expect(payload.items).toHaveLength(2);

    const v2 = payload.items.find((item) => item.versionNo === 2);
    const v1 = payload.items.find((item) => item.versionNo === 1);
    expect(v2).toBeDefined();
    expect(v1).toBeDefined();
    expect(v2?.versionStatus).toBe('published');
    expect(v2?.correctOptionIndex).toBe(2);
    expect(v1?.versionStatus).toBe('archived');
    expect(v1?.correctOptionIndex).toBe(1);

    const v1OptionIds = new Set(v1!.options.map((opt) => opt.id));
    expect(v2!.options.every((opt) => !v1OptionIds.has(opt.id))).toBe(true);

    const v1OptA = v1!.options.find((opt) => opt.sortOrder === 1)!;
    const v1OptB = v1!.options.find((opt) => opt.sortOrder === 2)!;
    const v2OptA = v2!.options.find((opt) => opt.sortOrder === 1)!;
    const v2OptB = v2!.options.find((opt) => opt.sortOrder === 2)!;

    const gradedOldCorrect = gradePinnedAnswer(payload.items, {
      attemptId: 'old-v1-a',
      questionVersionId: v1Id,
      selectedOptionId: v1OptA.id,
      points: 10,
    });
    const gradedOldWrong = gradePinnedAnswer(payload.items, {
      attemptId: 'old-v1-b',
      questionVersionId: v1Id,
      selectedOptionId: v1OptB.id,
      points: 10,
    });
    const gradedOldCrossVersionOptB = gradePinnedAnswer(payload.items, {
      attemptId: 'old-v1-cross-v2-b',
      questionVersionId: v1Id,
      selectedOptionId: v2OptB.id,
      points: 10,
    });
    const gradedOldBlank = gradePinnedAnswer(payload.items, {
      attemptId: 'old-v1-blank',
      questionVersionId: v1Id,
      selectedOptionId: null,
      points: 10,
    });
    const gradedNewCorrect = gradePinnedAnswer(payload.items, {
      attemptId: 'new-v2-b',
      questionVersionId: v2Id,
      selectedOptionId: v2OptB.id,
      points: 10,
    });
    const gradedNewWrong = gradePinnedAnswer(payload.items, {
      attemptId: 'new-v2-a',
      questionVersionId: v2Id,
      selectedOptionId: v2OptA.id,
      points: 10,
    });

    expect(gradedOldCorrect).toEqual({
      attemptId: 'old-v1-a',
      questionVersionId: v1Id,
      status: 'correct',
      awardedPoints: 10,
      content: 'V1 historical prompt: $1 + 1 = ?$',
    });
    expect(gradedOldWrong).toEqual({
      attemptId: 'old-v1-b',
      questionVersionId: v1Id,
      status: 'wrong',
      awardedPoints: 0,
      content: 'V1 historical prompt: $1 + 1 = ?$',
    });
    expect(gradedOldCrossVersionOptB).toEqual({
      attemptId: 'old-v1-cross-v2-b',
      questionVersionId: v1Id,
      status: 'wrong',
      awardedPoints: 0,
      content: 'V1 historical prompt: $1 + 1 = ?$',
    });
    expect(gradedOldBlank).toEqual({
      attemptId: 'old-v1-blank',
      questionVersionId: v1Id,
      status: 'blank',
      awardedPoints: 0,
      content: 'V1 historical prompt: $1 + 1 = ?$',
    });
    expect(gradedNewCorrect).toEqual({
      attemptId: 'new-v2-b',
      questionVersionId: v2Id,
      status: 'correct',
      awardedPoints: 10,
      content: 'V2 revised prompt: $1 + 2 = ?$',
    });
    expect(gradedNewWrong).toEqual({
      attemptId: 'new-v2-a',
      questionVersionId: v2Id,
      status: 'wrong',
      awardedPoints: 0,
      content: 'V2 revised prompt: $1 + 2 = ?$',
    });
  });

  it('blocks Student and unauthenticated callers from reading historical version answer keys', async () => {
    mockSupabase('Student');
    const studentToken = await tokenFor(studentId);

    const noAuth = await app.request(
      `/api/v1/admin/questions/${questionId}/versions`,
      {},
      env(),
    );
    expect(noAuth.status).toBe(401);
    expect(noAuth.headers.get('content-type')).toContain(
      'application/problem+json',
    );
    const noAuthBody = problemDetailsSchema.parse(await noAuth.json());
    expect(JSON.stringify(noAuthBody)).not.toContain('correctOptionIndex');
    expect(JSON.stringify(noAuthBody)).not.toContain('options');

    const studentRes = await app.request(
      `/api/v1/admin/questions/${questionId}/versions`,
      { headers: { Authorization: `Bearer ${studentToken}` } },
      env(),
    );
    expect(studentRes.status).toBe(403);
    expect(studentRes.headers.get('content-type')).toContain(
      'application/problem+json',
    );
    const studentBody = problemDetailsSchema.parse(await studentRes.json());
    expect(JSON.stringify(studentBody)).not.toContain('correctOptionIndex');
    expect(JSON.stringify(studentBody)).not.toContain('options');
  });
});
