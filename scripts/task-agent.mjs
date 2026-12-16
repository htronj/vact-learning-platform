import { execFileSync } from 'node:child_process';
import { error, log } from 'node:console';
import { existsSync, readFileSync } from 'node:fs';
import { argv, exit } from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { parseArgs } from 'node:util';
import { nextItem, promptText } from './task-agent-lib.mjs';

const root = new URL('../', import.meta.url);
const { values, positionals } = parseArgs({
  args: argv.slice(2),
  allowPositionals: true,
  options: {
    json: { type: 'boolean', default: false },
    plan: { type: 'boolean', default: false },
    review: { type: 'boolean', default: false },
    done: { type: 'string', default: '' },
  },
});
const [command, id] = positionals;

const parse = (text) => JSON.parse(text.replace(/^\uFEFF/, ''));
const readLocal = (path) => parse(readFileSync(new URL(path, root), 'utf8'));

// Merged progress lives on the tracker-progress branch; fall back to the snapshot.
function readProgress() {
  try {
    return parse(
      execFileSync(
        'git',
        ['show', 'origin/tracker-progress:docs/artifacts/progress.json'],
        {
          cwd: fileURLToPath(root),
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        },
      ),
    );
  } catch {
    const local = new URL('docs/artifacts/progress.json', root);
    return existsSync(local) ? readLocal(local) : null;
  }
}

if (!['next', 'prompt'].includes(command) || !id) {
  error(
    'Usage: task-agent.mjs next <TaskID> [--json] [--done <IDs>] | prompt <ID> [--plan|--review]',
  );
  exit(2);
}

const catalog = readLocal('docs/artifacts/tasks.json');
const progress = readProgress() ?? {
  kind: 'vact-task-progress',
  schemaVersion: 1,
  items: {},
};
// --done lists IDs merged in this run that tracker-progress may not show yet.
for (const doneId of values.done.split(/[\s,]+/).filter(Boolean)) {
  progress.items = { ...progress.items, [doneId]: { status: 'done' } };
}

if (command === 'next') {
  const item = nextItem(catalog, progress, id);
  if (values.json) log(JSON.stringify(item ?? { done: true, taskId: id }));
  else if (!item) log('DONE');
  else {
    log(
      [
        item.id,
        item.title,
        item.tier,
        item.secured ? '🔒' : '',
        item.effort ? `${item.effort}h` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    );
    log(`branch: ${item.branch}`);
  }
} else {
  const mode = values.review ? 'review' : values.plan ? 'plan' : 'implement';
  log(promptText(catalog, progress, id, mode));
}
