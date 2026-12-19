// T020.8: live permission check for stored library files on a local stack.
//
// Run against `supabase start` (127.0.0.1:54321) and `wrangler dev`
// (127.0.0.1:8787) with SUPABASE_SECRET_KEY in apps/api/.dev.vars. Set
// T020_PUBLISHABLE_KEY plus access tokens for the seeded teacher (owner and
// control account) and a student outside the resource scope:
//   T020_TEACHER_TOKEN, T020_STUDENT_TOKEN
// The script uploads one synthetic PDF as the teacher. The file stays ready
// and unpublished, so only its owner (and Admin) may open it. Tokens and
// signed URLs are never printed.
import assert from 'node:assert/strict';
import { log } from 'node:console';
import { env } from 'node:process';
import { URL } from 'node:url';

const storageBase = new URL('http://127.0.0.1:54321');
const apiBase = new URL('http://127.0.0.1:8787');
const { T020_PUBLISHABLE_KEY, T020_TEACHER_TOKEN, T020_STUDENT_TOKEN } = env;
assert.ok(
  T020_PUBLISHABLE_KEY?.startsWith('sb_publishable_'),
  'Set the local publishable key',
);
assert.ok(
  T020_TEACHER_TOKEN && T020_STUDENT_TOKEN,
  'Set the teacher and student access tokens',
);
// assert.ok keeps tokens out of the AssertionError if this fails.
assert.ok(T020_TEACHER_TOKEN !== T020_STUDENT_TOKEN, 'Use two accounts');

const timeout = () => globalThis.AbortSignal.timeout(10000);
const bearer = (token) => (token ? { Authorization: `Bearer ${token}` } : {});

function api(path, token, { method = 'GET', body } = {}) {
  return globalThis.fetch(new URL(path, apiBase), {
    method,
    headers: { ...bearer(token), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'manual',
    signal: timeout(),
  });
}

function storage(path, token, { method = 'GET', body } = {}) {
  return globalThis.fetch(new URL(path, storageBase), {
    method,
    headers: {
      apikey: T020_PUBLISHABLE_KEY,
      ...bearer(token),
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'manual',
    signal: timeout(),
  });
}

// Storage answers refusals with 4xx; a 5xx or route error must not count.
const denied4xx = (status) => status >= 400 && status < 500;

let passed = 0;
function check(condition, message) {
  assert.ok(condition, message);
  passed++;
}

// A minimal one-page PDF; the server checks the signature, not the layout.
const pdf = new globalThis.TextEncoder().encode(
  '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n',
);

function parseUrl(value, message) {
  try {
    return new URL(value);
  } catch {
    // Never echo the raw value: it may be a signed URL.
    return assert.fail(message);
  }
}

const run = globalThis.crypto.randomUUID();

async function uploadFixture(n) {
  const started = await api(
    '/api/v1/admin/resources/upload-url',
    T020_TEACHER_TOKEN,
    {
      method: 'POST',
      body: {
        title: `T020.8 private permission fixture ${run} ${n}`,
        resourceType: 'document',
        fileType: 'application/pdf',
        fileSize: pdf.byteLength,
      },
    },
  );
  assert.equal(started.status, 201, 'The teacher can start an upload');
  const { resourceId, uploadUrl } = await started.json();
  // Stop before sending anything if the API points at a non-local Storage.
  assert.ok(
    parseUrl(uploadUrl, 'Invalid upload URL').origin === storageBase.origin,
    'Upload only to the local Storage on 127.0.0.1:54321',
  );
  const uploaded = await globalThis.fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/pdf' },
    body: pdf,
    signal: timeout(),
  });
  assert.ok(uploaded.ok, 'The signed upload succeeds');
  const confirmed = await api(
    `/api/v1/admin/resources/${resourceId}/confirm`,
    T020_TEACHER_TOKEN,
    { method: 'POST' },
  );
  assert.equal(confirmed.status, 200, 'The upload passes the file check');
  assert.equal((await confirmed.json()).status, 'ready');
  return resourceId;
}

const sameBytes = async (response) =>
  new Uint8Array(await response.arrayBuffer()).every((b, i) => b === pdf[i]);

const resourceId = await uploadFixture(1);
const otherResourceId = await uploadFixture(2);

const accessPath = `/api/v1/resources/${resourceId}/access-url`;

