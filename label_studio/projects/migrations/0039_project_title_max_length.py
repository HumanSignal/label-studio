"""Widen project.title from varchar(50) to varchar(100) without rewriting the table (UTC-1785).

PostgreSQL refuses to change the type of a column that a generated column reads, even a widening varchar
change, and project.search_vector was a STORED generated column over id, title and description (0029).
Dropping and re-adding the generated column would rewrite the whole table under an ACCESS EXCLUSIVE lock.
Instead, on PostgreSQL this migration:

1. turns search_vector into an ordinary column (DROP EXPRESSION keeps the stored values, no rewrite);
2. widens title (varchar(50) -> varchar(100) is binary-coercible: catalog change only, no rewrite);
3. adds a BEFORE INSERT / UPDATE trigger that computes the same expression, so the column stays stored and
   current exactly as before (recomputed only when id, title, description or search_vector are written).

The trigger's UPDATE OF list makes it depend on title too: a later type change of title, description or id
has to drop and recreate the trigger around the ALTER (cheap, unlike the generated column).

Every step is metadata-only but needs an ACCESS EXCLUSIVE lock on "project". If a long transaction holds any
lock on the table, the ALTER would wait for it and every new query on "project" would queue behind the waiting
ALTER. So each attempt waits for the lock at most LOCK_TIMEOUT and then gives up, holding nothing; the
migration tries ATTEMPTS times with PAUSE_SECONDS between attempts and fails if none got the lock.
Requires PostgreSQL 14+ (CREATE OR REPLACE TRIGGER).
"""

import logging
import time

import django.core.validators
from django.contrib.postgres.search import SearchVectorField
from django.db import OperationalError, connection, migrations, models, transaction
from django_migration_linter import IgnoreMigration

logger = logging.getLogger(__name__)

TITLE_MAX_LEN = 100
LOCK_TIMEOUT = '3s'
ATTEMPTS = 3
PAUSE_SECONDS = 20
LOCK_NOT_AVAILABLE = '55P03'  # PostgreSQL: "canceling statement due to lock timeout"

# Same expression as the generated column of 0029, over the row being written.
SEARCH_VECTOR_EXPRESSION = (
    "setweight(to_tsvector('english', COALESCE(CAST({row}id AS TEXT), '')), 'A') || "
    "setweight(to_tsvector('english', COALESCE({row}title, '')), 'B') || "
    "setweight(to_tsvector('english', COALESCE(SUBSTRING({row}description, 1, 250000), '')), 'C')"
)

# Order matters: a trigger with an UPDATE OF column list depends on those columns just like the generated
# column did, so title is widened after the expression is dropped and before the trigger exists.
FORWARD_SQL = [
    'ALTER TABLE "project" ALTER COLUMN "search_vector" DROP EXPRESSION IF EXISTS',
    f'ALTER TABLE "project" ALTER COLUMN "title" TYPE varchar({TITLE_MAX_LEN})',
    f"""
    CREATE OR REPLACE FUNCTION project_search_vector_update() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        NEW.search_vector := {SEARCH_VECTOR_EXPRESSION.format(row='NEW.')};
        RETURN NEW;
    END
    $$
    """,
    """
    CREATE OR REPLACE TRIGGER project_search_vector_trg
        BEFORE INSERT OR UPDATE OF id, title, description, search_vector ON "project"
        FOR EACH ROW EXECUTE FUNCTION project_search_vector_update()
    """,
]

GAVE_UP_MESSAGE = f"""
Migration projects.0039_project_title_max_length was NOT applied: no lock on table "project" within
{LOCK_TIMEOUT} in {ATTEMPTS} attempts ({PAUSE_SECONDS} s apart). Nothing was changed and nothing is left
locked; some long transaction is using the table. The application keeps working on the previous version.

What to do:
1. Find what holds the table (long transactions first):
     SELECT pid, now() - xact_start AS running_for, state, left(query, 120) AS query
     FROM pg_stat_activity
     WHERE xact_start IS NOT NULL AND pid <> pg_backend_pid()
     ORDER BY xact_start LIMIT 20;
2. When it has finished (or at a quiet time), run the migrations again: re-run the deploy / the
   migration job (container command "label-studio-migrate", i.e. "manage.py locked_migrate").
"""


