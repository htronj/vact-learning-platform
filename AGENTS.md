# V-ACT Learning Platform agent instructions

This file is the shared source of agent instructions for Codex, Claude Code, and Gemini CLI. Open only the tracker entry, source sections, and files needed for the current task. Keep live status in the tracker and detailed specifications in the referenced artifacts.

## Language and communication

- Communicate with the user in Vietnamese unless they request another language. Use Vietnamese for implementation plans, technical analysis, code explanations, progress, error reports, blockers, and task summaries. Retain standard English technical terms where useful.
- Use English for source code, identifiers, code comments, API routes, database identifiers, branch names, commit messages, and PR titles.
- Use Vietnamese for PR descriptions, PR comments, code review comments, and GitHub issues. Follow the existing Vietnamese conventions for product documentation, task tracker entries, and user-facing UI copy.
- Preserve technical terms, file names, identifiers, commands, error messages, terminal output, and code snippets when quoting or referencing them. Explain them in Vietnamese as needed.

## Sources of truth and conflicts

- **Task scope and intended behavior.** The current request defines the authorized scope and deliverable. Use confirmed product and architecture decisions, then the applicable design sections, to determine intended behavior. Treat examples and proposals as such.
- **Implemented behavior.** Inspect source, configuration, API contracts, and ordered database migrations. Migrations define the versioned schema for a clean database. Verify deployed state separately when it matters. Manifests define runtime requirements and dependency ranges. The lockfile records resolved versions.
- **Verification and progress.** Tests document expectations. Executed results provide evidence for the cases they cover. The tracker records acceptance criteria, dependencies, and progress. The roadmap supplies sequence and planned work. Verify progress claims against the repository, test results, and required approvals.
- **UI design.** Use the style guide for visual conventions and the prototype for interaction and layout intent. Verify production behavior against approved requirements in the actual application.
- When sources disagree, name the affected source or section, explain expected versus observed behavior, and check any recorded decision. Continue independent work where possible. Get confirmation before changing established architecture, business rules, security boundaries, schema semantics, or public contracts.

## Project overview

- V-ACT is a Vietnamese web platform for learning and preparing for the VNU-HCM competency assessment. The curriculum covers Tiếng Việt, Tiếng Anh, Toán, and Tư duy khoa học.
- The Core MVP covers sign-in, the topic tree and knowledge map, lessons, a versioned question bank with bulk import, practice and mock exams, scoring, and attempt history.
- Students study and take assessments. Teachers author content and manage assigned classes within their permissions. Admins manage accounts, roles, taxonomies, and moderation. Guests can visit public pages and start sign-in. Check the task-specific permission matrix before exposing learning content.
- The design targets a small web pilot on free-tier infrastructure. Personalized learning, classroom workflows, and advanced analytics follow the Core MVP. Product AI is optional and follows beta. Core learning and scoring must work with AI disabled.

## Repository and technology

The implementation notes below are a baseline. Verify current status against the relevant source, configuration, migrations, tests, and task tracker before relying on them.

- The working foundation is a pnpm workspace with a React navigation shell, a Hono API with health and OpenAPI routes, shared Zod contracts, API smoke tests, and GitHub Actions CI. Treat route placeholders, prototype screens, and empty module directories as scaffolding.
- Supabase has a local baseline migration and mock profile seed. The ERDs and migration checklists describe broader design work. Auth integration, broader business persistence, SQL/RLS tests, Playwright, and same-origin deployment require their own implementation and verification.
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

Read the relevant `SKILL.md` before planning or implementing a matching task. Use the index to select the smallest set of skills, then open only the references, templates, data, or scripts the task needs.

