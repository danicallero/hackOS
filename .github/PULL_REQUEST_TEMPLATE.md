<!-- Open it as a draft. Mark it ready for review when it can run the whole CI. -->

# Summary

<!-- What it does, in one to three sentences. -->

**Story:** <!-- Hxx. Without a story, link the issue; never invent a number. -->

## What changed?

<!-- The concrete changes. -->

## Why did it change?

<!-- The problem or requirement, with its issue if there is one. -->

## How did it change?

<!-- Decisions that the diff does not show. Delete if there are none. -->

## How was it tested?

* [ ] API integration tests (`pnpm --filter @hackos/api test`)
* [ ] Web tests and typecheck (`pnpm --filter @hackos/web test`, `typecheck`)
* [ ] Mobile tests and typecheck (`pnpm --filter @hackos/mobile test`, `typecheck`)
* [ ] By hand
* [ ] Not needed, because:

<!-- The cases tested, and what is still unchecked. -->

## Screenshots

<!-- Required if a web, mobile or TV screen looks different: docs/testing/ui-testing.md § Screenshots on UI PRs.
     Delete if no screen changes. -->

## Migration

<!-- apps/api/db/migrations/NNNN_name.sql, in its number band. Say if the previous release can run with the
     new schema: docs/api/schema-changes.md. Delete if there is none. -->

## Risk / impact

**Level:** Low / Medium / High

<!-- Who or what could break, and the cases it does not cover. -->

## Rollback strategy

<!-- When to go back, how, and what happens to the data. -->

## Pre-merge checklist

* [ ] Commits and title name the story (`Hxx`) or the issue
* [ ] Tests for what changed
* [ ] Docs updated here (CLAUDE.md § Documentation)
* [ ] Changed screens read whole: with data, empty and on a phone (CLAUDE.md, convention 14)
* [ ] New texts in `es`, `gl` and `en`
* [ ] Security and privacy checked
