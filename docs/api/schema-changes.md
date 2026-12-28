# Changing the schema

How to change the database while older versions are running. What the tables
mean is in [Database](./database-schema.md); numbering bands and "one PR, one
migration" are in [`CLAUDE.md`](../../CLAUDE.md#database--migrations).

## Steps

1. Write `apps/api/db/migrations/NNNN_name.sql`. Explain in a comment,
   with its story, anything the SQL cannot show.
2. Run `pnpm migrate`, then `pnpm schema:dump`, and commit
   `apps/api/db/schema.dbml` with the migration. The commit hook and CI reject a
   stale file.
3. For a new table, add its row to [Database](./database-schema.md). `pnpm
   check:docs` fails until you do.

A new table usually needs more than its columns:

| If it | Add |
|---|---|
| Has `updated_at` | The `set_updated_at` trigger |
| Belongs to an edition | `event_key` with default `current_edition()`, its foreign key to `editions` with `ON UPDATE CASCADE`, and the `edition_write_guard` trigger. If it has a parent, `edition_inherit_from_parent` too. Copy them from `1001_multi_edition.sql` |
| Points at a person | The `h54_require_active_user_reference` trigger, its treatment in [account removal](../features/account-deletion-data.md), and what `scrub.ts` does with it. `erasure-walk.test.ts` checks the last one |

## Versions already deployed

The deploy runs `migrate` first, while the previous API and worker are still
serving, and then replaces them one at a time. If the new version fails, the
previous one stays on the **already migrated** schema: migrations are not
undone. So every migration must work with the release before it. The deploy
itself is described in
[deploy/README.md](../../deploy/README.md#failed-releases-and-rollback-1276).

Do anything that removes or renames in separate releases:

| Release | Schema | Code |
|---|---|---|
| 1. Expand | Add the new column or table. It must be nullable or have a default, because the old code does not fill it | Write to both places. Read from the old one |
| 2. Move | Copy the rows that are still missing | Read from the new one. Keep writing to both |
| 3. Leave | | Stop using the old one |
| 4. Contract | Drop the old one | |

A column that nothing uses starts at step 3. Between 3 and 4 the release must
have been deployed, not only merged: production can skip versions, so check
which one is running.

| Change | Safe in one release? |
|---|---|
| Add a table, an index, or a column that is nullable or has a default | Yes |
| Drop something no deployed version names. `SELECT *` does not count as naming it, but check what its result feeds | Yes |
| Rename or change the type | No: add, move, drop |
| Add `NOT NULL`, a `CHECK` or a unique index | Only if the previous version already respects it, and so do the stored rows |
| Take a value out of a `CHECK` or an enum | Only once no deployed version writes it |

### When it has to be one release

A change that the previous release cannot run on needs a planned stop, and Dani's
agreement first. Add next to the migration, with its name:

- `db/planned-stops/NNNN_name.check.sql`: read only. Prints `STOP:` for what the
  migration would refuse, `NOTE:` for what it settles, and a last `RESULT:`.
- `db/planned-stops/NNNN_name.undo.sql`: rebuilds the previous schema from the
  new one, keeps what was written since, and deletes the row of `_migrations`.
  A later migration that drops something this file creates again needs its row
  deleted here too, or it would not run after the next deploy.

The deploy finds the second file in the image and does the stop, the dump and the
way back ([Parada planificada](../../deploy/README.md#parada-planificada)). The
migration compares its copy before dropping and refuses production without the
stop. `1038_rooms_one_row` and its test are the example. Locally, stop the API and
the worker before `pnpm migrate`.

Mobile apps never read the database, but a published version keeps asking the
API for the same fields. Dropping a column is not a reason to drop a field.

## What the runner does

- Applies the pending files in name order, one transaction each, with a lock so
  that two runs never overlap. If a file fails, its changes are undone and the
  deploy stops; the files before it stay applied.
- `CREATE INDEX CONCURRENTLY` cannot run inside that transaction. On a large
  table, a plain index blocks writes while it is built.
- Stores each checksum in `_migrations`. **An applied file cannot change**: the
  runner refuses to continue. Correct it with a new migration.
- Applies a file with a lower number than others already applied, so parallel
  branches can merge in any order. Do not depend on one that is not merged.
- Accepts a database with migrations it does not know, so that a previous
  version can start after a rollback.

CI builds an empty database from every file and compares it with `schema.dbml`.
It also upgrades a database from the target branch, which is where a migration
that only works on an empty database can fail. Neither has real rows: test
data changes against a copy that does.

`0001_hackos_baseline.sql` is the consolidated start. The files in
[`migration-history/`](../../apps/api/db/migration-history/) came before it and are
never applied. A database whose ledger comes from them must be recreated.