| Skill           | Local path                                                                     | Use when                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `ui-ux-pro-max` | [.agents/skills/ui-ux-pro-max/SKILL.md](.agents/skills/ui-ux-pro-max/SKILL.md) | Designing, building, or reviewing UI, including pages, components, visual design, responsive layouts, interactions, and accessibility. |
| `ui-styling`    | [.agents/skills/ui-styling/SKILL.md](.agents/skills/ui-styling/SKILL.md)       | Implementing component styling, themes, layouts, or accessibility patterns with the project's established stack.                       |
| `design-system` | [.agents/skills/design-system/SKILL.md](.agents/skills/design-system/SKILL.md) | Creating or revising design tokens, shared component specifications, or slide token conventions.                                       |
| `brand`         | [.agents/skills/brand/SKILL.md](.agents/skills/brand/SKILL.md)                 | Working on visual identity, tone of voice, brand assets, or style guide consistency.                                                   |
| `banner-design` | [.agents/skills/banner-design/SKILL.md](.agents/skills/banner-design/SKILL.md) | Designing banners, promotional graphics, or hero artwork.                                                                              |
| `design`        | [.agents/skills/design/SKILL.md](.agents/skills/design/SKILL.md)               | Handling broader visual deliverables such as logos, icons, identity systems, or coordinated assets that span specialties.              |
| `slides`        | [.agents/skills/slides/SKILL.md](.agents/skills/slides/SKILL.md)               | Producing HTML presentations with narrative structure, charts, and responsive layouts.                                                 |

- Use `ui-ux-pro-max` for UI work and add specialty guidance when relevant. Backend, database, and logic-only work without UI impact needs no UI/UX skill. Apply V-ACT's business rules, architecture, security, style guide, design system, and approved prototype ahead of generic skill advice.
- Review scripts before execution, including inputs, writes, network calls, credentials, dependencies, and cost. Some workflows reference companion tools absent from this checkout. Check availability and use an approved alternative or report the limitation.
- Optional local skills live in `.agents/skills/`. Git ignores this directory, so it may be absent in a fresh clone. If discovery is unavailable but the files are present, read the relevant path directly. If the files are absent, report that and use the project's existing guidance for the work it supports.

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
- Prefer invoker rights. For justified `SECURITY DEFINER` functions, use a minimal owner, fixed `search_path`, fully qualified objects, explicit `auth.uid()` and resource checks, and restricted `EXECUTE` grants. Review migration compatibility with existing data and verify a clean local reset once the baseline is available.

## Resource and cost efficiency

- Stay within the free-tier budget. Check current quotas and expected request volume before adding polling, background jobs, or expensive Worker paths. Bound retries and polling, pause idle refreshes, and coalesce requests where it preserves behavior.
- Paginate, select needed columns, batch related queries, and measure costly paths against Worker execution limits. Reuse appropriately sized assets and cache only eligible responses to limit bandwidth and storage. Follow existing retention rules and keep logs concise.
- Keep external AI optional. Prefer local or deterministic paths where adequate. Bound AI calls, input sizes, and retries. Get approval before sending sensitive project data to an external service or incurring charges.

## Security guidelines

- Use Wrangler and CI secret storage where applicable. Only public configuration such as the Supabase URL and publishable key belongs in the browser. Keep tokens, credentials, student data, exam answer keys, and production backups out of source, logs, fixtures, and Git.
- For the planned Supabase Auth integration, verify bearer tokens on protected routes using JWKS and validate issuer, audience, expiry, and subject. Enforce role and resource checks in Hono and the database. Test authorization via both Hono and any exposed Data API surface.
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

When asked to "run-task <TaskID>" (Claude Code and Gemini CLI: `/run-task <TaskID>`), follow [docs/agent/run-task.md](docs/agent/run-task.md). Without a Task ID, pick the task with `pnpm task:next --auto` and finish only that task in the run unless the user allows more. Use `pnpm task:next <TaskID>` for the next open subtask and `pnpm task:prompt <ID>` (`--review`, `--plan`) for its prompt. Work one subtask per branch and PR, merge with `gh pr merge --squash --delete-branch` only when CI is green, and stop at 🔒 subtasks, repeated failures, or decisions outside the task scope.

### Handoff

Use the existing [task tracker](../artifacts/project-management.html) or relevant task artifact. Make each handoff usable without private chat history and include the information below.

- Task ID, objective, implementation status, and completed changes.
- Relevant files and important decisions, with references to the source or approval.
- Verification commands and actual results, including checks that were blocked or skipped.
- Known issues, blockers, remaining work, and the recommended next step.

