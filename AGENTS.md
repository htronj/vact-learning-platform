# V-ACT Learning Platform agent instructions

Codex, Claude Code, and Gemini CLI share these instructions. Read only the task entry and files needed for the current change.

## Language and communication

- Communicate in Vietnamese unless the user requests another language. Preserve quoted commands, errors, code, and technical terms.
- Use English for code, identifiers, comments, API routes, database names, branches, commits, and PR titles.
- Use Vietnamese for PR descriptions, reviews, comments, GitHub issues, product docs, tracker entries, and UI copy.

## Sources of truth and conflicts

- Follow the user's scope, confirmed decisions, and applicable design sections. Check acceptance criteria and dependencies in the task catalog, sequence in the roadmap, and merged IDs on `tracker-progress`. Verify implementation and reviews against code, test results, and approvals.
- Inspect source, contracts, configuration, manifests, and lockfile. Ordered migrations define a clean DB. Verify deployed state separately when relevant.
- When sources disagree, explain the discrepancy, check recorded decisions, and continue independent work. Get confirmation before changing established architecture, business rules, security boundaries, schema semantics, or public contracts.

## Project overview

- V-ACT is a Vietnamese web platform for learning and preparing for the VNU-HCM competency assessment. The curriculum covers Tiếng Việt, Tiếng Anh, Toán, and Tư duy khoa học.
- The Core MVP covers sign-in, the topic tree and knowledge map, lessons, a versioned question bank with bulk import, practice and mock exams, scoring, and attempt history.
- Students study and take assessments. Teachers author content and manage assigned classes within their permissions. Admins manage accounts, roles, taxonomies, and moderation. Guests can visit public pages and start sign-in. Check the task-specific permission matrix before exposing learning content.
- The design targets a small web pilot on free-tier infrastructure. Personalized learning, classroom workflows, and advanced analytics follow the Core MVP. Product AI is optional and follows beta. Core learning and scoring must work with AI disabled.

## Repository and technology

- Use the Node version supported by root `package.json` and the pnpm version pinned in its `packageManager` field. Match the Node runtime in `.github/workflows/ci.yml` when reproducing CI.
- Word v2.2 §22 describes the target stack, including Supabase PostgreSQL, Auth, Storage, and SQL/RPC. Check workspace manifests and task scope before using a library listed in the design.
- `scripts/ai/` is reserved for local batch processing. The AI roadmap covers pgvector, retrieval, and local RAG. Use licensed inputs and keep local datasets, embeddings, and downloaded models outside Git.

## System architecture

- `apps/web/` owns the SPA and its routing. `app/` holds application wiring, `layouts/` holds route shells, `features/` holds feature-specific UI, `components/` holds shared UI, and `styles/` holds shared styles under `apps/web/src/`.
- `apps/api/` owns the Hono Worker. Keep composition in the entry point, shared request handling in `src/middleware/`, external adapters in `src/infrastructure/`, and business code in the relevant `src/modules/` directory.
- The target is one serverless modular monolith. Keep domain rules independent of Hono and Supabase. Routes validate and delegate to use cases, which coordinate domain rules and infrastructure through explicit boundaries. Use PostgreSQL transactions for invariants that must survive concurrent writes.
- Identity owns profiles and permissions. Curriculum and Content own topics, prerequisites, lessons, and resources. Question Bank owns versioned items and answer data. Assessment owns attempts and scoring. Follow Word §25 for Analytics, Recommendation, Revision, Classroom, Notification, Administration, and AI.
- `packages/contracts/` exports shared API schemas and types. Apps can consume its public exports. Keep it independent of either app, persistence, Worker bindings, and secrets. `packages/shared/` exports generated DB types. Import them with `import type`.
- `supabase/` owns SQL migrations, local seed data, and DB tests. `tests/e2e/` is reserved for browser tests. `docs/` holds the prototype, style guide, and data design. `.github/` holds CI and the PR template.
- Locally Vite proxies `/api` to Wrangler. The deployment design serves Vite assets and Hono at one origin, with `/api/*` routed to Hono and SPA fallback for web deep links. The target uses the Supabase SDK and bearer tokens for auth, permitted Data API/RPC access from Hono, and short-lived scoped Storage URLs.

## Business rules

