import { healthResponseSchema, problemDetailsSchema } from '@vact/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import app from './index';

describe('API foundation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('serves the versioned health endpoint', async () => {
    const requestLog = vi.spyOn(console, 'info').mockImplementation(() => {});
    const response = await app.request('/api/v1/health?private=test-value', {
      headers: { Authorization: 'Bearer test-token' },
    });

    expect(response.status).toBe(200);
    const requestId = response.headers.get('X-Request-Id');
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(requestLog.mock.calls).toEqual([
      ['API request completed', { requestId, method: 'GET', status: 200 }],
    ]);
    expect(healthResponseSchema.parse(await response.json()).status).toBe('ok');
  });

  it('keeps the original health endpoint available', async () => {
    const response = await app.request('/api/health');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('returns Problem Details for unknown routes', async () => {
    const response = await app.request('/api/v1/missing');

    expect(response.status).toBe(404);
    expect(response.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    expect(problemDetailsSchema.parse(await response.json())).toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      requestId: response.headers.get('X-Request-Id'),
    });
  });

  it('returns safe Problem Details and correlates logs for unexpected errors', async () => {
    const requestLog = vi.spyOn(console, 'info').mockImplementation(() => {});
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Date.prototype, 'toISOString').mockImplementationOnce(() => {
      throw new Error('Internal test detail');
    });

    const response = await app.request('/api/v1/health');
    const requestId = response.headers.get('X-Request-Id');

    expect(response.status).toBe(500);
    expect(response.headers.get('Content-Type')).toContain(
      'application/problem+json',
    );
    const body = await response.json();
    const problem = problemDetailsSchema.parse(body);
    expect(problem).toEqual({
      title: 'Internal server error',
      status: 500,
      code: 'INTERNAL_ERROR',
      requestId,
    });
    expect(body).toEqual(problem);
    expect(errorLog.mock.calls).toEqual([
      ['Unhandled API error', { requestId }],
    ]);
    expect(requestLog.mock.calls).toEqual([
      ['API request completed', { requestId, method: 'GET', status: 500 }],
    ]);
  });

  it('documents the versioned health endpoint', async () => {
    const response = await app.request('/api/v1/openapi.json');

    expect(response.status).toBe(200);
    expect(await response.json()).toHaveProperty([
      'paths',
      '/api/v1/health',
      'get',
    ]);
  });
});
