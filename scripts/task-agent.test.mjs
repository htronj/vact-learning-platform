import { describe, expect, it } from 'vitest';
import {
  autoNextItem,
  nextItem,
  promptText,
  slugify,
} from './task-agent-lib.mjs';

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

describe('autoNextItem', () => {
  const autoCatalog = {
    ...catalog,
    tasks: [
      task('Z.1', 'Học Git', [subtask('Z.1.1', 'Bài tập')], {
        origin: 'prep',
        milestone: 0,
      }),
      task('T031', 'Làm sau', [subtask('T031.1', 'Bước')], { milestone: 2 }),
      task('T010', 'Đăng nhập', [subtask('T010.1', 'Form')], { milestone: 1 }),
      task('T011', 'Hồ sơ', [subtask('T011.1', 'Trang')], {
        milestone: 1,
        dependencies: ['T010'],
      }),
      task(
        'T012',
        'Quyền',
        [
          subtask('T012.1', 'Bảng'),
          subtask('T012.2', 'RLS', { flags: ['🔒'] }),
        ],
        { milestone: 1 },
      ),
    ],
  };

  it('skips prep tasks and follows milestone order', () => {
    expect(autoNextItem(autoCatalog, progress())).toMatchObject({
      id: 'T010.1',
      taskId: 'T010',
      warnings: [],
      skipped: [],
    });
  });

  it('skips tasks whose dependencies are not done and warns about 🔒', () => {
    const item = autoNextItem(autoCatalog, progress('T010.1'));
    expect(item).toMatchObject({ id: 'T011.1', taskId: 'T011' });
    const next = autoNextItem(autoCatalog, progress('T010.1', 'T011.1'));
    expect(next).toMatchObject({
      id: 'T012.1',
      warnings: ['T012 có subtask 🔒: T012.2'],
      skipped: [],
    });
    const blocked = autoNextItem(
      {
        ...autoCatalog,
        tasks: autoCatalog.tasks.map((t) =>
          t.id === 'T011' ? { ...t, milestone: 0 } : t,
        ),
      },
      progress(),
    );
    expect(blocked).toMatchObject({
      id: 'T010.1',
      skipped: [{ taskId: 'T011', reason: 'phụ thuộc chưa xong: T010' }],
    });
  });

  it('treats a task marked done as done even if subtasks are not', () => {
    expect(autoNextItem(autoCatalog, progress('T010'))).toMatchObject({
      id: 'T011.1',
    });
  });

  it('returns null when every non-prep task is done', () => {
    expect(
      autoNextItem(
        autoCatalog,
        progress('T010.1', 'T011.1', 'T012.1', 'T012.2', 'T031.1'),
      ),
    ).toBeNull();
  });
});