- Evaluate permissions by role, action, and resource. Accounts can hold multiple roles. Student data is owner-scoped, teacher access is limited to authorized content and classes, and admin actions require explicit authorization.
- Show published content to learners. Preserve published question, shared stimulus, and exam versions. Update them via new versions. Attempt snapshots pin the question version, order, and points so historical results survive later edits.
- Display **Điểm mô phỏng** as awarded points over the snapshot maximum. The current full mock is 120 questions at 10 points each. Topic practice awards 1 point per correct question. Wrong and blank answers both earn zero and remain distinct for analytics.
- The current full mock lasts 150 minutes. Timed attempts use the configured duration and server `expiresAt`. Synchronize the UI with `serverNow`, warn at five and one minutes, and lock editing at expiry. Finalize using valid server-saved answers. A later access can finalize an attempt that expired while offline.
- Respect revision and mutation identifiers for autosave. Save batches atomically, preserve the latest acknowledged revision on reconnect, and surface conflicts. Start and submit are idempotent. A repeated submit must preserve scores and avoid duplicate statistics.
- Exam Mode suppresses answers, explanations, and grading flags until the release policy permits them. Practice Mode may reveal feedback for a checked question when enabled. Review Mode uses the original attempt's permissions and release policy. Treat score release and detailed feedback as separate decisions.

## Coding standards

- Use strict TypeScript and the shared ES2022 configuration. Use PascalCase for React components and types, camelCase for functions and JSON fields, and the established kebab-case paths and SQL snake_case names. Preserve existing public names and conventions in the module being changed.
- Keep ESM imports and explicit types at boundaries. Use Zod to parse untrusted inputs and derive shared types where practical. Keep SQL row shapes, internal data, and public DTOs distinct where their fields differ.
- Use the existing ESLint and Prettier settings. Prefer targeted edits, small modules, and direct code. Extract shared logic when consumers share a real invariant. Avoid speculative abstractions, duplicate components, and new dependencies without a task-specific need.
- Keep configuration at its existing boundary. Use synthetic fixtures for examples and tests. Log stable error codes and request IDs where useful, with sensitive fields omitted.
- Fix the root cause of a failure. Preserve type safety, validation, authentication, authorization, and meaningful test coverage. Avoid unnecessary `any`, `@ts-ignore`, unsafe assertions, and lint suppressions. Document justified exceptions at the narrowest scope with the reason and the invariant they preserve.

## Repository skills

For UI work, read `.agents/skills/ui-ux-pro-max/SKILL.md` first. Add only relevant `.agents/skills/<name>/SKILL.md` files for styling (`ui-styling`), tokens (`design-system`), identity (`brand`), banners (`banner-design`), visual assets (`design`), or presentations (`slides`). Skip UI skills for backend, DB, or logic-only changes. Project rules, style guide, design system, and approved prototype take precedence. Verify production behavior against approved requirements. Report missing local skills and use existing project guidance.

Before running scripts, check inputs, writes, network calls, credentials, dependencies, cost, and tool availability. Use an approved alternative or report missing tools.

## Frontend guidelines

- Keep route registration and the shared layout aligned with React Router. Reuse feature and shared components before introducing a new UI pattern. Keep transient UI state local and use the approved server-state pattern when the relevant feature introduces it.
- Use the same-origin API and shared contracts. Treat navigation guards as UX. The server still decides authorization, deadlines, scores, and content visibility.
- Consult the [style guide](docs/v-act-style-guide.html), [interactive prototype](docs/v-act-prototype.html), and [wireframe review](docs/T003-Duyet-wireframe.md). Preserve Vietnamese labels, the four subject entry points, light/dark tokens, and role-specific navigation where applicable. Prototype data and controls are illustrative.
- Check desktop and phone layouts, keyboard flow, visible focus, accessible labels, and contrast. Give loading, empty, error, and retry states clear feedback. For assessment, distinguish saved, pending, offline, and expired states. Preserve deep links and the not-found experience.

## Backend guidelines

- Use `/api/v1` for new REST routes. Define request and response schemas with Zod and register routes with `@hono/zod-openapi`. Verify `/api/v1/openapi.json` against actual behavior and preserve existing callers, including `/api/health` where relevant.
- Keep request ID propagation via `X-Request-Id`. Use `application/problem+json` with `title`, `status`, `code`, and `requestId` for errors. Word §52 and the implemented contract take precedence for the error shape over the older T006.3 example. Return stable codes and safe messages.
- Validate parameters, bodies, proposed state transitions, and authorization at the relevant boundaries. Map domain and RPC outcomes in Hono. Apply the endpoint's pagination rules, the §52 page-size cap of 50, and allowlisted, stable sorting where applicable.
- Use per-request Supabase clients carrying the caller's token for ordinary user operations. Batch related reads and writes where justified and select only fields the response needs.

## Database guidelines

