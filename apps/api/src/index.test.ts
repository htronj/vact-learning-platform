import { healthResponseSchema, problemDetailsSchema } from '@vact/contracts';
import { describe, expect, it } from 'vitest';
import app from './index';

describe('API foundation', () => {
  it('serves the versioned health endpoint', async () => {
    const response = await app.request('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.headers.get('X-Request-Id')).toMatch(/^[0-9a-f-]{36}$/);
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
