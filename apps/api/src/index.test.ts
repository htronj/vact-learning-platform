import {
  healthResponseSchema,
  previewExamplesResponseSchema,
  problemDetailsSchema,
} from '@vact/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import app from './index';

describe('API foundation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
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

  it('reads and returns synthetic examples through the Supabase Data API', async () => {
    const items = [{ id: 1, title: 'Ví dụ' }];
    const fetch =
      vi.fn<
        (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
      >();
    fetch.mockResolvedValue(Response.json(items));
    vi.stubGlobal('fetch', fetch);

    const response = await app.request('/api/v1/preview/examples', undefined, {
      SUPABASE_URL: 'https://preview.example.test',
      SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(previewExamplesResponseSchema.parse(await response.json())).toEqual({
      items,
    });
    expect(fetch).toHaveBeenCalledOnce();
    const [input, init] = fetch.mock.calls[0];
    const request = new Request(input, init);
    expect(new URL(request.url).pathname).toBe('/rest/v1/preview_examples');
    expect(request.headers.get('Accept-Profile')).toBe('api');
  });

  it('returns safe Problem Details when the Supabase preview bindings are missing', async () => {
    const response = await app.request('/api/v1/preview/examples');

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      title: 'Internal server error',
      status: 500,
      code: 'INTERNAL_ERROR',
      requestId: response.headers.get('X-Request-Id'),
    });
  });

  it('documents the versioned health and preview examples endpoints', async () => {
    const response = await app.request('/api/v1/openapi.json');

    expect(response.status).toBe(200);
    const document: unknown = await response.json();
    expect(document).toHaveProperty(['paths', '/api/v1/health', 'get']);
    expect(document).toHaveProperty([
      'paths',
      '/api/v1/preview/examples',
      'get',
      'responses',
      '200',
      'content',
      'application/json',
    ]);
    expect(document).toHaveProperty([
      'paths',
      '/api/v1/preview/examples',
      'get',
      'responses',
      '500',
      'content',
      'application/problem+json',
    ]);
  });

  it('serves Swagger UI only when enabled', async () => {
    expect((await app.request('/api/v1/docs')).status).toBe(404);

    const response = await app.request('/api/v1/docs', undefined, {
      API_DOCS_ENABLED: 'true',
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('/api/v1/openapi.json');
  });
});