- Use ordered SQL migrations in `supabase/migrations/`, with synthetic local data in `supabase/seed.sql`. Check the ERDs, classification, and constraint checklist before translating design assumptions into SQL. Confirm unresolved schema names, rubric references, and delete rules against the review.
- Follow Word §28 and §39 for UUID entity keys, UTC timestamps with `timestamptz`, numeric scores and weights, PK/FK, CHECK and UNIQUE constraints, and referential integrity. Use indexes for access paths and avoid duplicating indexes already provided by keys.
- Keep authoritative answer keys and scoring rules in `private`. Keep business tables outside Data API exposure and expose only approved views or RPCs through `api`. Grant least privilege. Use RLS with explicit policies and grants for exposed or directly accessible tables.
- Make multi-row publishing and attempt writes atomic in SQL RPCs. Lock the attempt before checking DB time, revision, ownership, and submitted state. Keep mutation receipts keyed by `(attempt_id, operation, mutation_id)`. Preserve committed expiry finalization when mapping its outcome to HTTP.
- Prefer invoker rights. For justified `SECURITY DEFINER` functions, use a minimal owner, fixed `search_path`, fully qualified objects, explicit `auth.uid()` and resource checks, and restricted `EXECUTE` grants. Review migration compatibility with existing data and verify a clean local reset.

## Resource and cost efficiency

- Stay within the free-tier budget. Check current quotas and expected request volume before adding polling, background jobs, or expensive Worker paths. Bound retries and polling, pause idle refreshes, and coalesce requests where it preserves behavior.
- Paginate, select needed columns, batch related queries, and measure costly paths against Worker execution limits. Reuse appropriately sized assets and cache only eligible responses to limit bandwidth and storage. Follow existing retention rules and keep logs concise.
- Keep external AI optional. Prefer local or deterministic paths where adequate. Bound AI calls, input sizes, and retries. Get approval before sending sensitive project data to an external service or incurring charges.

## Security guidelines

- Use Wrangler and CI secret storage where applicable. Only public configuration such as the Supabase URL and publishable key belongs in the browser. Keep tokens, credentials, student data, exam answer keys, and production backups out of source, logs, fixtures, and Git.
- For Supabase Auth, verify bearer tokens on protected routes using JWKS and validate issuer, audience, expiry, and subject. Enforce role and resource checks in Hono and the database. Test authorization via both Hono and any exposed Data API surface.
- Use parameterized SQL/RPC calls and allowlisted filters. Sanitize rendered HTML, apply the approved CSP, and follow the task's rate-limit requirements. Use private Storage buckets, constrained uploads with MIME/signature/size checks, and scoped signed URLs.
- Keep personal and attempt responses out of shared caches. Omit protected fields from the response itself and check leakage through errors, logs, exports, and caches.

## Agent workflow and collaboration

1. Run `git status --short --branch`. Inspect relevant staged, unstaged, and untracked work. Preserve user and agent changes and coordinate overlapping edits.
2. Check the task's acceptance criteria, dependencies, required review, and actual implementation status. Verify material claims from prior handoffs against code, decisions, and evidence.
3. For complex changes, state the plan, affected boundaries, verification, and open decisions. Keep trivial tasks brief.
4. Implement in small steps and reuse working code and tests. Check backward compatibility, failure paths, and concurrency where relevant.
5. Run the applicable checks and review the full diff against the acceptance criteria. Report failed, blocked, and unrun checks accurately. Mark tasks complete only with evidence and required reviews.

Stay within the authorized scope. Avoid broad rewrites. Get explicit authorization for stack changes, unrelated UX changes, destructive operations, paid services, production deployments, and commit, push, merge, or force-push.

### Run a whole task

For `run-task [TaskID]` or `/run-task [TaskID]`, follow [run-task.md](docs/agent/run-task.md). Without an ID, use `pnpm task:next --auto` once. Stay on that task unless explicitly authorized otherwise.

- Group 2–4 consecutive open subtasks of the same task on one branch and PR when possible. A single subtask is fine. Call `pnpm task:next <TaskID> --json --done <IDs>` with merged and tentatively selected IDs to find each successor. Never include or skip a 🔒 item. Stop there, on repeated failure, or for out-of-scope decisions.
- Use one review subagent only if any tier is `Complex` or the diff touches auth, RLS, scoring, or migrations. Otherwise review the diff yourself. Keep required human reviews. Merge only after green CI via `gh pr merge --squash --delete-branch`.

### Handoff

Summarize IDs, scope, changes, key files and decisions, checks and results, blockers, and next steps in the PR or task report. After merge, the `Task progress` Action records IDs in `tracker-progress:docs/artifacts/progress.json`. No browser update or import is required.

Keep the [task catalog](docs/artifacts/tasks.json) separate from progress. Sync from canonical `../artifacts/tasks.json` with `pnpm sync:tasks` and check drift with `pnpm sync:tasks --check`. Record approved design changes and technical debt in the relevant artifact when in scope.

## Testing and quality

