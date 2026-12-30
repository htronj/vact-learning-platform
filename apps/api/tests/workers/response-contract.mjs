import { Validator } from '@cfworker/json-schema';
import { expect } from 'vitest';

/** Validates the actual payload with the schema for its HTTP status and media type. */
export async function expectDocumentedResponse(
  document,
  path,
  method,
  response,
) {
  const mediaType = response.headers.get('Content-Type')?.split(';')[0];
  const schema =
    document.paths[path]?.[method.toLowerCase()]?.responses[response.status]
      ?.content?.[mediaType]?.schema;
  const label = `${method} ${path} ${response.status} ${mediaType}`;
  expect(schema, `Missing OpenAPI response for ${label}`).toBeDefined();
  const payload = await response.json();
  const validator = new Validator(
    { ...schema, components: document.components },
    '2020-12',
  );
  const result = validator.validate(payload);
  expect(result.errors, `Response differs from OpenAPI for ${label}`).toEqual(
    [],
  );
  return payload;
}
