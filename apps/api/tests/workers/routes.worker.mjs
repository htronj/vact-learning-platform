import {
  authSessionResponseSchema,
  problemDetailsSchema,
  resourceSearchResponseSchema,
  saveAttemptAnswersResponseSchema,
  startAttemptResponseSchema,
  submitAttemptResponseSchema,
} from '@vact/contracts';
import { env, exports } from 'cloudflare:workers';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { expectDocumentedResponse } from './response-contract.mjs';

const userId = '00000000-0000-4000-8000-000000000001';
const examId = '00000000-0000-4000-8000-000000063001';
const examVersionId = '00000000-0000-4000-8000-000000063002';
const attemptId = '00000000-0000-4000-8000-000000063003';
const questionId = '00000000-0000-4000-8000-000000063004';
const optionId = '00000000-0000-4000-8000-000000063005';
const otherOptionId = '00000000-0000-4000-8000-000000063006';
const serverNow = '2026-12-30T08:00:00.000Z';
const attemptPath = `/api/v1/attempts/${attemptId}`;
const baseUrl = 'https://worker.test';

const rpcResponses = {
  get_attempt_shuffle_seed: {
    exam_version_id: examVersionId,
    sections: [
      {
        sort_order: 1,
        questions: [
          {
            exam_question_id: questionId,
            group_version_id: null,
            option_ids: [optionId, otherOptionId],
          },
        ],
      },
    ],
  },
  start_attempt: [
    {
      attempt_id: attemptId,
      exam_id: examId,
      exam_version_id: examVersionId,
      mode: 'EXAM',
      status: 'IN_PROGRESS',
      started_at: serverNow,
      expires_at: '2026-12-30T08:45:00.000Z',
      server_now: serverNow,
      max_score: '10.00',
      revision: 0,
      question_count: 1,
      is_replay: false,
    },
  ],
  save_attempt_answers: [
    {
      outcome: 'SAVED',
      attempt_id: attemptId,
      status: 'IN_PROGRESS',
      revision: 1,
      server_now: serverNow,
      saved_count: 1,
      is_replay: false,
    },
  ],
  submit_attempt: [
    {
      attempt_id: attemptId,
      status: 'GRADED',
      raw_score: '10.00',
      max_score: '10.00',
      correct_count: 1,
      wrong_count: 0,
      blank_count: 0,
      submitted_at: serverNow,
      finalized_at: serverNow,
      server_now: serverNow,
      revision: 2,
      is_replay: false,
    },
  ],
  search_resources: [
    {
      id: '00000000-0000-4000-8000-000000063007',
      title: 'Đề cương Hình học',
      description: null,
      resource_type: 'document',
      file_type: 'application/pdf',
      file_size: 120_000,
      created_at: serverNow,
      bookmarked: false,
      total_count: 1,
    },
  ],
};

let token;
let jwks;

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair('ES256');
  const kid = 'worker-test-key';
  jwks = { keys: [{ ...(await exportJWK(publicKey)), kid, alg: 'ES256' }] };
  token = await new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'ES256', kid })
    .setSubject(userId)
    .setIssuer(`${env.SUPABASE_URL}/auth/v1`)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey);
});

afterEach(() => vi.restoreAllMocks());

function workerRequest(method, path, body, authToken) {
  const headers = new globalThis.Headers();
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`);

  return exports.default.fetch(
    new globalThis.Request(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}

const cases = [
  {
    method: 'GET',
    path: '/api/v1/auth/session',
    status: 200,
    schema: authSessionResponseSchema,
    data: { userId },
  },
  {
    method: 'POST',
    path: '/api/v1/attempts',
    body: { examId },
    status: 201,
    schema: startAttemptResponseSchema,
    data: { attemptId, revision: 0 },
  },
  {
    method: 'PUT',
    path: `${attemptPath}/answers`,
    documentedPath: '/api/v1/attempts/{attemptId}/answers',
    body: {
      expectedRevision: 0,
      mutationId: 'save-one',
      items: [
        {
          attemptQuestionId: questionId,
          selectedOptionId: optionId,
          isMarked: false,
        },
      ],
    },
    status: 200,
    schema: saveAttemptAnswersResponseSchema,
    data: { attemptId, revision: 1, savedCount: 1 },
  },
  {
    method: 'POST',
    path: `${attemptPath}/submit`,
    documentedPath: '/api/v1/attempts/{attemptId}/submit',
    status: 200,
    schema: submitAttemptResponseSchema,
    data: { attemptId, rawScore: 10, maxScore: 10 },
  },
  {
    method: 'GET',
    path: '/api/v1/resources',
    status: 200,
    schema: resourceSearchResponseSchema,
    data: {
      items: [{ title: 'Đề cương Hình học', fileSize: 120_000 }],
      totalItems: 1,
    },
  },
];

it('serves authenticated routes and matches their documented responses', async () => {
  const calls = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new globalThis.Request(input, init);
    const url = new globalThis.URL(request.url);
    expect(url.origin).toBe(env.SUPABASE_URL);
    if (url.pathname === '/auth/v1/.well-known/jwks.json') {
      return globalThis.Response.json(jwks);
    }
    expect(request.headers.get('Authorization') === `Bearer ${token}`).toBe(
      true,
    );
    const rpc = url.pathname.split('/').at(-1);
    expect(Object.hasOwn(rpcResponses, rpc)).toBe(true);
    calls.push(rpc);
    return globalThis.Response.json(rpcResponses[rpc]);
  });
  const document = await (
    await workerRequest('GET', '/api/v1/openapi.json')
  ).json();
  expect(document.openapi).toBe('3.1.0');

  for (const {
    method,
    path,
    documentedPath,
    body,
    status,
    schema,
    data,
  } of cases) {
    const response = await workerRequest(method, path, body, token);
    expect(response.status, `${method} ${path}`).toBe(status);
    const payload = await expectDocumentedResponse(
      document,
      documentedPath ?? path,
      method,
      response,
    );
    expect(schema.parse(payload)).toMatchObject(data);
  }
  expect(calls).toEqual(Object.keys(rpcResponses));
});

it('returns the documented 401 for each protected route without a token', async () => {
  const downstream = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(
      new Error('Unauthorized requests must not reach Supabase'),
    );
  const document = await (
    await workerRequest('GET', '/api/v1/openapi.json')
  ).json();

  for (const { method, path, documentedPath, body } of cases) {
    const response = await workerRequest(method, path, body);
    expect(response.status, `${method} ${path}`).toBe(401);
    const payload = await expectDocumentedResponse(
      document,
      documentedPath ?? path,
      method,
      response,
    );
    expect(problemDetailsSchema.parse(payload).code).toBe('UNAUTHORIZED');
  }
  expect(downstream).not.toHaveBeenCalled();
});
