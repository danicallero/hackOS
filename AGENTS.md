# Agent Instructions

This file is for any coding agent working on hackOS: Claude Code, Codex,
Cursor, or anything else. Nothing here depends on a specific tool: `CLAUDE.md`
is a plain markdown file that Claude Code happens to auto-load; every other
agent reads it the same way it reads this one, as the first step below. The
`.claude/` paths referenced later (skills, rules, reflections) are also just
files; read them directly if your harness has no built-in concept of
"skill" or "rule".

hackOS uses a single source of truth for all coding agents. **Read `CLAUDE.md`
first**: it contains every non-negotiable convention, the layout, dev
commands, and the documentation-sync rules. The rest of this file tells you
*what else to read* before writing code.

## What to read

Always, before writing code:

1. `CLAUDE.md`: conventions every change follows.
2. `docs/product/rules.md`: hard invariants.
3. `.claude/reflections/lessons.md`: past corrections.
4. `HANDOFF.md` at the worktree root, if present.
5. For anything with an interface, the `/design-system` entries for what you
   touch: `pnpm design-system` lists them and `pnpm design-system button modal`
   prints them (needs the web app running; `WEB_URL` if it is not on port 3001).
   It is the documentation of the interface and wins over `docs/`.

Then only the row for your task. `docs/product/user-stories.md` is the functional
source of truth and wins over every other doc; read the stories for your area
(its "Story map" says where they are), not the whole file.

| You're working on | Stories | Read |
|---|---|---|
| Identity, roles, permissions | H1-H10 | `docs/api/README.md`, `docs/features/public-profile.md`, `docs/features/account-deletion.md` |
| Applications and enrollment | H11-H15, H56, H57, H75 | `docs/api/README.md`, `docs/features/duplicate-applications.md`, `docs/features/form-libraries.md` |
| Projects, gallery, winners | H16-H21, H60 | `docs/features/projects.md` |
| Accreditation, meals, presence, wallet | H22-H28 | `docs/api/logistics.md`, `docs/features/catering-rsvp.md`, `docs/features/wallet-passes.md` |
| Queue, judging, rooms, TV | H29-H42 | `docs/api/judging.md`, `docs/features/queue-groups.md`, `docs/features/queue-operator.md`, `docs/features/tv-screens.md` |
| Sponsors | H43-H46, H58, H68-H74 | `docs/features/sponsors.md`, `docs/features/sponsor-planning.md` |
| Schedule and public content | H47-H49, H59 | `docs/features/schedule.md` |
| Notifications and email | H50-H52 | `docs/features/notifications.md`, `docs/features/live-activities.md` |
| Help desk | H61-H67 | `docs/features/help-desk.md` |
| Campaigns and edition brand | #1420, #2138 | `docs/features/campaigns.md`, `docs/features/brand.md`, `docs/features/campaign-render.md` |
| Audit, data export, account deletion | H53, H54 | `docs/api/audit-trail.md`, `docs/features/account-deletion.md` |

Add for the surface you touch. Open index docs first, then only the area file
your change needs:

| Surface | Read |
|---|---|
| `apps/api` | `apps/api/CLAUDE.md` |
| `apps/web` | `apps/web/CLAUDE.md` |
| `apps/mobile` | `apps/mobile/CLAUDE.md` |
| Navigation | `docs/design/navigation.md` |
| Database: where something is stored, or a migration | `docs/api/database-schema.md`, `docs/api/schema-changes.md` |
| Deployment or env vars | `deploy/README.md`, `docs/operations/env-vars.md` |
| Capabilities or events | `packages/shared/src/capabilities.ts`, `events.ts` |

`docs/README.md` indexes everything else. Verify behavior against the code; don't
assume from doc titles or comments.

## Engineering discipline

The same things an experienced engineer does without being told, spelled
out because agents skip them under time pressure:

- **Search before you build.** Grep the module for the thing you're about to
  add before adding it: a helper, a constant, a component. Check
  `docs/README.md` for a doc covering the area, and `packages/shared` for an
  existing capability/event name. Reimplementing something that already
  exists is a bug, not a shortcut.
- **Delete code nothing calls.** Don't comment it out, don't leave it "in
  case it's needed later"; git history is that case. If a change makes a
  file, export, or dependency unreachable, remove it in the same change.
- **Match effort to the problem.** A bug fix doesn't need a new abstraction;
  a one-off script doesn't need a config system. Three similar lines beat a
  premature helper. Don't add a layer, a flag, or a fallback for a case that
  can't happen yet.
- **A defect report is an instruction to fix it.** When the user says
  something is wrong (a screenshot, a crash, "this is broken"), take the
  corrective step in the same turn and report what was changed and the
  evidence, not agreement or a cause narration. Ask only for a genuine
  product decision, alongside the fixes that don't depend on it.
