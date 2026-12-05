import { execSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath, URL } from 'node:url';
import { format, resolveConfig } from 'prettier';

const root = new URL('../', import.meta.url);
const target = new URL('packages/shared/database.types.ts', root);
const generated = execSync(
  'npx --yes supabase@3.5.0 gen types --lang typescript --schema api,core',
  {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  },
);

if (!/^export type Database\s*=/m.test(generated)) {
  throw new Error('Supabase CLI did not return a Database type');
}

const options = await resolveConfig(fileURLToPath(target), {
  editorconfig: true,
});
await writeFile(
  target,
  await format(generated, { ...options, parser: 'typescript' }),
);
