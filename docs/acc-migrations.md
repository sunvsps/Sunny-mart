# Deploying the UUID compatibility fix to ACC

Merge the updated `fix-prisma-acceptance` PR into `development`, then update the
`development` → `acceptance` PR. The fix includes the previous ACC hotfix, so keep
the new compatibility migrations when resolving any branch conflict.

The historical community migration accepts either TEXT or UUID `users.id`.
The historical UUID migration now casts values in place, inside one transaction,
instead of dropping columns. This repairs fresh replay and pending migrations.
Already successful migrations are not rerun by `prisma migrate deploy`; the new
`20261215140000_restore_uuid_integrity_checks` migration restores the two CHECK
constraints lost by the old UUID migration. Editing historical SQL does not itself
repair data that an earlier deployment already lost.

## Read-only ACC preflight

Use the ACC database connection in your deployment environment. Do not paste its
credentials into issues or logs. Take the normal database backup before deployment.

```sql
SELECT migration_name, started_at, finished_at, rolled_back_at
FROM "_prisma_migrations"
ORDER BY started_at;

SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (table_name, column_name) IN
    (('users', 'id'), ('reports', 'target_user_id'));

-- Both must return zero before the new integrity checks can be validated.
SELECT count(*) AS orders_without_exactly_one_source
FROM orders
WHERE (shop_id IS NULL) = (listing_id IS NULL);

SELECT count(*) AS reports_without_target
FROM reports
WHERE order_id IS NULL AND listing_id IS NULL AND post_id IS NULL
  AND booking_id IS NULL AND target_user_id IS NULL;
```

If either count is nonzero, reconcile those rows against the source/backup before
deploying. Do not delete records automatically or invent replacement IDs.

## Deploy

Run from the repository root with `DATABASE_URL` already set to ACC:

```sh
pnpm --filter @sunnymart/api exec prisma migrate status
pnpm --filter @sunnymart/api exec prisma migrate deploy
pnpm --filter @sunnymart/api exec prisma migrate status
```

If history contains a failed community migration (`finished_at` and
`rolled_back_at` are both NULL), first verify its error is the known UUID/TEXT FK
failure and that the patched checkout is deployed. The community migration can
retry the prior partial column additions. Only for that confirmed failed entry:

```sh
pnpm --filter @sunnymart/api exec prisma migrate resolve --rolled-back 20261214100000_sunny_community
pnpm --filter @sunnymart/api exec prisma migrate deploy
```

Do not resolve a successful migration or mark migrations applied merely to bypass
an error. If the old destructive UUID migration itself failed, inspect its partial
changes and restore missing data/constraints before retrying; the replacement SQL
cannot recover previously deleted values. Do not run `migrate reset`, `db push`, or
`migrate dev` against ACC to repair migration-history checksum differences.

## Regression checks

`python3 scripts/test-migrations.py` uses `TEST_DATABASE_URL` and a PostgreSQL role
that can create databases. It creates randomly named disposable test databases,
never resets the supplied database, and removes only databases it created.
It covers fresh replay, populated TEXT → UUID conversion, existing UUID with a
partial community migration, missing target columns, retries, restored CHECK/FK
constraints, and atomic failure for invalid legacy IDs. CI runs it before API tests.

For local Docker PostgreSQL, set `MIGRATION_TEST_PSQL` to a command such as
`docker exec -i sunny-uuid-ci-test psql` and use the container's database URL.

## Existing schema drift

The current Prisma model omits existing community columns such as
`reports.target_user_id`, verification flags, booking reviews, and
`orders.first_reply_seconds`. A schema diff therefore still reports these as
extra database columns; this predates this fix. This patch intentionally preserves
those columns and their data. Do not accept a generated migration that drops them
as part of the ACC rollout. Model alignment is a separate application change.
