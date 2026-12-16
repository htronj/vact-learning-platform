import { describe, expect, it } from 'vitest';
import { nextItem, promptText, slugify } from './task-agent-lib.mjs';

const subtask = (id, title, extra = {}) => ({
  id,
  title,
  text: `${id} ${title}`,
  description: `Làm ${title}`,
  acceptance: `${title} xong`,
  effort: 2,
  done: false,
  flags: [],
  ...extra,
});
const task = (id, title, subtasks, extra = {}) => ({
  id,
  title,
  origin: 'roadmap',
  area: 'Backend',
  description: '',
  objective: '',
  technical: '',
  acceptance: `${title} xong`,
  deliverable: '',
  definition: '',
  files: '',
  refs: [],
  dependencies: [],
  dependencySource: 'unspecified',
  checklist: [],
  sourceNotes: [],
  flags: [],
  subtasks,
  ...extra,
});
const catalog = {
  kind: 'vact-task-catalog',
  promptDesignPath: 'docs/reference/design.md',
  tasks: [
    task('T020', 'Bài giảng', [
      subtask('T020.1', 'Danh sách bài'),
      subtask('T020.2', 'Phân quyền bài', { flags: ['🔒'] }),
    ]),
    task('T021', 'Ghi chú', []),
  ],
};
const progress = (...ids) => ({
  kind: 'vact-task-progress',
  schemaVersion: 1,
  items: Object.fromEntries(ids.map((id) => [id, { status: 'done' }])),
});

describe('nextItem', () => {
  it('returns the first subtask that is not done', () => {
    expect(nextItem(catalog, progress(), 'T020')).toMatchObject({
      id: 'T020.1',
      secured: false,
      branch: 'feature/T020-1-danh-sach-bai',
      remaining: ['T020.1', 'T020.2'],
    });
  });

  it('skips merged subtasks and flags secured ones', () => {
    expect(nextItem(catalog, progress('T020.1'), 'T020')).toMatchObject({
      id: 'T020.2',
      secured: true,
      tier: 'Complex',
    });
  });

  it('returns null when every subtask is done', () => {
    expect(nextItem(catalog, progress('T020.1', 'T020.2'), 'T020')).toBe(null);
  });

  it('treats a task without subtasks as its own item', () => {
    expect(nextItem(catalog, null, 'T021')?.id).toBe('T021');
    expect(nextItem(catalog, progress('T021'), 'T021')).toBe(null);
  });

  it('rejects subtask and unknown IDs', () => {
    expect(() => nextItem(catalog, null, 'T020.1')).toThrow();
    expect(() => nextItem(catalog, null, 'T999')).toThrow();
  });
});

describe('promptText', () => {
  it('builds implement, review and plan prompts', () => {
    const implement = promptText(catalog, null, 'T020.1');
    expect(implement).toContain('# T020.1 — Danh sách bài');
    expect(implement).toContain('Kết thúc bằng khối bàn giao');
    expect(promptText(catalog, null, 'T020.2', 'review')).toContain(
      'cần mentor review',
    );
    expect(promptText(catalog, progress('T020.1'), 'T020', 'plan')).toContain(
      '- [x] T020.1 Danh sách bài',
    );
  });
});

describe('slugify', () => {
  it('strips Vietnamese marks', () => {
    expect(slugify('Đăng nhập & phân quyền')).toBe('dang-nhap-phan-quyen');
  });
});
