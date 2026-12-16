// Prompt builders ported from the tracker (artifacts/project-management.html).
// Keep both copies in step until the tracker loads this module.

const unique = (items) => [...new Set(items)];
const clean = (value) => (typeof value === 'string' ? value.trim() : '');
const dependencyLabels = {
  word: 'Word',
  local: 'Điều chỉnh cục bộ',
  'hub-proposed': 'Suy ra từ Hub',
  unspecified: 'Chưa xác định',
};
const dependencyLabel = (task) =>
  dependencyLabels[task.dependencySource] || 'Chưa xác định';

function normalizeSubtask(entry) {
  const out = { text: clean(entry.text), done: entry.done === true };
  if (typeof entry.id === 'string' && /^T\d{3}\.\d+$/.test(entry.id)) {
    for (const key of ['id', 'title', 'description', 'acceptance']) {
      out[key] = clean(entry[key]);
    }
    if (Number.isFinite(entry.effort) && entry.effort > 0) {
      out.effort = entry.effort;
    }
    out.flags = Array.isArray(entry.flags)
      ? entry.flags.filter((flag) => ['🔒', '🧠', '⚠️'].includes(flag))
      : [];
  }
  return out;
}

/**
 * Builds prompt helpers from a vact-task-catalog. `doneIds` marks subtasks
 * that are already done, for example from docs/artifacts/progress.json.
 */
