import { error, log } from 'node:console';
import { existsSync } from 'node:fs';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { argv, env, exit } from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  checkTitle,
  emptyProgress,
  extractTaskIds,
  markMerged,
} from './task-progress-lib.mjs';

const root = new URL('../', import.meta.url);
const [command, ...rest] = argv.slice(2);
const { values, positionals } = parseArgs({
  args: rest,
  allowPositionals: true,
  options: {
    catalog: { type: 'string' },
    progress: { type: 'string' },
    title: { type: 'string' },
    pr: { type: 'string' },
    sha: { type: 'string' },
    'merged-at': { type: 'string' },
  },
});

const catalogPath =
  values.catalog ?? fileURLToPath(new URL('docs/artifacts/tasks.json', root));
const progressPath =
  values.progress ??
  fileURLToPath(new URL('docs/artifacts/progress.json', root));

async function readJson(path) {
  return JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
}

if (command === 'check-title') {
  const title = values.title ?? positionals.join(' ');
  const result = checkTitle(title, await readJson(catalogPath));
  (result.ok ? log : error)(result.message);
  exit(result.ok ? 0 : 1);
} else if (command === 'mark-merged') {
  const pr = Number(values.pr);
  if (!Number.isInteger(pr) || pr < 1 || !values.sha || !values['merged-at']) {
    throw new Error('mark-merged needs --pr, --sha and --merged-at');
  }
  const ids = extractTaskIds(values.title);
  const current = existsSync(progressPath)
    ? await readJson(progressPath)
    : emptyProgress();
  const { progress, changed } = markMerged(
    current,
    await readJson(catalogPath),
    {
      ids,
      pr,
      sha: values.sha,
      mergedAt: values['merged-at'],
    },
  );
  if (changed.length) {
    await writeFile(progressPath, JSON.stringify(progress, null, 2) + '\n');
    log(`Marked done: ${changed.join(', ')}`);
  } else {
    log(
      ids.length ? 'Progress already up to date.' : 'No task ID in PR title.',
    );
  }
  if (env.GITHUB_OUTPUT) {
    await appendFile(env.GITHUB_OUTPUT, `ids=${changed.join(', ')}\n`);
  }
} else {
  error(
    'Usage: task-progress.mjs check-title "<title>" | mark-merged --title <title> --pr <n> --sha <sha> --merged-at <iso>',
  );
  exit(2);
}
