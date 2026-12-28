# Backups, restore and the maintenance lock (#539)

How to list, check and restore the S3 backups that `deploy/scripts/backup.sh` takes, and what users
see meanwhile. Only production has backups. Creating the bucket and turning them on:
[Backups in AWS S3](../../deploy/README.md#backups-in-aws-s3).

## Maintenance lock

While a restore replaces the database, the host keeps a file, `state.json`, in
`$HACKOS_DATA_DIR/maintenance`, which `api` mounts read-only. It is outside PostgreSQL because the
database is what is being replaced. A [planned stop](../../deploy/README.md#planned-stop) uses the
same file.

```json
{ "phase": "restoring", "restoreId": "…", "startedAt": "…", "etaAt": "…" }
```

The phases are `draining`, `restoring`, `verifying` and `failed`. No file means no maintenance. A file
that cannot be read blocks traffic.

| Piece | Behavior |
|---|---|
| API (`plugins/maintenance.ts`) | Every route except `/healthz`, `/readyz`, `/metrics` and `GET /api/public/maintenance` answers `503 maintenance_in_progress` with `Retry-After: 30` and `details.phase`. It runs before the session lookup, so nothing touches the database |
| `GET /api/public/maintenance` | `{ "active": false }`, or `active: true` with the content of the file. Reads only the file, cached for 1 s |
| Web | The first `503 maintenance_in_progress` replaces the app with a waiting screen. It asks every 10 s and reloads when the lock is gone |
| Mobile | A blocking screen that asks the same and resumes by itself |

With `failed` the lock stays and the screens say that an administrator is needed. Nothing reopens a
half-restored database by itself.

## Commands

On the host, `/opt/hackos/services.sh production backups <command>`, or **Backups and restore** in
`services.sh production shell`. Both call `/opt/hackos/backup.sh production <command>`.

| Command | What it does |
|---|---|
| `create` (default) | Saves the dump in `snapshots/<id>/postgres.dump`, copies the new files to `minio/` and writes the manifest last (image, last migration, size and ETag of the dump). Deployments call it before `migrate` when `BACKUPS_ENABLED=true` |
| `list` | Recent snapshots with image, last migration and size. An `incomplete` one has no manifest and is never restored |
| `status` | Age of the latest snapshot, the maintenance lock and leftover databases. Exits with 1 when the snapshot is older than the schedule allows: 26 h daily, 8 days weekly, 32 days monthly. Takes no lock, so it is safe at any time |
| `verify [id\|latest]` | Restores into a scratch database, checks last migration, number of tables, size and ETag, deletes it and prints how long it took. Live data and users are not touched |
| `restore [id\|latest]` | See below. Asks you to type `restore production`. `--yes` skips the question and `--no-pre-backup` skips step 3 |
| `undo` | Goes back to the database that the last restore replaced, with the same lock |
| `unlock` | Removes the lock of a failed restore, after you have checked the database |
| `drop-prev NAME` | Deletes a `*_prev_*` or `*_undone_*` database to free disk |

## What a restore does

1. Restores the snapshot into `<db>_incoming` and checks it, with users still online.
2. Writes the lock (`draining`), waits `HACKOS_DRAIN_SECONDS` (10) and stops the worker.
3. Takes a snapshot of the live state, so the way back also has a backup.
4. With the lock in `restoring`, forbids connections, ends the open sessions and renames `<db>` to
   `<db>_prev_<id>` and `<db>_incoming` to `<db>`.
5. Copies the files of the snapshot back to MinIO without deleting any, empties Valkey, recreates `api`
   and `worker`, which migrates forward, and writes the audit entry `database.restored`.
6. Removes the lock.

The replaced database stays as `<db>_prev_<id>` until you run `drop-prev`.

**If it fails before step 4**, nothing live has changed: the script reopens by itself and deletes the
scratch database. **If it fails after**, the lock stays in `failed` and the script prints the two ways
out, `undo` and `unlock`.

The restore runs the images that are deployed now. When the snapshot comes from another release the
script says so; deploy that one afterwards with `services.sh production deploy sha-<commit> --both`.

Backups, restores and deployments share the lock `/opt/hackos/.deploy.lock`, so they never overlap. A
scheduled backup that finds it taken is skipped.

## Rehearse it

- `services.sh production backups verify latest` on the real host before an event. The time it prints is
  how long a restore takes.
- `deploy/qualification/backup-restore-drill.sh` runs the whole cycle against disposable containers:
  backup, verify, restore, undo, a corrupt snapshot that fails before the swap, and unlock. CI runs it
  every month and when the script changes (`.github/workflows/backup-restore-drill.yml`).

## Limits

- Dumps expire after 35 days, by the lifecycle rule of the bucket.
- The bucket has no versions, so only the latest version of each file is saved. A file that was
  overwritten cannot be recovered.
- Nothing warns about an old backup until infrastructure runs `status` on a timer and collects its file
  ([backup status metric](./observability.md#backup-status-metric)).
- S3 runs in the Compose service `backup-sync`, the only backup container with access to the internet.
