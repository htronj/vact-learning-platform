import { error, log } from 'node:console';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { argv, exit } from 'node:process';
import { fileURLToPath, URL } from 'node:url';

// The tracker workspace copy is canonical; the repository keeps a snapshot.
const root = new URL('../', import.meta.url);
const source = new URL('../artifacts/tasks.json', root);
const target = new URL('docs/artifacts/tasks.json', root);
const checkOnly = argv.includes('--check');

if (!existsSync(source)) {
  log(`Skipped: ${fileURLToPath(source)} is absent (standalone clone or CI).`);
  exit(0);
}

const normalize = (text) => text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const incoming = normalize(await readFile(source, 'utf8'));
const parsed = JSON.parse(incoming);
if (parsed.kind !== 'vact-task-catalog' || !Array.isArray(parsed.tasks)) {
  throw new Error('Source is not a vact-task-catalog file');
}

const current = existsSync(target)
  ? normalize(await readFile(target, 'utf8'))
  : '';

if (current === incoming) {
  log('Task catalog is in sync.');
} else if (checkOnly) {
  error(
    'docs/artifacts/tasks.json differs from ../artifacts/tasks.json. Run pnpm sync:tasks.',
  );
  exit(1);
} else {
  await writeFile(target, incoming);
  log(`Copied ${parsed.tasks.length} tasks to docs/artifacts/tasks.json.`);
}
