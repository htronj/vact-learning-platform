import {
  problemDetailsSchema,
  submitAttemptResponseSchema,
  type SubmitAttemptResponse,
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

const studentId = '00000000-0000-4000-8000-000000000001';
const attemptId = '00000000-0000-4000-8000-000000376001';

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

interface SimulatedSubmitRow {
  attempt_id: string;
  status: 'GRADED' | 'EXPIRED';
  raw_score: string;
  max_score: string;
  correct_count: number;
  wrong_count: number;
  blank_count: number;
  submitted_at: string;
  finalized_at: string;
  server_now: string;
  revision: number;
  is_replay: boolean;
}

interface SimulatorState {
  status: 'IN_PROGRESS' | 'EXPIRED' | 'GRADED';
  scored: boolean;
  expiredByDeadline: boolean;
  revision: number;
  rawScore: string;
  maxScore: string;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  submittedAt: string | null;
  finalizedAt: string | null;
  gradeCount: number;
  activeCritical: number;
  maxConcurrentCritical: number;
  receipts: Map<string, { payloadHash: string; row: SimulatedSubmitRow }>;
}

/**
 * Simulates Postgres `SELECT ... FROM core.attempts ... FOR UPDATE` inside
 * `api.submit_attempt`: guarantees request #2 arrives concurrently while
 * request #1 holds the row lock, then serializes grading so it runs once.
 */
function createLockedSubmitSimulator(options: {
  initialRevision?: number;
  expiredByDeadline?: boolean;
  rawScore?: string;
  maxScore?: string;
  correctCount?: number;
  wrongCount?: number;
  blankCount?: number;
}) {
  const state: SimulatorState = {
    status: 'IN_PROGRESS',
    scored: false,
    expiredByDeadline: options.expiredByDeadline ?? false,
    revision: options.initialRevision ?? 1,
    rawScore: options.rawScore ?? '820.00',
    maxScore: options.maxScore ?? '1200.00',
    correctCount: options.correctCount ?? 82,
    wrongCount: options.wrongCount ?? 28,
    blankCount: options.blankCount ?? 10,
    submittedAt: null,
    finalizedAt: null,
    gradeCount: 0,
    activeCritical: 0,
    maxConcurrentCritical: 0,
    receipts: new Map(),
  };

  let arrivalCount = 0;
  const bothArrived = createDeferred<void>();
  let lockTail = Promise.resolve();

  async function handleRpc(body: {
    p_attempt_id?: string;
    p_mutation_id?: string;
    p_payload_hash?: string;
  }): Promise<Response> {
    const myArrival = ++arrivalCount;
    if (myArrival === 2) {
      bothArrived.resolve();
    }

    const previous = lockTail;
    const release = createDeferred<void>();
    lockTail = previous.then(() => release.promise);

    await previous;
    state.activeCritical += 1;
    state.maxConcurrentCritical = Math.max(
      state.maxConcurrentCritical,
      state.activeCritical,
    );

    try {
      // Hold the lock until the second concurrent request has entered the RPC.
      if (myArrival === 1) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
          bothArrived.promise,
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error('Second concurrent submit never arrived')),
              2000,
            );
          }),
        ]).finally(() => {
          if (timer !== undefined) clearTimeout(timer);
        });
      }

      const mutationId = body.p_mutation_id ?? null;
      const payloadHash = body.p_payload_hash ?? null;
      const serverNow = '2026-12-31T09:00:00.000Z';

      if (mutationId !== null) {
        const existing = state.receipts.get(mutationId);
        if (existing) {
          if (existing.payloadHash !== payloadHash) {
            return Response.json(
              { code: '55000', message: 'mutation payload conflict' },
              { status: 400 },
            );
          }
          return Response.json([
            { ...existing.row, server_now: serverNow, is_replay: true },
          ]);
        }
      }

      if (state.scored) {
        const frozen: SimulatedSubmitRow = {
          attempt_id: body.p_attempt_id ?? attemptId,
          status: state.status === 'EXPIRED' ? 'EXPIRED' : 'GRADED',
          raw_score: state.rawScore,
          max_score: state.maxScore,
          correct_count: state.correctCount,
          wrong_count: state.wrongCount,
          blank_count: state.blankCount,
          submitted_at: state.submittedAt ?? serverNow,
          finalized_at: state.finalizedAt ?? serverNow,
          server_now: serverNow,
          revision: state.revision,
          is_replay: true,
        };
        if (mutationId !== null && payloadHash !== null) {
          state.receipts.set(mutationId, { payloadHash, row: frozen });
        }
        return Response.json([frozen]);
      }

      // First request to hold the lock performs grading once.
      state.gradeCount += 1;
      state.status = state.expiredByDeadline ? 'EXPIRED' : 'GRADED';
      state.scored = true;
      state.submittedAt = '2026-12-31T08:59:59.000Z';
      state.finalizedAt = '2026-12-31T08:59:59.000Z';
      state.revision += 1;

      const row: SimulatedSubmitRow = {
        attempt_id: body.p_attempt_id ?? attemptId,
        status: state.status,
        raw_score: state.rawScore,
        max_score: state.maxScore,
        correct_count: state.correctCount,
        wrong_count: state.wrongCount,
        blank_count: state.blankCount,
        submitted_at: state.submittedAt,
        finalized_at: state.finalizedAt,
        server_now: serverNow,
        revision: state.revision,
        is_replay: false,
      };

      if (mutationId !== null && payloadHash !== null) {
        state.receipts.set(mutationId, { payloadHash, row });
      }
      return Response.json([row]);
    } finally {
      state.activeCritical -= 1;
      release.resolve();
    }
  }

  return { state, handleRpc };
}