The tracker stores workspace progress in the browser. Use its existing update/export path and preserve the [repository task catalog](docs/artifacts/tasks.json). The workspace copy `../artifacts/tasks.json` is canonical. Run `pnpm sync:tasks` to refresh the repository snapshot and `pnpm sync:tasks --check` to detect drift. Document approved design changes and technical debt in the relevant existing artifact when in scope. If the tracker is unavailable, record the handoff in an existing task artifact or include it and the pending tracker update in the task report.

## Testing and quality

- Preserve the purpose of existing tests. Never delete, skip, or weaken tests to conceal failures. Distinguish pre-existing failures from regressions using reproducible evidence and document any justified test exception and its scope.
- Run the relevant root checks. CI's `verify` job installs from the frozen lockfile and runs typecheck, lint, Vitest, and build. The existing Vitest suite exercises Hono health, OpenAPI, request IDs, and missing routes.
- For feature changes, cover the main flow and a relevant failure or unauthorized case. Add Worker-runtime, SQL/RLS, or Playwright checks when the affected task requires them and the harness is available.
- For assessment and permissions, cover cross-user access, suppressed answers, draft visibility, token expiry, offline recovery, stale revisions, deadline boundaries, repeated submissions, and duplicate analytics where applicable. Verify UI changes on desktop and mobile.
- Before completing a DB change, verify migration replay and mock seed from a clean local DB, compatibility with existing records, and relevant grants and RLS. Backup/restore and deployment verification belong in an isolated authorized environment.

## Git workflow

- Follow the roadmap's one subtask, one small branch, one PR convention when authorized. Use task-based names such as `feature/T009-2-deploy-preview` and short, descriptive commits. When opening a PR, use [the PR template](.github/pull_request_template.md) as the default structure. Keep small PRs brief and omit irrelevant optional sections. Limit follow-up PR comments to relevant updates in Vietnamese.
- End every PR title with its task ID in parentheses, for example `feat(web): add topic tree (T068.2)` or `(T015.4, T015.5)`. CI job `task-id` checks the ID against `docs/artifacts/tasks.json`. Label PRs that belong to no task `no-task`. On merge, `Task progress` records the IDs in `docs/artifacts/progress.json` on branch `tracker-progress`; import that file in the tracker.
- Report checks individually. Use `Passed` or `Failed` only for observed results, `Blocked` when a prerequisite prevents verification, `Not Run` for applicable checks without a completed result, and `N/A` for out-of-scope checks. Mark checklist items complete only when evidence confirms them.
- Do not add AI agents (Claude, Codex, Gemini) as co-authors or contributors in commits or PRs; no Co-Authored-By trailers or AI attribution lines.
- Keep local `.agents/` skills out of commits and pushes. Mention relevant skills by name in the PR when useful.
- Use a PR and passing CI for changes into `main`. Verify GitHub's actual protection settings before claiming direct pushes are blocked. Review diffs for scope, regressions, secrets, contracts, migrations, and authorization. Security-marked tasks require experienced review before merge.

## Design references and portability

The design hub, task catalog, and T001/T002 artifacts are available in `docs/artifacts/` for standalone clones. The task catalog is a reference snapshot. Live progress stays in the tracker. Use the repository copy of the Word v2.2 design for reference. The tracker and the separate Word roadmap require the full project workspace or separately supplied copies. Start with the relevant repository artifacts, README, UI design, ERDs, contracts, tests, and migrations. If an external source is missing, report the path and required section or task ID. Use verified local evidence for independent work and request the approved excerpt before any decision that depends on the missing source.

The approved Word design and confirmed decisions govern intended behavior. `docs/reference/` holds the repository copy of the approved Word design. `docs/artifacts/` holds reference copies for browsing, including a hub adapted for repository-local navigation. When syncing an approved update, identify the source and revision, compare matching files or embedded source hashes, preserve repository-local links, and verify the affected references. Record unresolved differences and seek confirmation before syncing disputed content.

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
- The API build runs Wrangler in dry-run mode. T009 and §56 describe real Wrangler deployment after preview assets, environment bindings, and smoke checks are configured. The current repository has no deploy script or deploy workflow. Keep preview and production isolated.
