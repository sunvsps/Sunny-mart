#!/usr/bin/env python3
"""Replay migrations in disposable databases on a dedicated test database (requires psql)."""
import os
from pathlib import Path
import shlex
import subprocess
import uuid
from urllib.parse import urlsplit, urlunsplit

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = sorted((ROOT / 'apps/api/prisma/migrations').glob('*/migration.sql'))
COMMUNITY = '20261214100000_sunny_community'
UUID_IDS = '20261214110000_use_uuid_ids'
PSQL = shlex.split(os.environ.get('MIGRATION_TEST_PSQL', 'psql'))
URL = os.environ['TEST_DATABASE_URL']


def sql(query, schema=None, fail=False):
    parts = urlsplit(URL)
    database_url = urlunsplit(parts._replace(path='/' + schema)) if schema else URL
    result = subprocess.run(PSQL + [database_url, '-X', '-qAt', '-v', 'ON_ERROR_STOP=1'],
                            input=query, text=True, capture_output=True)
    if fail:
        assert result.returncode != 0, 'Expected SQL to fail'
    elif result.returncode:
        raise RuntimeError(result.stderr)
    return result.stdout.strip()


def apply(schema, name):
    path = next(p for p in MIGRATIONS if p.parent.name == name)
    sql(path.read_text(), schema)


def before_uuid(schema):
    for path in MIGRATIONS:
        if path.parent.name >= UUID_IDS:
            break
        sql(path.read_text(), schema)


FIXTURE = '''
INSERT INTO condos (id, name) VALUES ('00000000-0000-4000-8000-000000000001', 'Migration fixture');
INSERT INTO users (id, condo_id, phone_enc, phone_hash, phone_last4, nickname, room, pdpa_consent_at, updated_at)
VALUES ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001',
        'fixture', 'fixture', '0000', 'Fixture', '101', now(), now());
INSERT INTO "Post" (id, "authorId", tag, title, body)
VALUES ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'general', 'Fixture', 'Keep me');
INSERT INTO reports (id, reporter_id, post_id, target_user_id, reason)
VALUES ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000002',
        '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Fixture');
'''


def snapshot(schema):
    return sql('''SELECT json_build_array(
        (SELECT json_agg(t) FROM condos t), (SELECT json_agg(t) FROM users t),
        (SELECT json_agg(t) FROM "Post" t), (SELECT json_agg(t) FROM reports t));''', schema)


def check_integrity(schema):
    assert sql("SELECT count(*) FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname IN ('reports_has_target', 'orders_shop_xor_listing')", schema) == '2'
    sql('UPDATE reports SET post_id = NULL, target_user_id = NULL', schema, fail=True)
    sql("UPDATE reports SET target_user_id = '00000000-0000-4000-8000-000000000099'", schema, fail=True)


schemas = []
try:
    for scenario in ('fresh', 'populated_text', 'existing_uuid', 'invalid_id'):
        schema = 'migration_test_' + uuid.uuid4().hex
        sql(f'CREATE DATABASE "{schema}"')
        schemas.append(schema)
        if scenario == 'fresh':
            for path in MIGRATIONS:
                sql(path.read_text(), schema)
            sql(FIXTURE, schema)
            check_integrity(schema)
        else:
            before_uuid(schema)
            sql(FIXTURE, schema)
            original = snapshot(schema)
            if scenario == 'invalid_id':
                sql("INSERT INTO condos (id, name) VALUES ('not-a-uuid', 'Invalid')", schema)
                migration = next(p for p in MIGRATIONS if p.parent.name == UUID_IDS)
                sql(migration.read_text(), schema, fail=True)
                assert sql("SELECT data_type FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='users' AND column_name='id'", schema) == 'text'
                assert sql("SELECT count(*) FROM pg_constraint WHERE conrelid='reports'::regclass AND conname='reports_target_user_id_fkey'", schema) == '1'
                assert sql("SELECT count(*) FROM condos WHERE id='not-a-uuid'", schema) == '1'
            else:
                apply(schema, UUID_IDS)
                assert snapshot(schema) == original, 'UUID conversion changed fixture data'
                if scenario == 'existing_uuid':
                    # ACC: UUID parent, a partially applied TEXT child column, no FK.
                    sql('ALTER TABLE reports DROP CONSTRAINT reports_target_user_id_fkey; ALTER TABLE reports ALTER COLUMN target_user_id TYPE TEXT USING target_user_id::text;', schema)
                    apply(schema, COMMUNITY)
                    apply(schema, COMMUNITY)
                    assert snapshot(schema) == original, 'ACC repair changed fixture data'
                    # ACC with no target column yet, retaining other report references.
                    sql('ALTER TABLE reports DROP COLUMN target_user_id;', schema)
                    apply(schema, COMMUNITY)
                    sql("UPDATE reports SET target_user_id='00000000-0000-4000-8000-000000000002'", schema)
                    apply(schema, UUID_IDS)
                    assert snapshot(schema) == original, 'UUID retry changed fixture data'
                    # Simulate checks lost by the old deployed DROP COLUMN migration.
                    sql('ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_has_target; ALTER TABLE orders DROP CONSTRAINT orders_shop_xor_listing;', schema)
                for path in MIGRATIONS:
                    if path.parent.name > UUID_IDS:
                        sql(path.read_text(), schema)
                check_integrity(schema)
        print(f'PASS: {scenario}', flush=True)
finally:
    for schema in schemas:
        sql(f'DROP DATABASE "{schema}"')
