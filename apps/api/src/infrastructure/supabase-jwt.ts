import { authSessionResponseSchema } from '@vact/contracts';
import { createRemoteJWKSet, errors, jwtVerify } from 'jose';

export type SupabaseJwtBindings = {
  SUPABASE_URL?: string;
  SUPABASE_AUTH_AUDIENCE?: string;
};

let cached:
  { issuer: string; keys: ReturnType<typeof createRemoteJWKSet> } | undefined;

function readIssuer(value: string | undefined) {
  const url = new URL(value ?? '');
  const local =
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    (!local && url.protocol !== 'https:') ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('Invalid Supabase project URL');
  }
  return `${url.origin}/auth/v1`;
}

export async function verifySupabaseToken(
  token: string,
  env?: SupabaseJwtBindings,
) {
  const issuer = readIssuer(env?.SUPABASE_URL);
  if (cached?.issuer !== issuer) {
    cached = {
      issuer,
      keys: createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`), {
        timeoutDuration: 5000,
        cooldownDuration: 30_000,
        cacheMaxAge: 600_000,
      }),
    };
  }

  const { payload } = await jwtVerify(token, cached.keys, {
    algorithms: ['ES256', 'RS256'],
    issuer,
    audience: env?.SUPABASE_AUTH_AUDIENCE?.trim() || 'authenticated',
    requiredClaims: ['exp', 'sub'],
  });
  const subject = authSessionResponseSchema.shape.userId.safeParse(payload.sub);
  if (!subject.success) throw new errors.JWTInvalid('Invalid subject');
  return subject.data;
}

export function isRejectedToken(error: unknown) {
  return (
    error instanceof errors.JWTExpired ||
    error instanceof errors.JWTClaimValidationFailed ||
    error instanceof errors.JWTInvalid ||
    error instanceof errors.JWSInvalid ||
    error instanceof errors.JOSEAlgNotAllowed ||
    error instanceof errors.JWSSignatureVerificationFailed ||
    error instanceof errors.JWKSNoMatchingKey ||
    error instanceof errors.JWKSMultipleMatchingKeys ||
    error instanceof errors.JOSENotSupported
  );
}