export function createPrompts(catalog, doneIds = new Set()) {
  const promptById = new Map();
  const taskFields = ({ prompt, ...task }) => {
    if (prompt && task.id) promptById.set(task.id, prompt);
    return task;
  };
  const tasks = catalog.tasks.map((entry) => {
    const task = taskFields(entry);
    return {
      ...task,
      subtasks: task.subtasks.map(taskFields).map((subtask) =>
        normalizeSubtask({
          ...subtask,
          done: subtask.done === true || doneIds.has(subtask.id),
        }),
      ),
    };
  });
  const baseline = { ...catalog, tasks };

  function promptIsPlan(task) {
    return (
      promptById.get(task.id)?.mode === 'plan' || task.subtasks.length >= 3
    );
  }

  const promptTierReasoning = {
    Simple: 'Low',
    Standard: 'Medium',
    Complex: 'High',
  };
  function promptTier(parent, task) {
    const request = task.title + ' ' + (task.description || '');
    if (
      task.flags?.includes('🔒') ||
      task.title.includes('🔒') ||
      ['Security', 'Deployment', 'AI Integration'].includes(parent.area) ||
      /\b(?:JWKS|JWT|OAuth|RLS|RAG|pgvector|idempotency|autosave|rollback|deploy|backup|attempt_mutations|awarded_points)\b|đồng thời|chấm điểm|hết hạn|phân quyền/iu.test(
        request,
      )
    )
      return 'Complex';
    if (parent.subtasks.length && task === parent) return 'Standard';
    if (
      /^(?:seed\b|ghi chú|viết tài liệu|cập nhật tài liệu|đọc tài liệu)|^(?:README|CSS)\b/iu.test(
        task.title,
      )
    )
      return 'Simple';
    return 'Standard';
  }
  function promptVerification(parent, task) {
    const title = task.title;
    if (parent.origin === 'prep')
      return 'Chạy hoặc mở đầu ra bài tập theo tiêu chí trên.';
    if (
      /ERD|wireframe|review|checklist/iu.test(title) ||
      [
        'Documentation',
        'Product Planning',
        'Requirements Engineering',
        'System Architecture',
        'UI/UX',
      ].includes(parent.area)
    )
      return 'Đối chiếu nội dung với đúng mục thiết kế, kiểm link/tệp liên quan và xem diff.';
    if (
      /\b(?:RLS|JWT|JWKS)\b|quyền|private/iu.test(title) ||
      parent.area === 'Security'
    )
      return 'Kiểm ca đúng quyền và ca sai quyền của luồng này; xác nhận dữ liệu hoặc trạng thái sau yêu cầu.';
    if (/migration|ràng buộc DB|\bDDL\b/iu.test(title))
      return 'Replay migration local và kiểm đúng ràng buộc/grants được sửa.';
    if (parent.area === 'Frontend' || /\b(?:UI|layout|hook)\b/iu.test(title))
      return 'Mở đúng màn hình và trạng thái bị tác động. Chạy test UI liên quan và kiểm type nếu đổi props hoặc hợp đồng dữ liệu.';
    if (/\b(?:API|RPC|endpoint|middleware)\b/iu.test(title))
      return 'Chạy test hoặc gọi đúng route/RPC; đối chiếu hợp đồng và mã lỗi liên quan.';
    if (parent.area === 'Deployment')
      return 'Kiểm cấu hình và chạy smoke test của bước này trên preview được phép.';
    return 'Chạy ca tương ứng với tiêu chí và ghi kết quả quan sát được.';
  }
  function promptExplicitSections(text) {
    return [
      ...(text || '').matchAll(
        /(?:\bmục\s+|§)\s*(\d{1,2}(?:\.\d+)?(?:\s*[–—-]\s*\d{1,2})?)/giu,
      ),
    ]
      .map((match) => match[1].replace(/\s+/g, '').replace(/[-—]/g, '–'))
      .map((section) => (section.startsWith('0.') ? '58.1' : section));
  }
  function promptAgent(parent, tier, flags) {
    if (tier === 'Complex' || flags.includes('🔒'))
      return 'Claude (lập kế hoạch, review); Codex code theo kế hoạch';
    if (
      tier === 'Simple' ||
      [
        'Documentation',
        'Product Planning',
        'Requirements Engineering',
        'UI/UX',
      ].includes(parent.area)
    )
      return 'Gemini';
    return 'Codex trong VS Code';
  }
  function promptStandards(parent) {
    return parent.origin === 'prep'
      ? 'Kiểm theo bài tập trong repo luyện tập. Ghi bằng chứng chạy hoặc mở đầu ra.'
      : 'Đổi code/cấu hình thực thi: chạy pnpm typecheck, pnpm lint và pnpm test. Với tài liệu hoặc kiểm tra thủ công, áp dụng phần kiểm chứng bên dưới. Đổi SQL: replay bằng supabase db reset trên DB local được phép và kiểm grants/RLS liên quan. Thêm hoặc đổi API: đồng bộ Zod/OpenAPI. Với tính năng, kiểm luồng chính và một lỗi hoặc sai quyền. Loại secret, token và đáp án khỏi code/log; PR ghi phạm vi và bằng chứng.';
  }
  const promptHandoff =
    'Tiêu đề PR kết thúc bằng Task ID trong ngoặc, ví dụ feat: ... (T068.2). Kết thúc bằng khối bàn giao: Task ID · Nhánh · Trạng thái · File đã đổi · Kiểm tra (Passed/Failed/Blocked/Not Run) · Vấn đề còn lại · Bước tiếp theo.';
  function reviewPromptFor(parent, child = null) {
    const task = child || parent;
    const flags = child
      ? child.flags || []
      : unique([
          ...(parent.flags || []),
          ...(parent.title.includes('🔒') ||
          parent.subtasks.some((item) => item.flags?.includes('🔒'))
            ? ['🔒']
            : []),
        ]);
    const secured = flags.includes('🔒') || parent.title.includes('🔒');
    return [
      '# Review ' +
        (task.id || parent.id) +
        ' — ' +
        (task.title || task.text) +
        (flags.length ? ' · ' + flags.join(' ') : ''),
      'Agent gợi ý: Claude, hoặc agent khác với agent đã viết code. Chỉ review, giữ nguyên mã, cấu hình và tiến độ.',
      'Xong khi (roadmap): ' +
        (task.acceptance ||
          'Chưa ghi tiêu chí. Nêu tiêu chí còn thiếu trong báo cáo.'),
      'DoD: ' + promptStandards(parent),
      'Review git diff origin/main...HEAD tại gốc repo:\n' +
        [
          'Phạm vi: chỉ thuộc ' +
            (task.id || parent.id) +
            ', không có thay đổi ngoài task.',
          'Test: có luồng chính và ít nhất một ca lỗi hoặc sai quyền; test chạy được.',
          'Phân quyền và RLS: route, RPC, grants và policy đúng vai trò và chủ sở hữu.',
          'Lộ dữ liệu: không có secret, token, đáp án hoặc dữ liệu thật trong code, log, fixture.',
          'Hợp đồng: Zod và OpenAPI khớp hành vi thực tế, mã lỗi ổn định.',
          'Migration: replay được trên DB local sạch, tương thích dữ liệu cũ.',
        ]
          .map((line) => '- ' + line)
          .join('\n'),
      'Báo cáo bằng tiếng Việt: liệt kê phát hiện theo mức độ (Nghiêm trọng, Cần sửa, Gợi ý), mỗi mục có file:dòng và lý do. Không sửa code.' +
        (secured ? ' Task 🔒: cần mentor review sau bước này.' : ''),
    ].join('\n\n');
  }
  function promptFor(parent, child = null) {
    const task = child || parent;
    const source = baseline.tasks.find((item) => item.id === parent.id);
    const details = promptById.get(task.id) || {};
    const preparing = parent.origin === 'prep';
    const planOnly = !child && promptIsPlan(parent);
    const tier = details.complexity || promptTier(parent, task);
    const flags = child
      ? child.flags || []
      : unique([
          ...(parent.flags || []),
          ...(parent.title.includes('🔒') ||
          parent.subtasks.some((item) => item.flags?.includes('🔒'))
            ? ['🔒']
            : []),
        ]);
    const effort = Number(task.effort);
    const sections = unique([
      ...(details.sections ||
        promptExplicitSections([task.description, task.technical].join(' '))),
      ...parent.refs.filter((ref) => ref !== '58'),
    ]);
    const paths = unique([
      ...(details.sourcePaths || []),
      ...(!child && parent.files ? [parent.files] : []),
    ]);
    const { lookup, inputs, notes } = details;
    const references = child
      ? unique(
          (
            (child.text || '').match(/\b(?:T\d{3}(?:\.\d+)?|Z\.\d+)\b/g) || []
          ).filter((id) => id !== task.id && id !== parent.id),
        )
      : [];
    const work = unique(
      details.work ||
        [task.objective, task.description, task.technical]
          .map(clean)
          .filter(Boolean),
    ).filter((line) => line !== task.acceptance && line !== task.title);
    const children =
      !child && parent.subtasks.length
        ? parent.subtasks
            .map(
              (item) =>
                '- [' +
                (item.done ? 'x' : ' ') +
                '] ' +
                [item.id, item.title || item.text].filter(Boolean).join(' '),
            )
            .join('\n')
        : '';
    const scope = planOnly
      ? 'Chỉ lập kế hoạch, review hiện trạng và xác định subtask kế tiếp. Dừng ở báo cáo. Giữ nguyên mã, schema, cấu hình, PR và tiến độ.'
      : child
        ? 'Chỉ làm ' +
          (task.id || 'task con này') +
          '. Mỗi subtask một phiên, một nhánh, một PR nhỏ khi được phép. Để việc ngoài phạm vi hoặc của subtask tiếp theo vào phần ghi chú.'
        : 'Chỉ làm ' +
          task.id +
          ' và các đầu ra ghi dưới đây. Giữ việc ngoài phạm vi trong backlog.';
    const standards = promptStandards(parent);
    const gateReview =
      details.reviewRequired ||
      flags.includes('🔒') ||
      parent.title.includes('🔒');
    const planCheck =
      'Đối chiếu tiến độ từ repo/test và dependency. Nêu subtask kế tiếp, bằng chứng còn thiếu và ca kiểm cần chạy khi triển khai.';
    return [
      '# ' + (task.id || parent.id) + ' — ' + (task.title || task.text),
      tier +
        ' · reasoning gợi ý ' +
        promptTierReasoning[tier] +
        (effort > 0 ? ' · effort ' + effort + 'h' : '') +
        (flags.length ? ' · ' + flags.join(' ') : ''),
      'Agent gợi ý: ' +
        promptAgent(parent, tier, flags) +
        '. Không tự review code do chính agent này viết.',
      'Đối chiếu các mục sửa gần nhất bằng config, hợp đồng và test của module.',
      'Phạm vi: ' + scope,
      'Context:\n' +
        [
          source && (!child || child.id)
            ? 'docs/artifacts/tasks.json → tra entry ' +
              task.id +
              (child ? ' trong ' + parent.id : '') +
              '.'
            : 'Task cục bộ → dùng yêu cầu trong prompt này.',
          sections.length
            ? baseline.promptDesignPath +
              ' → tìm tiêu đề ## theo ' +
              sections.map((section) => '§' + section).join(', ') +
              '. Đọc các mục liên quan trước.'
            : '',
          ...paths.map((file) => 'Mở nếu còn dùng: ' + file),
          references.length
            ? 'Đầu ra liên quan: ' + references.join(', ') + '.'
            : '',
          parent.dependencies.length
            ? (child ? 'Phụ thuộc cấp task cha' : 'Phụ thuộc') +
              ' (' +
              dependencyLabel(parent) +
              '): ' +
              parent.dependencies.join(', ') +
              '.'
            : inputs
              ? 'Dependency trong tracker: chưa khai báo.'
              : '',
          inputs
            ? 'Kiểm đầu vào (gợi ý tra cứu): ' +
              inputs +
              '. Nếu thiếu, ghi chặn phần phụ thuộc, giữ phạm vi được giao.'
            : '',
          lookup
            ? 'Tìm trong repo đang mở bằng rg -F: ' +
              lookup.terms.join(' · ') +
              '. Bắt đầu ở ' +
              lookup.paths.join(', ') +
              '. Xác nhận path đang dùng. Với tên file, dùng rg --files. Mở file triển khai và test tìm thấy trước khi thêm mới.'
            : '',
        ]
          .filter(Boolean)
          .map((line) => '- ' + line)
          .join('\n'),
      notes?.length
        ? 'Điểm cần chốt:\n' + notes.map((item) => '- ' + item).join('\n')
        : '',
      children
        ? 'Task con theo thứ tự (tra đúng entry và tiêu chí của mục đang làm):\n' +
          children
        : '',
      'Việc cần làm:\n' +
        [
          ...(preparing ? ['Hoàn thành bài trong repo luyện tập.'] : []),
          ...(planOnly
            ? [
                'So mục tiêu task với các subtask bên trên. Với mục được chọn, tra đúng entry và điều kiện hoàn thành. Bàn giao kế hoạch ngắn, thứ tự đề xuất và các điểm đang chặn.',
              ]
            : [
                tier === 'Complex'
                  ? 'Lập kế hoạch ngắn cho phần rủi ro và các ca kiểm dưới đây trước khi sửa.'
                  : '',
                ...(work.length ? work : [task.title || task.text]),
              ]),
          !child && parent.deliverable && parent.deliverable !== task.acceptance
            ? (planOnly ? 'Đầu ra dự kiến của task: ' : 'Bàn giao: ') +
              parent.deliverable
            : '',
          !planOnly && !child && parent.definition
            ? 'Quy tắc riêng: ' + parent.definition
            : '',
          !planOnly && !child && parent.sourceNotes?.length
            ? parent.sourceNotes.join(' ')
            : '',
          !planOnly && !child && parent.checklist.length
            ? 'Checklist: ' +
              parent.checklist
                .map((item) => (item.done ? '[x] ' : '[ ] ') + item.text)
                .join(' · ')
            : '',
        ]
          .filter(Boolean)
          .map((line) => '- ' + line)
          .join('\n'),
      'Xong khi (roadmap): ' +
        (task.acceptance ||
          'Xác nhận tiêu chí còn thiếu trước khi sửa phần phụ thuộc.'),
      'Kiểm chứng: ' +
        (planOnly
          ? details.mode === 'plan'
            ? details.verification
            : planCheck
          : details.verification || promptVerification(parent, task)),
      planOnly
        ? ''
        : 'DoD: ' +
          standards +
          (gateReview
            ? ' Với mục cần review bảo mật, dùng test local thật cho quyền hoặc invariant liên quan và có người có kinh nghiệm review trước merge.'
            : '') +
          ' Ghi kiểm tra đạt, lỗi, bị chặn hoặc chưa chạy theo kết quả thực tế.',
      planOnly ? '' : promptHandoff,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  return { baseline, promptFor, reviewPromptFor, promptIsPlan, promptTier };
}
