import assert from 'node:assert/strict';
import { log } from 'node:console';
import { env } from 'node:process';
import { URL } from 'node:url';

const { T014_SUPABASE_URL, T014_PUBLISHABLE_KEY } = env;
const base = new URL(T014_SUPABASE_URL ?? '');
assert.ok(
  base.protocol === 'http:' &&
    base.hostname === '127.0.0.1' &&
    base.port === '55321' &&
    base.pathname === '/' &&
    !base.username &&
    !base.password &&
    !base.search &&
    !base.hash,
  'Use the disposable T014 local project on 127.0.0.1:55321',
);
assert.ok(
  T014_PUBLISHABLE_KEY?.startsWith('sb_publishable_'),
  'Set the local publishable key',
);

const tokens = {
  Guest: undefined,
  Student: env.T014_STUDENT_TOKEN,
  Teacher: env.T014_TEACHER_TOKEN,
  Admin: env.T014_ADMIN_TOKEN,
};
assert.ok(
  tokens.Student && tokens.Teacher && tokens.Admin,
  'Set all three fixture access tokens',
);
assert.equal(
  new Set(Object.values(tokens)).size,
  4,
  'Use a different token for each fixture',
);

async function request(
  resource,
  token,
  { schema = 'api', method = 'GET', body } = {},
) {
  return globalThis.fetch(new URL(`/rest/v1/${resource}`, base), {
    method,
    headers: {
      apikey: T014_PUBLISHABLE_KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      [method === 'GET' ? 'Accept-Profile' : 'Content-Profile']: schema,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: globalThis.AbortSignal.timeout(10000),
  });
}

let passed = 0;
for (const [role, token] of Object.entries(tokens)) {
  const fixtures = await request('preview_examples?select=id,title', token);
  assert.equal(
    fixtures.status,
    200,
    `${role} can read synthetic preview examples`,
  );
  assert.ok(
    (await fixtures.json()).length > 0,
    'Seed the synthetic preview examples',
  );
  passed++;

  const write = await request('preview_examples', token, {
    method: 'POST',
    body: { id: 1414, title: 'T014 synthetic fixture' },
  });
  assert.equal(
    write.status,
    role === 'Guest' ? 401 : 403,
    `${role} cannot write preview examples`,
  );
  passed++;

  for (const roleName of ['Student', 'Teacher', 'Admin']) {
    const result = await request('rpc/has_current_role', token, {
      method: 'POST',
      body: { role_name: roleName },
    });
    if (token) {
      assert.equal(
        result.status,
        200,
        `${role} can check their own ${roleName} assignment`,
      );
      assert.equal(
        await result.json(),
        roleName === role,
        `${role} role lookup for ${roleName}`,
      );
    } else {
      assert.equal(result.status, 401, 'Guest cannot execute the role check');
    }
    passed++;
  }

  for (const table of [
    'profiles',
    'roles',
    'user_roles',
    'student_settings',
    'preview_examples',
  ]) {
    for (const method of ['GET', 'POST']) {
      const response = await request(table, token, {
        schema: 'core',
        method,
        body: method === 'POST' ? {} : undefined,
      });
      assert.equal(
        response.status,
        406,
        `${role} cannot ${method} core.${table}`,
      );
      assert.equal((await response.json()).code, 'PGRST106');
      passed++;
    }
  }

  for (const fn of ['has_role', 'provision_identity']) {
    const response = await request(`rpc/${fn}`, token, {
      schema: 'private',
      method: 'POST',
      body: {},
    });
    assert.equal(response.status, 406, `${role} cannot invoke private.${fn}`);
    assert.equal((await response.json()).code, 'PGRST106');
    passed++;
  }
}

log(`T014 Data API: ${passed} permission cases passed`);