def _is_lock_timeout(exc):
    cause = exc.__cause__
    return LOCK_NOT_AVAILABLE in (getattr(cause, 'sqlstate', None), getattr(cause, 'pgcode', None))


def widen_title(apps, schema_editor):
    connection = schema_editor.connection
    for attempt in range(1, ATTEMPTS + 1):
        try:
            # A savepoint: when the attempt times out, its lock requests and SET LOCAL are rolled back,
            # so nothing is held on "project" during the pause.
            with transaction.atomic(using=connection.alias):
                schema_editor.execute(f"SET LOCAL lock_timeout = '{LOCK_TIMEOUT}'")
                for statement in FORWARD_SQL:
                    schema_editor.execute(statement)
            return
        except OperationalError as exc:
            if not _is_lock_timeout(exc):
                raise
            if attempt == ATTEMPTS:
                logger.error(GAVE_UP_MESSAGE)
                raise
            logger.warning(
                'project.title: no lock on "project" within %s (attempt %s of %s), retrying in %s s',
                LOCK_TIMEOUT,
                attempt,
                ATTEMPTS,
                PAUSE_SECONDS,
            )
            time.sleep(PAUSE_SECONDS)


def restore_generated_column(apps, schema_editor):
    """Back to 0038: varchar(50) title and a generated search_vector. Fails if a title is longer than 50.

    Unlike the forward step, this rewrites the table (re-adding a generated column computes it for every row).
    """
    with schema_editor.connection.cursor() as cursor:
        cursor.execute(
            "SELECT 1 FROM pg_indexes WHERE tablename = 'project' AND indexname = 'project_search_vector_idx'"
        )
        had_search_index = cursor.fetchone() is not None
    statements = [
        'DROP TRIGGER IF EXISTS project_search_vector_trg ON "project"',
        'DROP FUNCTION IF EXISTS project_search_vector_update()',
        'ALTER TABLE "project" ALTER COLUMN "title" TYPE varchar(50)',
        'ALTER TABLE "project" DROP COLUMN "search_vector"',
        'ALTER TABLE "project" ADD COLUMN "search_vector" tsvector GENERATED ALWAYS AS '
        f'({SEARCH_VECTOR_EXPRESSION.format(row="")}) STORED',
    ]
    if had_search_index:
        statements.append('CREATE INDEX project_search_vector_idx ON "project" USING GIN (search_vector)')
    for statement in statements:
        schema_editor.execute(statement)


def title_field():
    return models.CharField(
        blank=True,
        default='',
        help_text=f'Project name. Must be between 3 and {TITLE_MAX_LEN} characters long.',
        max_length=TITLE_MAX_LEN,
        null=True,
        validators=[
            django.core.validators.MinLengthValidator(3),
            django.core.validators.MaxLengthValidator(TITLE_MAX_LEN),
        ],
        verbose_name='title',
    )


class Migration(migrations.Migration):
    dependencies = [
        ('projects', '0038_projectimport_list_indexes_async'),
    ]

    if connection.vendor == 'postgresql':
        operations = [
            # Widening title is backward compatible: old code still validates 50 characters.
            IgnoreMigration(),
            migrations.SeparateDatabaseAndState(
                database_operations=[migrations.RunPython(widen_title, restore_generated_column)],
                state_operations=[
                    migrations.AlterField(
                        model_name='project',
                        name='search_vector',
                        field=SearchVectorField(editable=False, null=True),
                    ),
                    migrations.AlterField(model_name='project', name='title', field=title_field()),
                ],
            ),
        ]
    else:
        # No generated column outside PostgreSQL (see 0029): a plain AlterField works.
        operations = [
            # Widening title is backward compatible: old code still validates 50 characters.
            IgnoreMigration(),
            migrations.AlterField(model_name='project', name='title', field=title_field()),
        ]