// Control: the owner receives a short-lived URL and can download the file.
const control = await api(accessPath, T020_TEACHER_TOKEN);
check(control.status === 200, 'The owner receives an access URL');
check(
  control.headers.get('Cache-Control') === 'private, no-store',
  'Access URLs are never cached',
);
const { url: signed } = await control.json();
const signedUrl = parseUrl(signed, 'Invalid access URL');
const prefix = '/storage/v1/object/sign/documents/';
check(
  signedUrl.origin === storageBase.origin &&
    signedUrl.pathname.startsWith(prefix),
  'The URL is signed for the documents bucket on the Storage origin',
);
const key = signedUrl.pathname.slice(prefix.length);
check(
  signedUrl.searchParams.has('download'),
  'The download URL asks for an attachment',
);
const download = await globalThis.fetch(signedUrl, { signal: timeout() });
check(download.status === 200, 'The owner can download the file');
check(
  /^attachment/i.test(download.headers.get('Content-Disposition') ?? ''),
  'The download is served as an attachment',
);
check(await sameBytes(download), 'The download returns the uploaded bytes');

// PDFs may also be viewed inline (owner decision, 19/12/2026).
const preview = await api(`${accessPath}?purpose=preview`, T020_TEACHER_TOKEN);
check(preview.status === 200, 'The owner can preview the PDF');
const previewUrl = parseUrl((await preview.json()).url, 'Invalid preview URL');
check(
  previewUrl.origin === storageBase.origin &&
    previewUrl.pathname === signedUrl.pathname &&
    previewUrl.searchParams.has('token') &&
    !previewUrl.searchParams.has('download'),
  'The preview URL signs the same file without the attachment option',
);
const viewed = await globalThis.fetch(previewUrl, { signal: timeout() });
check(
  viewed.status === 200 &&
    viewed.headers.get('Content-Type') === 'application/pdf' &&
    !/attachment/i.test(viewed.headers.get('Content-Disposition') ?? ''),
  'The preview is served inline as a PDF',
);
check(await sameBytes(viewed), 'The preview returns the uploaded bytes');

// Outsider: same id, no URL, and no way around the API to the bytes, even
// with the storage key leaked from the control response.
for (const [label, token] of [
  ['A student outside the scope', T020_STUDENT_TOKEN],
  ['A guest', undefined],
]) {
  const expected = token ? 404 : 401;
  for (const query of ['', '?purpose=preview']) {
    const denied = await api(`${accessPath}${query}`, token);
    check(
      denied.status === expected,
      `${label} gets ${expected} for access${query}`,
    );
    const text = await denied.text();
    check(
      !text.includes('/storage/') && !text.includes('token='),
      `${label} receives no signed URL for access${query}`,
    );
  }

  for (const path of [
    `/storage/v1/object/authenticated/documents/${key}`,
    `/storage/v1/object/public/documents/${key}`,
    `/storage/v1/object/documents/${key}`,
  ]) {
    const direct = await storage(path, token);
    check(
      denied4xx(direct.status),
      `${label} cannot read ${path.split('/')[4]}`,
    );
    await direct.body?.cancel();
  }
  const sign = await storage(
    `/storage/v1/object/sign/documents/${key}`,
    token,
    {
      method: 'POST',
      body: { expiresIn: 60 },
    },
  );
  check(denied4xx(sign.status), `${label} cannot sign the object itself`);
  const signBody = await sign.text();
  check(!signBody.includes('token='), `${label} gets no Storage token`);

  const rpc = await storage('/rest/v1/rpc/get_resource_access', token, {
    method: 'POST',
    body: { p_resource_id: resourceId },
  });
  if (token) {
    check(rpc.status === 200, `${label} can call the access RPC`);
    check(
      JSON.stringify(await rpc.json()) === '[]',
      `${label} gets no storage path from the RPC`,
    );
  } else {
    check(rpc.status === 401, `${label} cannot call the access RPC`);
    await rpc.body?.cancel();
  }
}

const bookmark = await api(
  `/api/v1/resources/${resourceId}/bookmark`,
  T020_STUDENT_TOKEN,
  { method: 'PUT' },
);
check(bookmark.status === 404, 'The student cannot save the private file');
const list = await api(
  `/api/v1/resources?q=${encodeURIComponent(run)}`,
  T020_STUDENT_TOKEN,
);
check(list.status === 200, 'The student can search the library');
check(
  !(await list.text()).includes(resourceId),
  'The private file is not listed for the student',
);

// A signed token only opens the path it was issued for, even when the
// other path holds a real file.
const other = await api(
  `/api/v1/resources/${otherResourceId}/access-url`,
  T020_TEACHER_TOKEN,
);
const otherPath = parseUrl(
  (await other.json()).url,
  'Invalid access URL',
).pathname;
check(otherPath !== signedUrl.pathname, 'The second fixture has its own path');
const tampered = new URL(signedUrl);
tampered.pathname = otherPath;
const reused = await globalThis.fetch(tampered, { signal: timeout() });
check(
  reused.status === 400 && /signature/i.test(await reused.text()),
  'A signed token does not open another existing file',
);

log(`T020.8 resource access: ${passed} permission cases passed`);
