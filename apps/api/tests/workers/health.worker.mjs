import { healthResponseSchema } from '@vact/contracts';
import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { expectDocumentedResponse } from './response-contract.mjs';

it('serves health through the Worker entrypoint with test bindings', async () => {
  expect(env.API_DOCS_ENABLED).toBe('true');
  const response = await exports.default.fetch(
    'https://worker.test/api/v1/health',
  );
  expect(response.status).toBe(200);
  expect(healthResponseSchema.parse(await response.json()).status).toBe('ok');
});

it('rejects a response whose body has drifted from its OpenAPI schema', async () => {
  const docResponse = await exports.default.fetch(
    'https://worker.test/api/v1/openapi.json',
  );
  const document = await docResponse.json();
  const invalid = globalThis.Response.json({ status: 'ok', time: 0 });
  await expect(
    expectDocumentedResponse(document, '/api/v1/health', 'GET', invalid),
  ).rejects.toThrow('Response differs from OpenAPI');
});
