import {
  problemDetailsSchema,
  questionVersionsResponseSchema,
  type QuestionVersion,
} from '@vact/contracts';
import {
  questionId,
  v1Id,
  v2Id,
  versionHistoryRows,
} from '@vact/shared/fixtures/versioned-attempt';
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
import { gradeAttemptAnswers } from './modules/assessment/scoring';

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

const teacherId = '00000000-0000-4000-8000-000000000003';
const studentId = '00000000-0000-4000-8000-000000000001';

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
  const correctOption = version.options.find(
    (opt) => opt.sortOrder === version.correctOptionIndex,
  );
  const result = gradeAttemptAnswers(
    [
      {
        id: version.questionVersionId,
        points: answer.points,
        optionIds: version.options.map((option) => option.id),
        correctOptionId: correctOption?.id,
      },
    ],
    [
      {
        attemptQuestionId: answer.questionVersionId,
        selectedOptionId: answer.selectedOptionId,
      },
    ],
  );
  const item = result.items[0];
  if (!item) throw new Error('Missing graded item for pinned version');

  return {
    attemptId: answer.attemptId,
    questionVersionId: version.questionVersionId,
    status: item.outcome,
    awardedPoints: item.awardedPoints,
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
        return Response.json(versionHistoryRows);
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
    expect(() =>
      gradePinnedAnswer(payload.items, {
        attemptId: 'old-v1-cross-v2-b',
        questionVersionId: v1Id,
        selectedOptionId: v2OptB.id,
        points: 10,
      }),
    ).toThrow(expect.objectContaining({ code: 'INVALID_OPTION' }));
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
    expect(
      gradePinnedAnswer(payload.items, {
        attemptId: 'new-v2-blank',
        questionVersionId: v2Id,
        selectedOptionId: null,
        points: 10,
      }),
    ).toEqual({
      attemptId: 'new-v2-blank',
      questionVersionId: v2Id,
      status: 'blank',
      awardedPoints: 0,
      content: 'V2 revised prompt: $1 + 2 = ?$',
    });
    expect(() =>
      gradePinnedAnswer(payload.items, {
        attemptId: 'new-v2-cross-v1-a',
        questionVersionId: v2Id,
        selectedOptionId: v1OptA.id,
        points: 10,
      }),
    ).toThrow(expect.objectContaining({ code: 'INVALID_OPTION' }));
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