- Preserve the purpose of existing tests. Never delete, skip, or weaken tests to conceal failures. Distinguish pre-existing failures from regressions using reproducible evidence and document any justified test exception and its scope.
- Run the relevant root checks. CI's `verify` job installs from the frozen lockfile and runs typecheck, lint, Vitest, and build. The existing Vitest suite exercises Hono health, OpenAPI, request IDs, and missing routes.
- For feature changes, cover the main flow and a relevant failure or unauthorized case. Add Worker-runtime, SQL/RLS, or Playwright checks when the affected task requires them and the harness is available.
- For assessment and permissions, cover cross-user access, suppressed answers, draft visibility, token expiry, offline recovery, stale revisions, deadline boundaries, repeated submissions, and duplicate analytics where applicable. Verify UI changes on desktop and mobile.
- Before completing a DB change, verify migration replay and mock seed from a clean local DB, compatibility with existing records, and relevant grants and RLS. Backup/restore and deployment verification belong in an isolated authorized environment.

## Git workflow

- Use one branch and PR per subtask or group of 2–4 consecutive subtasks of the same task. Never group 🔒 subtasks. Use the first ID's branch (e.g. `feature/T009-2-deploy-preview`), short commits, and the [PR template](.github/pull_request_template.md). Keep follow-up comments brief and relevant.
- End task PR titles with every included ID in parentheses, e.g. `feat(web): add topic details (T018.1, T018.2, T018.3)`. CI checks IDs against `docs/artifacts/tasks.json`. Label PRs without a task `no-task`.
- Report checks individually. Use `Passed` or `Failed` only for observed results, `Blocked` when a prerequisite prevents verification, `Not Run` for applicable checks without a completed result, and `N/A` for out-of-scope checks. Mark checklist items complete only when evidence confirms them.
- Do not add AI agents (Claude, Codex, Gemini) as co-authors or contributors in commits or PRs; no Co-Authored-By trailers or AI attribution lines.
- Keep local `.agents/` skills out of commits and pushes. Mention relevant skills by name in the PR when useful.
- Use a PR and passing CI for changes into `main`. Verify GitHub's actual protection settings before claiming direct pushes are blocked. Review diffs for scope, regressions, secrets, contracts, migrations, and authorization. Security-marked tasks require experienced review before merge.

## Design references and portability

The approved Word v2.2 design in `docs/reference/` and confirmed decisions govern intended behavior. Use `docs/artifacts/` for repository-local references. When syncing, compare revisions and files or embedded hashes, preserve local links, and confirm disputed content first. If a source is missing, report the path and section or ID, continue independent work, and request the approved excerpt for dependent decisions.

- The [Word v2.2 design](docs/reference/VACT_Learning_Platform_Tai_lieu_thiet_ke_v2_2.docx) and [design hub](docs/artifacts/product-design-hub.html) cover product scope and navigation (§4–21), architecture (§22–27), data and ERD (§28–39), API (§43–52), and security and deployment (§53–56). See §58 and the tracker entry for the task's acceptance criteria.
- The [detailed roadmap](<../V-ACT%20Learning%20Platform%20%E2%80%94%20Roadmap%20chi%20ti%E1%BA%BFt%20cho%20fresher%20(v2.2).docx>) documents the delivery sequence and PR checklist.
- For feature scope and priority, consult the [feature inventory](docs/artifacts/T001.1-Bang-tinh-nang.csv).
- For product rules, consult [scoring](docs/artifacts/T001.3-Quy-tac-cham-diem.md), [deadlines](docs/artifacts/T001.4-Quy-tac-han-gio.md), [release policy](docs/artifacts/T001.5-Quy-tac-cong-bo-ket-qua.md), [actors](docs/artifacts/T002.1-Bang-actor.md), [P0 use cases](docs/artifacts/T002.2-Use-case-P0.md), and [exceptions](docs/artifacts/T002.3-Tieu-chi-va-ngoai-le.md).
- For DB tasks, start with the [Identity/Curriculum ERD](docs/T004.1-ERD-Identity-Curriculum.dbml), [Question/Assessment ERD](docs/T004.2-ERD-Question-Assessment.dbml), [schema classification](docs/T004.3-Phan-loai-schema.md), [constraints](docs/T004.4-Checklist-rang-buoc.md), and [design review](docs/T004.5-Review-thiet-ke-du-lieu.md).

## Development commands

Run these from the repository root. See the [README](README.md) for Windows pnpm invocation, ports, and local setup.

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm --filter web dev
pnpm --filter api dev
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm build
pnpm --filter web preview
```

- Verify local API health at `http://127.0.0.1:8787/api/v1/health` and OpenAPI at `/api/v1/openapi.json`.
- Follow the README to start Supabase locally. A local reset reapplies migrations and mock seed. Confirm the target and that the local DB can be discarded before resetting. Run `pnpm gen:types` after schema changes to regenerate the shared types from the local database.
- The API build runs Wrangler in dry-run mode. T009 and §56 describe real Wrangler deployment after preview assets, environment bindings, and smoke checks are configured. Keep preview and production isolated.