describe('T037.6 concurrent POST /api/v1/attempts/{attemptId}/submit', () => {
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  let jwks: { keys: unknown[] };
  let project: string;

  beforeAll(async () => {
    key = await generateKeyPair('ES256');
    jwks = {
      keys: [
        {
          ...(await exportJWK(key.publicKey)),
          kid: 'test-key-submit-concurrency',
          alg: 'ES256',
          use: 'sig',
        },
      ],
    };
  });

  beforeEach(() => {
    project = `https://sb-${crypto.randomUUID()}.supabase.co`;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function signToken(userId: string) {
    return new SignJWT({ sub: userId, role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key-submit-concurrency' })
      .setIssuer(`${project}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(key.privateKey);
  }

  function mockSupabase(
    handleRpc: (body: Record<string, unknown>) => Promise<Response>,
  ) {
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
      if (url.endsWith('/rest/v1/rpc/submit_attempt')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<
          string,
          unknown
        >;
        return handleRpc(body);
      }
      return new Response('unexpected', { status: 500 });
    });
  }

  function postSubmit(token: string, idempotencyKey?: string) {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    if (idempotencyKey !== undefined) {
      headers['Idempotency-Key'] = idempotencyKey;
    }
    return app.request(
      `/api/v1/attempts/${attemptId}/submit`,
      { method: 'POST', headers },
      {
        SUPABASE_URL: project,
        SUPABASE_PUBLISHABLE_KEY: 'publishable-test-key',
      },
    );
  }

  function expectIdenticalFrozenScore(
    a: SubmitAttemptResponse,
    b: SubmitAttemptResponse,
    expectedStatus: 'GRADED' | 'EXPIRED',
    expectedRevision: number,
  ) {
    expect(a.attemptId).toBe(attemptId);
    expect(b.attemptId).toBe(attemptId);
    expect(a.status).toBe(expectedStatus);
    expect(b.status).toBe(expectedStatus);
    expect(a.revision).toBe(expectedRevision);
    expect(b.revision).toBe(expectedRevision);
    expect(a.rawScore).toBe(b.rawScore);
    expect(a.maxScore).toBe(b.maxScore);
    expect(a.correctCount).toBe(b.correctCount);
    expect(a.wrongCount).toBe(b.wrongCount);
    expect(a.blankCount).toBe(b.blankCount);
    expect(a.submittedAt).toBe(b.submittedAt);
    expect(a.finalizedAt).toBe(b.finalizedAt);
    expect([a.isReplay, b.isReplay].sort()).toEqual([false, true]);
  }

  it('serializes two concurrent submits with the same Idempotency-Key and grades once', async () => {
    const simulator = createLockedSubmitSimulator({ initialRevision: 1 });
    mockSupabase(simulator.handleRpc);
    const token = await signToken(studentId);

    const [res1, res2] = await Promise.all([
      postSubmit(token, 'same-submit-key'),
      postSubmit(token, 'same-submit-key'),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(res1.headers.get('Cache-Control')).toBe('no-store');
    expect(res2.headers.get('Cache-Control')).toBe('no-store');

    const body1 = submitAttemptResponseSchema.parse(await res1.json());
    const body2 = submitAttemptResponseSchema.parse(await res2.json());
    expectIdenticalFrozenScore(body1, body2, 'GRADED', 2);
    expect(simulator.state.gradeCount).toBe(1);
    expect(simulator.state.maxConcurrentCritical).toBe(1);
    expect(simulator.state.revision).toBe(2);
    expect(simulator.state.receipts.size).toBe(1);
  });

  it('grades once for concurrent submits with different Idempotency-Keys', async () => {
    const simulator = createLockedSubmitSimulator({ initialRevision: 3 });
    mockSupabase(simulator.handleRpc);
    const token = await signToken(studentId);

    const [resA, resB] = await Promise.all([
      postSubmit(token, 'submit-key-a'),
      postSubmit(token, 'submit-key-b'),
    ]);
    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
    expect(resA.headers.get('Cache-Control')).toBe('no-store');
    expect(resB.headers.get('Cache-Control')).toBe('no-store');
    expectIdenticalFrozenScore(
      submitAttemptResponseSchema.parse(await resA.json()),
      submitAttemptResponseSchema.parse(await resB.json()),
      'GRADED',
      4,
    );
    expect(simulator.state.gradeCount).toBe(1);
    expect(simulator.state.maxConcurrentCritical).toBe(1);
    expect(simulator.state.revision).toBe(4);
    expect(simulator.state.receipts.size).toBe(2);
  });

  it('grades once for concurrent submits without Idempotency-Keys', async () => {
    const simulator = createLockedSubmitSimulator({ initialRevision: 0 });
    mockSupabase(simulator.handleRpc);
    const token = await signToken(studentId);

    const [resNoKey1, resNoKey2] = await Promise.all([
      postSubmit(token),
      postSubmit(token),
    ]);
    expect(resNoKey1.status).toBe(200);
    expect(resNoKey2.status).toBe(200);
    expect(resNoKey1.headers.get('Cache-Control')).toBe('no-store');
    expect(resNoKey2.headers.get('Cache-Control')).toBe('no-store');
    expectIdenticalFrozenScore(
      submitAttemptResponseSchema.parse(await resNoKey1.json()),
      submitAttemptResponseSchema.parse(await resNoKey2.json()),
      'GRADED',
      1,
    );
    expect(simulator.state.gradeCount).toBe(1);
    expect(simulator.state.maxConcurrentCritical).toBe(1);
    expect(simulator.state.revision).toBe(1);
    expect(simulator.state.receipts.size).toBe(0);
  });

  it('preserves EXPIRED status and grades once when two submits race after expiry', async () => {
    const simulator = createLockedSubmitSimulator({
      initialRevision: 2,
      expiredByDeadline: true,
      rawScore: '500.00',
      maxScore: '1200.00',
      correctCount: 50,
      wrongCount: 20,
      blankCount: 50,
    });
    mockSupabase(simulator.handleRpc);
    const token = await signToken(studentId);

    const [res1, res2] = await Promise.all([
      postSubmit(token, 'expired-key-1'),
      postSubmit(token, 'expired-key-2'),
    ]);
    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(res1.headers.get('Cache-Control')).toBe('no-store');
    expect(res2.headers.get('Cache-Control')).toBe('no-store');

    const body1 = submitAttemptResponseSchema.parse(await res1.json());
    const body2 = submitAttemptResponseSchema.parse(await res2.json());
    expectIdenticalFrozenScore(body1, body2, 'EXPIRED', 3);
    expect(body1.rawScore).toBe(500);
    expect(body1.maxScore).toBe(1200);
    expect(body1.correctCount).toBe(50);
    expect(body1.wrongCount).toBe(20);
    expect(body1.blankCount).toBe(50);
    expect(simulator.state.gradeCount).toBe(1);
    expect(simulator.state.maxConcurrentCritical).toBe(1);
    expect(simulator.state.revision).toBe(3);
    expect(simulator.state.receipts.size).toBe(2);
  });

  it('returns 409 ATTEMPT_MUTATION_CONFLICT without re-grading when a concurrent key collides with a different payload hash', async () => {
    const simulator = createLockedSubmitSimulator({ initialRevision: 1 });
    let callIndex = 0;
    mockSupabase(async (body) => {
      callIndex += 1;
      if (callIndex === 2) {
        return simulator.handleRpc({
          ...body,
          p_payload_hash: 'f'.repeat(64),
        });
      }
      return simulator.handleRpc(body);
    });
    const token = await signToken(studentId);

    const responses = await Promise.all([
      postSubmit(token, 'collision-key'),
      postSubmit(token, 'collision-key'),
    ]);
    const okRes = responses.find((res) => res.status === 200);
    const conflictRes = responses.find((res) => res.status === 409);

    expect(responses.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(okRes).toBeDefined();
    expect(conflictRes).toBeDefined();
    expect(okRes!.headers.get('Cache-Control')).toBe('no-store');
    expect(conflictRes!.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(conflictRes!.headers.get('Cache-Control')).toBe('no-store');

    const winner = submitAttemptResponseSchema.parse(await okRes!.json());
    expect(winner.attemptId).toBe(attemptId);
    expect(winner.status).toBe('GRADED');
    expect(winner.revision).toBe(2);
    expect(winner.isReplay).toBe(false);
    expect(problemDetailsSchema.parse(await conflictRes!.json()).code).toBe(
      'ATTEMPT_MUTATION_CONFLICT',
    );
    expect(simulator.state.gradeCount).toBe(1);
    expect(simulator.state.maxConcurrentCritical).toBe(1);
    expect(simulator.state.revision).toBe(2);
    expect(simulator.state.receipts.size).toBe(1);
  });
});