- **Docs before code, code before spec.** If you need to understand how
  something works, read the doc for that area first
  (`docs/README.md` → the matching file). If none exists, write one as part
  of your change instead of leaving the next reader to re-derive it from
  code. Only touch `docs/product/user-stories.md` or
  `docs/product/rules.md` as a last resort, and never to make them
  match code you just wrote; see "Things not to do" below.

## Skills, rules and reflections

- **Skills** (`.claude/skills/<name>/SKILL.md`) are specialized, executable
  workflows, currently just `verify` (build/launch/drive hackOS locally to
  check a change end-to-end). Before a non-trivial task, check whether a skill
  already covers it; if one does, follow its `SKILL.md` instead of
  reinventing the workflow.
- **Rules** (`.claude/rules/`) hold operational policies that don't fit
  `CLAUDE.md` or `docs/`. It's currently empty; most rules already live in
  `CLAUDE.md` or `docs/`; check there first.
- **Reflections** (`.claude/reflections/lessons*.md`) are lessons learned from
  user corrections; check the intended change and later diffs against them, as
  `CLAUDE.md` requires. If the user corrects your approach mid-task, write or
  update one per `.claude/reflections/README.md`, only if it generalizes beyond
  the current task.

## Instruction precedence

When instructions conflict, resolve in this order (most specific wins):

1. The user's explicit instruction for the current task
2. Platform/security constraints
3. `docs/product/` (functional behavior and invariants)
4. `CLAUDE.md`
5. A module-specific rule you've found in code or `docs/`
6. An active skill's `SKILL.md`
7. `AGENTS.md` (this file)
8. `.claude/rules/`
9. `.claude/reflections/lessons*.md`
10. Conventions inferred from surrounding code

A correction the user gives you for the current task does not silently
rewrite a permanent rule; if it should, say so explicitly and update the
canonical doc (see promotion path in `.claude/reflections/README.md`).

## Things not to do without understanding the consequences

- Don't edit an applied migration under `apps/api/db/migrations/`; it's
  immutable once applied (checksum-enforced); write a new migration instead.
- Treat `docs/product/` as read-only by default; it wins over every other doc when
  something conflicts. Editing it is a last resort, not a first move: if a
  story is genuinely wrong or outdated, say so explicitly and let a human
  decide, rather than silently rewriting it to match the code you just
  wrote or working around the mismatch in silence.
- Don't add a capability or event string inline; add it to
  `packages/shared/src/capabilities.ts` / `events.ts` first.
- Don't bypass `requireCapability`/audit/idempotency/transaction conventions
  in `CLAUDE.md` to make a fix land faster; those are invariants, not style.
- Don't invent an H-number for something that isn't in
  `docs/product/user-stories.md` (e.g. for a GitHub issue with no story); link
  the issue directly instead.

## Handoff notes

When your context, token or usage budget runs low, or you are about to stop
before the task is complete for any reason, write `HANDOFF.md` at the root of
your worktree before you stop, and keep it current from then on. Another agent
must be able to continue with no other context. Include:

- the issue/task and its goal, the branch, and the PR (if any);
- what is done: files changed, migrations, tests added;
- what is left: concrete next steps, open questions, known failing tests;
- the exact validation commands and their last result;
- gotchas: infra state, env vars, decisions made and why.

`HANDOFF.md` is a working note, not documentation: never commit it (add it to
`.git/info/exclude`). A new agent picking up a worktree reads it first.

## Before you finish

Before marking a PR ready, run the focused tests for what you changed, then these from
the repo root, and ensure they pass. A run that hangs, is interrupted or
reports failures is not validation: fix it or report the concrete blocker.

```sh
pnpm lint                          # biome + the check:* scripts (copy, story IDs, page size, …)
pnpm --filter @hackos/api test     # API integration tests (if you changed API code)
pnpm --filter @hackos/web typecheck # web type check (if you changed web code)
pnpm --filter @hackos/web test     # web unit tests (if you changed web code)
pnpm --filter @hackos/mobile typecheck # mobile type check (if you changed mobile code)
pnpm --filter @hackos/mobile test  # mobile screen tests (if you changed mobile code)
```

If your change alters what a web screen looks like, run the check of the composed screens too
(`CLAUDE.md` convention 14):

```sh
pnpm test:ui:browser screen-coherence.spec.ts --project=chromium
```

If your change alters what a screen looks like (mobile or web), also run it and
post screenshots of the changed states in a PR comment; reviewers must be able
to see the change without building it. Recipe and gotchas:
[`docs/testing/ui-testing.md`](./docs/testing/ui-testing.md) § Screenshots on UI PRs.

## Opening a PR

Draft-only, target branches, no AI attribution and the never-merge-unasked
rule are in `CLAUDE.md` § Pull requests and merges.

Use [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md)
as the PR body; fill in every section (delete Screenshots/Migration only if
truly not applicable), don't replace it with a free-form summary.
