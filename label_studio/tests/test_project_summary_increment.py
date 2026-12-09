"""Annotation saves increment ProjectSummary after commit, so the summary row is not held for the whole request (FIT-3875)."""

import time
from collections import Counter
from unittest import mock

import fakeredis
import pytest
from core.current_request import CurrentContext
from django.db import DatabaseError, OperationalError, connection, transaction
from django.test.utils import CaptureQueriesContext
from projects.functions import summary_delta
from projects.functions.summary_delta import SummaryDelta, apply_increment
from projects.functions.utils import recalculate_created_annotations_and_labels_from_scratch
from projects.models import ProjectSummary
from psycopg import errors as pg_errors
from tasks.models import Annotation, AnnotationDraft, Task
from tests.conftest import project_choices
from tests.utils import make_annotation, make_project, make_task

pytestmark = [
    pytest.mark.django_db,
    pytest.mark.skipif(connection.vendor != 'postgresql', reason='the increment SQL is PostgreSQL-only'),
]


def _choice(from_name, value):
    return {'from_name': from_name, 'to_name': 'xxx', 'type': 'choices', 'value': {'choices': [value]}}


def _flags(increment=False, delta=False):
    enabled = set()
    if increment:
        enabled.add(summary_delta.SUMMARY_INCREMENT_FLAG)
    if delta:
        enabled.add(summary_delta.SUMMARY_DELTA_FLAG)
    return mock.patch.object(summary_delta, 'flag_set_for_org_id', side_effect=lambda name, *a, **kw: name in enabled)


@pytest.fixture
def increment_on():
    with _flags(increment=True) as flag:
        yield flag


@pytest.fixture
def increment_off():
    with _flags() as flag:
        yield flag


@pytest.fixture
def project_with_tasks(business_client):
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    tasks = [make_task({'data': {'text': t}}, project) for t in ('a', 'b', 'c')]
    return project, tasks


def _counters(project):
    summary = ProjectSummary.objects.get(project=project)
    return {'created_annotations': summary.created_annotations, 'created_labels': summary.created_labels}


def _expected_from_scratch(project):
    summary = ProjectSummary.objects.get(project=project)
    recalculate_created_annotations_and_labels_from_scratch(project, summary, project.organization_id)
    return _counters(project)


def _annotate(user, task, *results):
    return make_annotation({'result': list(results), 'completed_by': user}, task.id)


def _draft(user, task, *results):
    return AnnotationDraft.objects.create(task=task, user=user, result=list(results))


def _draft_labels(project):
    return ProjectSummary.objects.get(project=project).created_labels_drafts


def _summary_updates(queries):
    return [q for q in queries.captured_queries if 'projects_projectsummary' in q['sql'] and 'UPDATE' in q['sql']]


def _lock_not_available():
    exc = OperationalError('lock timeout')
    exc.__cause__ = pg_errors.LockNotAvailable()
    return exc


# =========== apply_increment ===========


def test_apply_increment_adds_new_and_existing_keys(business_client):
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    ProjectSummary.objects.filter(project=project).update(
        created_annotations={'animals|xxx|choices': 2}, created_labels={'animals': {'Cat': 2}}
    )

    apply_increment(
        project.id,
        SummaryDelta(
            created_annotations=Counter({'animals|xxx|choices': 3, 'things|xxx|choices': 1}),
            created_labels={'animals': Counter(Cat=1, Dog=2), 'things': Counter(Car=1)},
        ),
    )

    assert _counters(project) == {
        'created_annotations': {'animals|xxx|choices': 5, 'things|xxx|choices': 1},
        'created_labels': {'animals': {'Cat': 3, 'Dog': 2}, 'things': {'Car': 1}},
    }


def test_apply_increment_handles_null_columns(business_client):
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    ProjectSummary.objects.filter(project=project).update(created_annotations=None, created_labels=None)

    apply_increment(project.id, SummaryDelta(created_labels={'animals': Counter(Cat=1)}))

    assert ProjectSummary.objects.get(project=project).created_labels == {'animals': {'Cat': 1}}


def test_apply_empty_increment_runs_no_sql(business_client):
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    with CaptureQueriesContext(connection) as queries:
        apply_increment(project.id, SummaryDelta())
    assert not queries.captured_queries


def test_apply_increment_with_thousands_of_labels(business_client):
    # O(1)-depth SQL handles thousands of distinct labels in a single UPDATE statement
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    labels = {f'label{i}': 1 for i in range(6000)}

    with CaptureQueriesContext(connection) as queries:
        apply_increment(project.id, SummaryDelta(created_labels={'animals': Counter(labels)}))

    assert len(_summary_updates(queries)) == 1
    assert ProjectSummary.objects.get(project=project).created_labels == {'animals': labels}


def test_apply_increment_handles_non_object_and_non_numeric_values(business_client):
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    ProjectSummary.objects.filter(project=project).update(
        all_data_columns=[],
        created_annotations={'animals|xxx|choices': 2, 'odd': 'x', 'null_val': None, 'untouched': 4},
        created_labels={
            'animals': {'Cat': 2, 'odd_label': 'y', 'null_label': None, 'untouched_label': 3},
            'odd_parent': 'z',
            'null_parent': None,
            'empty': {},
            'untouched_parent': {'Keep': 5},
        },
    )

    apply_increment(
        project.id,
        SummaryDelta(
            all_data_columns=Counter(text=1),
            created_annotations=Counter({'animals|xxx|choices': 3, 'odd': 1, 'null_val': 2, 'new|xxx|choices': 1}),
            created_labels={
                'animals': Counter(Cat=1, Dog=2, odd_label=1, null_label=4),
                'odd_parent': Counter(A=1),
                'null_parent': Counter(B=2),
                'empty': Counter(C=3),
                'things': Counter(Car=1),
            },
        ),
    )

    summary = ProjectSummary.objects.get(project=project)
    assert summary.all_data_columns == {'text': 1}
    assert summary.created_annotations == {
        'animals|xxx|choices': 5,
        'odd': 'x',
        'null_val': 2,
        'untouched': 4,
        'new|xxx|choices': 1,
    }
    assert summary.created_labels == {
        'animals': {'Cat': 3, 'Dog': 2, 'odd_label': 'y', 'null_label': 4, 'untouched_label': 3},
        'odd_parent': 'z',
        'null_parent': {'B': 2},
        'empty': {'C': 3},
        'untouched_parent': {'Keep': 5},
        'things': {'Car': 1},
    }


# =========== annotation saves, flag on ===========


def test_annotation_create_does_not_touch_summary_inside_transaction(
    project_with_tasks, business_client, increment_on, django_capture_on_commit_callbacks
):
    project, tasks = project_with_tasks

    with django_capture_on_commit_callbacks(execute=False) as callbacks:
        with CaptureQueriesContext(connection) as queries:
            _annotate(business_client.user, tasks[0], _choice('animals', 'Cat'))

    assert not _summary_updates(queries)
    assert callbacks


def test_annotation_saves_match_recalculation_from_scratch(
    project_with_tasks, business_client, increment_on, django_capture_on_commit_callbacks
):
    project, tasks = project_with_tasks
    user = business_client.user

    with django_capture_on_commit_callbacks(execute=True):
        _annotate(user, tasks[0], _choice('animals', 'Cat'))
    with django_capture_on_commit_callbacks(execute=True):
        _annotate(user, tasks[1], _choice('animals', 'Cat'), _choice('things', 'Car'))
    with django_capture_on_commit_callbacks(execute=True):
        annotation = _annotate(user, tasks[2], _choice('animals', 'Dog'))
    # an update decrements the old result (pre_save) and increments the new one (post_save)
    with django_capture_on_commit_callbacks(execute=True):
        annotation = Annotation.objects.get(id=annotation.id)
        annotation.result = [_choice('animals', 'Mouse')]
        annotation.save()

    actual = _counters(project)
    assert actual == _expected_from_scratch(project)
    assert actual['created_labels']['animals'] == {'Cat': 2, 'Mouse': 1}


def test_annotation_rollback_applies_nothing(
    project_with_tasks, business_client, increment_on, django_capture_on_commit_callbacks
):
    project, tasks = project_with_tasks
    before = _counters(project)

    with django_capture_on_commit_callbacks(execute=True) as callbacks:
        with pytest.raises(RuntimeError):
            with transaction.atomic():
                _annotate(business_client.user, tasks[0], _choice('animals', 'Cat'))
                raise RuntimeError('rollback')

    assert callbacks == []
    assert _counters(project) == before


def test_annotation_create_flag_off_keeps_inline_update(
    project_with_tasks, business_client, increment_off, django_capture_on_commit_callbacks
):
    project, tasks = project_with_tasks

    with mock.patch.object(summary_delta, 'schedule_summary_increment') as schedule:
        with CaptureQueriesContext(connection) as queries:
            _annotate(business_client.user, tasks[0], _choice('animals', 'Cat'))

    schedule.assert_not_called()
    assert _summary_updates(queries)
    assert _counters(project)['created_labels'] == {'animals': {'Cat': 1}}


def test_failure_after_commit_does_not_fail_the_annotation(
    project_with_tasks, business_client, increment_on, django_capture_on_commit_callbacks
):
    project, tasks = project_with_tasks

    with mock.patch.object(summary_delta, '_flush_increment', side_effect=RuntimeError('boom')):
        with django_capture_on_commit_callbacks(execute=True):
            annotation = _annotate(business_client.user, tasks[0], _choice('animals', 'Cat'))

    assert Annotation.objects.filter(id=annotation.id).exists()


# =========== busy summary row ===========


def _row_holder(project):
    import psycopg

    db = connection.settings_dict
    holder = psycopg.connect(
        host=db['HOST'], port=db['PORT'], user=db['USER'], password=db['PASSWORD'], dbname=db['NAME']
    )
    holder.execute('SELECT 1 FROM projects_projectsummary WHERE project_id = %s FOR UPDATE', [project.id])
    return holder


# transaction=True: the second connection must see the committed summary row to lock it
@pytest.mark.django_db(transaction=True)
def test_locked_summary_row_defers_increment_instead_of_waiting(business_client, settings):
    settings.PROJECT_SUMMARY_LOCK_TIMEOUT = '200ms'
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    ProjectSummary.objects.filter(project=project).update(created_labels={'animals': {'Cat': 2}})
    delta = SummaryDelta(created_labels={'animals': Counter(Cat=1)})
    summary_delta._local.busy_projects = set()

    holder = _row_holder(project)
    try:
        with mock.patch.object(summary_delta, 'defer_summary_increment') as defer:
            started = time.monotonic()
            summary_delta._flush_increment(project.id, project.organization_id, delta)
            elapsed = time.monotonic() - started
    finally:
        holder.rollback()
        holder.close()

    defer.assert_called_once_with(project.id, project.organization_id, delta)
    assert elapsed < 2
    assert ProjectSummary.objects.get(project=project).created_labels == {'animals': {'Cat': 2}}


def test_lock_timeout_defers_increments_to_job(
    project_with_tasks, business_client, increment_on, django_capture_on_commit_callbacks
):
    project, tasks = project_with_tasks
    redis = fakeredis.FakeStrictRedis()

    with (
        mock.patch.object(summary_delta, '_get_redis_connection', return_value=redis),
        mock.patch.object(summary_delta, '_apply_with_lock_timeout', side_effect=_lock_not_available()),
        mock.patch.object(summary_delta, 'enqueue_pending_summary_deltas') as enqueue,
    ):
        with django_capture_on_commit_callbacks(execute=True):
            _annotate(business_client.user, tasks[0], _choice('animals', 'Cat'))
        with django_capture_on_commit_callbacks(execute=True):
            _annotate(business_client.user, tasks[1], _choice('animals', 'Cat'), _choice('things', 'Car'))

        assert enqueue.call_count == 2
        assert redis.exists(summary_delta._pending_increment_key(project.id))

        summary_delta.apply_pending_summary_deltas(project.id, project.organization_id)

    assert not redis.exists(summary_delta._pending_increment_key(project.id))
    assert _counters(project) == _expected_from_scratch(project)


# =========== background job ===========


def test_job_applies_increments_before_decrements(business_client):
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    ProjectSummary.objects.filter(project=project).update(created_labels={'animals': {'Cat': 1}})
    redis = fakeredis.FakeStrictRedis()
    # Dog added and removed within one run: must end up dropped, not negative or missing the Cat change
    summary_delta._store_pending_delta(
        redis, project.id, SummaryDelta(created_labels={'animals': Counter(Cat=2, Dog=1)}), increment=True
    )
    summary_delta._store_pending_delta(redis, project.id, SummaryDelta(created_labels={'animals': Counter(Dog=1)}))

    with mock.patch.object(summary_delta, '_get_redis_connection', return_value=redis):
        summary_delta.apply_pending_summary_deltas(project.id, project.organization_id)

    assert ProjectSummary.objects.get(project=project).created_labels == {'animals': {'Cat': 3}}
    assert not redis.exists(summary_delta._pending_increment_key(project.id))
    assert not redis.exists(summary_delta._pending_delta_key(project.id))


def test_job_puts_increment_and_delta_back_when_apply_fails(business_client):
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    redis = fakeredis.FakeStrictRedis()
    increment = SummaryDelta(created_labels={'animals': Counter(Cat=2)})
    delta = SummaryDelta(created_labels={'animals': Counter(Dog=1)})
    summary_delta._store_pending_delta(redis, project.id, increment, increment=True)
    summary_delta._store_pending_delta(redis, project.id, delta)

    with (
        mock.patch.object(summary_delta, '_get_redis_connection', return_value=redis),
        mock.patch.object(summary_delta, 'apply_delta', side_effect=OperationalError('boom')),
    ):
        with pytest.raises(OperationalError):
            summary_delta.apply_pending_summary_deltas(project.id, project.organization_id)

    raw_increment = redis.hgetall(summary_delta._pending_increment_key(project.id))
    raw_delta = redis.hgetall(summary_delta._pending_delta_key(project.id))
    assert SummaryDelta.from_redis_fields(raw_increment) == increment
    assert SummaryDelta.from_redis_fields(raw_delta) == delta
    # the increment was rolled back together with the failed decrement
    assert ProjectSummary.objects.get(project=project).created_labels == {}


def test_defer_increment_without_redis_configured_applies_synchronously(business_client, settings):
    # Redis is not part of the deployment (Community): there is no job to hand the increment to
    settings.REDIS_ENABLED = False
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)

    with mock.patch.object(summary_delta, '_get_redis_connection', return_value=None):
        summary_delta.defer_summary_increment(
            project.id, project.organization_id, SummaryDelta(created_labels={'animals': Counter(Cat=1)})
        )

    assert ProjectSummary.objects.get(project=project).created_labels == {'animals': {'Cat': 1}}


def test_defer_increment_with_redis_down_drops_it_without_waiting_for_the_row(business_client, settings):
    # Redis is configured but not answering: waiting for the busy row here would pile requests up on it
    settings.REDIS_ENABLED = True
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)

    with mock.patch.object(summary_delta, '_get_redis_connection', return_value=None):
        with mock.patch.object(summary_delta, 'apply_increment') as apply_increment:
            summary_delta.defer_summary_increment(
                project.id, project.organization_id, SummaryDelta(created_labels={'animals': Counter(Cat=1)})
            )

    apply_increment.assert_not_called()
    assert ProjectSummary.objects.get(project=project).created_labels == {}


# =========== inline path failure (flag off) ===========


def _failing_atomic_update(self, annotations):
    # a real database error, so the transaction would be aborted without a savepoint
    with connection.cursor() as cursor:
        cursor.execute('SELECT 1/0')


def test_failed_inline_update_does_not_fail_the_annotation(
    project_with_tasks, business_client, increment_off, django_capture_on_commit_callbacks
):
    project, tasks = project_with_tasks

    with mock.patch.object(ProjectSummary, '_atomic_update_created_annotations_and_labels', _failing_atomic_update):
        with django_capture_on_commit_callbacks(execute=True):
            with transaction.atomic():
                annotation = _annotate(business_client.user, tasks[0], _choice('animals', 'Cat'))
                # the outer transaction is still usable after the failed summary UPDATE
                assert Task.objects.filter(id=tasks[0].id).exists()

    assert Annotation.objects.filter(id=annotation.id).exists()
    # the failed increment is deferred and applied after commit, not lost
    assert _counters(project)['created_labels'] == {'animals': {'Cat': 1}}


def test_failed_inline_update_has_no_read_modify_write_fallback(
    project_with_tasks, business_client, increment_off, django_capture_on_commit_callbacks
):
    project, tasks = project_with_tasks

    with (
        mock.patch.object(ProjectSummary, '_atomic_update_created_annotations_and_labels', _failing_atomic_update),
        mock.patch.object(ProjectSummary, 'save', autospec=True) as save,
    ):
        with django_capture_on_commit_callbacks(execute=True):
            _annotate(business_client.user, tasks[0], _choice('animals', 'Cat'))

    assert not [c for c in save.call_args_list if 'created_annotations' in (c.kwargs.get('update_fields') or [])]


def test_inline_increment_with_thousands_of_labels_succeeds_in_one_statement(
    project_with_tasks, business_client, increment_off, parking_redis, django_capture_on_commit_callbacks
):
    # e.g. "Reset cache" or bulk import of a project with a large Taxonomy: O(1)-depth SQL succeeds inline
    project, tasks = project_with_tasks
    labels = [f'label{i}' for i in range(5000)]
    result = {'from_name': 'animals', 'to_name': 'xxx', 'type': 'choices', 'value': {'choices': labels}}
    summary = ProjectSummary.objects.get(project=project)

    with django_capture_on_commit_callbacks(execute=False) as callbacks:
        with CaptureQueriesContext(connection) as queries:
            summary.update_created_annotations_and_labels([{'result': [result]}])

    assert callbacks == []
    assert not parking_redis.exists(summary_delta._pending_increment_key(project.id))
    assert len(_summary_updates(queries)) == 1
    assert _counters(project)['created_labels'] == {'animals': {label: 1 for label in labels}}


# =========== flag ===========


@pytest.mark.django_db(transaction=True)
def test_increment_flag_is_read_once_per_request(business_client):
    request = mock.Mock(user=None)
    CurrentContext.set_request(request)
    try:
        with _flags(increment=True) as flag:
            assert summary_delta.use_summary_increment(1)
            assert summary_delta.use_summary_increment(1)
            assert summary_delta.use_summary_increment(2)
            assert not summary_delta.use_summary_delta(1)
    finally:
        CurrentContext.clear()

    increment_calls = [c for c in flag.call_args_list if c.args[0] == summary_delta.SUMMARY_INCREMENT_FLAG]
    assert len(increment_calls) == 2


# =========== concurrent annotation creates on one project ===========

_WRITERS = 6
_HOLD_SECONDS = 0.5


def _concurrent_creates(user, tasks, draft_ids=None):
    """Create one annotation per task from parallel threads, each holding its transaction open like a slow request.

    With ``draft_ids`` each thread also deletes its draft in the same transaction, as a labeling UI submit does.
    Returns the wall time and any exceptions the threads raised.
    """
    import threading

    from django.db import connections

    barrier = threading.Barrier(len(tasks))
    errors = []

    def writer(task, draft_id):
        try:
            barrier.wait()
            with transaction.atomic():
                _annotate(user, task, _choice('animals', 'Cat'))
                if draft_id is not None:
                    AnnotationDraft.objects.get(id=draft_id).delete()
                # the rest of the request (task counters, events, exports) runs in the same transaction
                time.sleep(_HOLD_SECONDS)
        except Exception as exc:  # pragma: no cover - reported by the assertion
            errors.append(exc)
        finally:
            connections.close_all()

    draft_ids = draft_ids or [None] * len(tasks)
    threads = [threading.Thread(target=writer, args=(task, draft_id)) for task, draft_id in zip(tasks, draft_ids)]
    started = time.monotonic()
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=60)
    return time.monotonic() - started, errors


@pytest.mark.django_db(transaction=True)
def test_concurrent_annotation_creates_do_not_serialize_on_summary_row(business_client):
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    tasks = [make_task({'data': {'text': str(i)}}, project) for i in range(_WRITERS)]
    redis = fakeredis.FakeStrictRedis()

    with (
        _flags(increment=True),
        mock.patch.object(summary_delta, '_get_redis_connection', return_value=redis),
        mock.patch.object(summary_delta, 'enqueue_pending_summary_deltas'),
    ):
        elapsed, errors = _concurrent_creates(business_client.user, tasks)
        # increments that found the row busy were parked for the job
        summary_delta.apply_pending_summary_deltas(project.id, project.organization_id)

    assert errors == []
    # the transactions overlap instead of queueing on the summary row: serialized takes at least
    # WRITERS * HOLD, and the flag-off test below asserts at least (WRITERS - 1) * HOLD
    assert elapsed < (_WRITERS - 1) * _HOLD_SECONDS
    assert Annotation.objects.filter(project=project).count() == _WRITERS
    assert _counters(project)['created_labels'] == {'animals': {'Cat': _WRITERS}}
    assert _counters(project) == _expected_from_scratch(project)


@pytest.mark.django_db(transaction=True)
def test_concurrent_creates_with_draft_delete_do_not_serialize_on_summary_row(business_client):
    """Labeling UI submits: the annotator's draft is deleted in the same transaction as the create."""
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    tasks = [make_task({'data': {'text': str(i)}}, project) for i in range(_WRITERS)]
    drafts = [_draft(business_client.user, task, _choice('animals', 'Cat')) for task in tasks]
    # a second save adds the labels again: only the reset after the last delete clears this surplus, and no
    # request sees itself as the last one while the other deletes are still uncommitted
    drafts[0].save()
    assert _draft_labels(project) == {'animals': {'Cat': _WRITERS + 1}}
    redis = fakeredis.FakeStrictRedis()

    with (
        _flags(increment=True),
        mock.patch.object(summary_delta, '_get_redis_connection', return_value=redis),
        mock.patch.object(summary_delta, 'enqueue_pending_summary_deltas'),
    ):
        elapsed, errors = _concurrent_creates(business_client.user, tasks, draft_ids=[d.id for d in drafts])
        summary_delta.apply_pending_summary_deltas(project.id, project.organization_id)

    assert errors == []
    assert elapsed < (_WRITERS - 1) * _HOLD_SECONDS
    assert not AnnotationDraft.objects.filter(task__project=project).exists()
    assert _counters(project)['created_labels'] == {'animals': {'Cat': _WRITERS}}
    assert _draft_labels(project) == {}


@pytest.mark.django_db(transaction=True)
def test_concurrent_annotation_creates_serialize_with_flag_off(business_client):
    """Reproduces the incident: with the inline UPDATE, each create waits for the previous one to commit."""
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    tasks = [make_task({'data': {'text': str(i)}}, project) for i in range(_WRITERS)]

    with _flags():
        elapsed, errors = _concurrent_creates(business_client.user, tasks)

    assert errors == []
    assert elapsed >= (_WRITERS - 1) * _HOLD_SECONDS
    assert _counters(project)['created_labels'] == {'animals': {'Cat': _WRITERS}}


# =========== decrements stay behind increments (review of #4499) ===========


@pytest.fixture
def parking_redis():
    """Redis for parked deltas; the job is run explicitly by the test."""
    redis = fakeredis.FakeStrictRedis()
    with (
        mock.patch.object(summary_delta, '_get_redis_connection', return_value=redis),
        mock.patch.object(summary_delta, 'enqueue_pending_summary_deltas'),
    ):
        yield redis


def _create_with_busy_row(user, task, *results, callbacks):
    with mock.patch.object(summary_delta, '_apply_with_lock_timeout', side_effect=_lock_not_available()):
        with callbacks(execute=True):
            return _annotate(user, task, *results)


def test_edit_after_parked_create_matches_recalculation(
    project_with_tasks, business_client, increment_on, parking_redis, django_capture_on_commit_callbacks
):
    project, tasks = project_with_tasks
    user = business_client.user
    with django_capture_on_commit_callbacks(execute=True):
        _annotate(user, tasks[0], _choice('animals', 'Dog'))
    # first Cat of the project: its increment is parked because the row is busy
    annotation = _create_with_busy_row(
        user, tasks[1], _choice('animals', 'Cat'), callbacks=django_capture_on_commit_callbacks
    )
    assert summary_delta._has_pending_increment(project.id)

    with django_capture_on_commit_callbacks(execute=True):
        annotation = Annotation.objects.get(id=annotation.id)
        annotation.result = [_choice('animals', 'Dog')]
        annotation.save()
    summary_delta.apply_pending_summary_deltas(project.id, project.organization_id)

    assert _counters(project)['created_labels'] == {'animals': {'Dog': 2}}
    assert _counters(project) == _expected_from_scratch(project)


def test_delete_only_annotation_with_parked_create_matches_recalculation(
    project_with_tasks, business_client, increment_on, parking_redis, django_capture_on_commit_callbacks
):
    project, tasks = project_with_tasks
    annotation = _create_with_busy_row(
        business_client.user, tasks[0], _choice('animals', 'Cat'), callbacks=django_capture_on_commit_callbacks
    )

    with django_capture_on_commit_callbacks(execute=True):
        Annotation.objects.get(id=annotation.id).delete()
    summary_delta.apply_pending_summary_deltas(project.id, project.organization_id)

    assert _counters(project)['created_labels'] == {}
    assert _counters(project) == _expected_from_scratch(project)


def test_second_save_in_creating_transaction_matches_recalculation(
    project_with_tasks, business_client, increment_on, django_capture_on_commit_callbacks
):
    """No busy row: the create's increment is still waiting for commit when the next save decrements."""
    project, tasks = project_with_tasks

    with django_capture_on_commit_callbacks(execute=True):
        with transaction.atomic():
            annotation = _annotate(business_client.user, tasks[0], _choice('animals', 'Cat'))
            annotation.save(update_fields=['updated_at'])

    assert _counters(project)['created_labels'] == {'animals': {'Cat': 1}}
    assert _counters(project) == _expected_from_scratch(project)


def test_annotation_decrement_does_not_touch_summary_inside_transaction(
    project_with_tasks, business_client, increment_on, django_capture_on_commit_callbacks
):
    project, tasks = project_with_tasks
    with django_capture_on_commit_callbacks(execute=True):
        annotation = _annotate(business_client.user, tasks[0], _choice('animals', 'Cat'))

    with django_capture_on_commit_callbacks(execute=False):
        with CaptureQueriesContext(connection) as queries:
            Annotation.objects.get(id=annotation.id).delete()

    assert not _summary_updates(queries)


def test_decrement_is_deferred_while_increment_is_parked(business_client, parking_redis):
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    summary_delta._store_pending_delta(
        parking_redis, project.id, SummaryDelta(created_labels={'animals': Counter(Cat=1)}), increment=True
    )
    delta = SummaryDelta(created_labels={'animals': Counter(Cat=1)})

    with (
        mock.patch.object(summary_delta, 'apply_delta') as apply,
        mock.patch.object(summary_delta, 'defer_summary_delta') as defer,
    ):
        summary_delta._flush(project.id, project.organization_id, delta, wait_for_lock=True)

    apply.assert_not_called()
    defer.assert_called_once_with(project.id, project.organization_id, delta)


def test_failed_reset_keeps_parked_increments(business_client, parking_redis, django_capture_on_commit_callbacks):
    """Parked increments are dropped only by a reset that was actually written."""
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    summary_delta._store_pending_delta(
        parking_redis, project.id, SummaryDelta(created_labels={'animals': Counter(Cat=1)}), increment=True
    )
    delta = SummaryDelta(all_data_columns=Counter(text=1), reset={'created_labels'})
    # a real database error in the reset statement
    failing_sql = '(SELECT (1 / 0)::text::jsonb FROM (SELECT %s::jsonb) AS d)'

    with mock.patch.object(summary_delta, '_subtract_flat_sql', return_value=failing_sql):
        with django_capture_on_commit_callbacks(execute=True):
            with pytest.raises(DatabaseError):
                summary_delta.apply_delta(project.id, delta)

    assert summary_delta._has_pending_increment(project.id)


def test_dm_delete_all_annotations_drops_parked_increments(
    project_with_tasks, business_client, parking_redis, django_capture_on_commit_callbacks
):
    from data_manager.actions.basic import delete_tasks_annotations_job

    project, tasks = project_with_tasks
    with _flags(increment=True, delta=True):
        with django_capture_on_commit_callbacks(execute=True):
            _annotate(business_client.user, tasks[0], _choice('animals', 'Dog'))
        _create_with_busy_row(
            business_client.user, tasks[1], _choice('animals', 'Cat'), callbacks=django_capture_on_commit_callbacks
        )

        with django_capture_on_commit_callbacks(execute=True):
            delete_tasks_annotations_job(project.id, [t.id for t in tasks], None, business_client.user.id)
        summary_delta.apply_pending_summary_deltas(project.id, project.organization_id)

    assert _counters(project)['created_labels'] == {}
    assert _counters(project) == _expected_from_scratch(project)


# =========== draft deletes (labeling UI submits) ===========


def test_draft_delete_does_not_touch_summary_inside_transaction(
    project_with_tasks, business_client, increment_on, django_capture_on_commit_callbacks
):
    project, tasks = project_with_tasks
    draft = _draft(business_client.user, tasks[0], _choice('animals', 'Cat'))

    with django_capture_on_commit_callbacks(execute=False) as callbacks:
        with CaptureQueriesContext(connection) as queries:
            AnnotationDraft.objects.get(id=draft.id).delete()

    # neither UPDATE nor SELECT ... FOR UPDATE on the summary row
    assert not _summary_updates(queries)
    # the draft row itself is still locked before it is deleted
    assert [
        q for q in queries.captured_queries if AnnotationDraft._meta.db_table in q['sql'] and 'FOR UPDATE' in q['sql']
    ]
    assert callbacks
    assert not AnnotationDraft.objects.filter(id=draft.id).exists()


def test_draft_delete_applies_after_commit(
    project_with_tasks, business_client, increment_on, django_capture_on_commit_callbacks
):
    project, tasks = project_with_tasks
    user = business_client.user
    cat = _draft(user, tasks[0], _choice('animals', 'Cat'))
    cat_dog = _draft(user, tasks[1], _choice('animals', 'Cat'), _choice('animals', 'Dog'))
    # every draft save adds its labels again
    cat_dog.save()
    assert _draft_labels(project) == {'animals': {'Cat': 3, 'Dog': 2}}

    with django_capture_on_commit_callbacks(execute=True):
        AnnotationDraft.objects.get(id=cat.id).delete()
    assert _draft_labels(project) == {'animals': {'Cat': 2, 'Dog': 2}}

    # the last draft of the project clears the column, surplus of the second save included
    with django_capture_on_commit_callbacks(execute=True):
        AnnotationDraft.objects.get(id=cat_dog.id).delete()
    assert _draft_labels(project) == {}


def test_draft_deleted_twice_is_decremented_once(
    project_with_tasks, business_client, increment_on, django_capture_on_commit_callbacks
):
    """A retried submit deletes the same draft again: the second delete removes no row and no labels."""
    project, tasks = project_with_tasks
    user = business_client.user
    cat = _draft(user, tasks[0], _choice('animals', 'Cat'))
    _draft(user, tasks[1], _choice('animals', 'Cat'))
    first, second = AnnotationDraft.objects.get(id=cat.id), AnnotationDraft.objects.get(id=cat.id)

    with django_capture_on_commit_callbacks(execute=True):
        first.delete()
    with django_capture_on_commit_callbacks(execute=True) as callbacks:
        second.delete()

    assert callbacks == []
    assert _draft_labels(project) == {'animals': {'Cat': 1}}


def test_draft_delete_flag_off_keeps_locked_inline_update(
    project_with_tasks, business_client, increment_off, django_capture_on_commit_callbacks
):
    project, tasks = project_with_tasks
    user = business_client.user
    cat = _draft(user, tasks[0], _choice('animals', 'Cat'))
    _draft(user, tasks[1], _choice('animals', 'Dog'))

    with django_capture_on_commit_callbacks(execute=False):
        with CaptureQueriesContext(connection) as queries:
            AnnotationDraft.objects.get(id=cat.id).delete()

    assert [q for q in queries.captured_queries if 'projects_projectsummary' in q['sql'] and 'FOR UPDATE' in q['sql']]
    assert _draft_labels(project) == {'animals': {'Dog': 1}}


# =========== large label sets inline (review of #4499) ===========


def test_recalculate_from_scratch_with_5000_labels_succeeds_inline(
    project_with_tasks, business_client, increment_off, parking_redis, django_capture_on_commit_callbacks
):
    """Recalculating a project with 5,000+ distinct labels succeeds inline in one UPDATE without deferring."""
    project, tasks = project_with_tasks
    labels = [f'label{i}' for i in range(5000)]
    result = {'from_name': 'animals', 'to_name': 'xxx', 'type': 'choices', 'value': {'choices': labels}}
    Annotation.objects.bulk_create([Annotation(task=tasks[0], project=project, result=[result])])

    summary = ProjectSummary.objects.get(project=project)
    with django_capture_on_commit_callbacks(execute=False) as callbacks:
        with CaptureQueriesContext(connection) as queries:
            recalculate_created_annotations_and_labels_from_scratch(project, summary, project.organization_id)

    # Zeroing save registers only the pending-delta discard callback; no increment deferral occurs
    assert not parking_redis.exists(summary_delta._pending_increment_key(project.id))
    assert not [c for c in callbacks if '_flush_increment' in repr(c)]
    # 1 update_data_columns + 1 zeroing save + 1 single atomic increment UPDATE
    assert _counters(project)['created_labels'] == {'animals': {label: 1 for label in labels}}
    assert len([q for q in _summary_updates(queries) if 'jsonb_object_agg' in q['sql']]) == 1


# =========== drain races (review of #4499) ===========


def test_drain_is_atomic_across_increment_and_delta_keys(
    project_with_tasks, business_client, increment_on, django_capture_on_commit_callbacks
):
    """Increment and decrement keys are drained in one MULTI/EXEC so a create+edit cannot split across jobs."""
    project, tasks = project_with_tasks
    user = business_client.user
    redis = fakeredis.FakeStrictRedis()
    with django_capture_on_commit_callbacks(execute=True):
        _annotate(user, tasks[0], _choice('animals', 'Dog'))

    drain_pipelines = 0
    interleaved = False
    real_pipeline = redis.pipeline

    def tracking_pipeline(*args, **kwargs):
        pipe = real_pipeline(*args, **kwargs)
        real_execute = pipe.execute

        def wrapped_execute(*e_args, **e_kwargs):
            nonlocal drain_pipelines, interleaved
            # Count MULTI/EXEC pipelines that read/delete pending keys during the drain
            cmds = [cmd[0][0] for cmd in pipe.command_stack]
            is_drain = 'HGETALL' in cmds and 'DEL' in cmds
            res = real_execute(*e_args, **e_kwargs)
            if is_drain:
                drain_pipelines += 1
                if not interleaved:
                    # Simulate a busy create (Cat) + edit (Cat -> Dog) arriving right after the first drain pipeline
                    interleaved = True
                    ann = _create_with_busy_row(
                        user, tasks[1], _choice('animals', 'Cat'), callbacks=django_capture_on_commit_callbacks
                    )
                    with django_capture_on_commit_callbacks(execute=True):
                        ann = Annotation.objects.get(id=ann.id)
                        ann.result = [_choice('animals', 'Dog')]
                        ann.save()
            return res

        pipe.execute = wrapped_execute
        return pipe

    with (
        mock.patch.object(summary_delta, '_get_redis_connection', return_value=redis),
        mock.patch('core.job_deduplication._get_redis_connection', return_value=redis),
        mock.patch.object(summary_delta, 'enqueue_pending_summary_deltas'),
        mock.patch.object(redis, 'pipeline', side_effect=tracking_pipeline),
    ):
        summary_delta.apply_pending_summary_deltas(project.id, project.organization_id)
        # Follow-up job drains anything parked after the atomic drain
        summary_delta.apply_pending_summary_deltas(project.id, project.organization_id)

    assert _counters(project)['created_labels'] == {'animals': {'Dog': 2}}
    assert _counters(project) == _expected_from_scratch(project)
    # First run used 1 drain pipeline (not 2), follow-up run used 1 drain pipeline
    assert drain_pipelines == 2


def test_decrement_defers_while_worker_slot_is_running(
    project_with_tasks, business_client, increment_on, django_capture_on_commit_callbacks
):
    """A decrement arriving after drain but before PG commit defers because the worker slot is still active."""
    project, tasks = project_with_tasks
    user = business_client.user
    redis = fakeredis.FakeStrictRedis()
    followups = []

    with (
        mock.patch.object(summary_delta, '_get_redis_connection', return_value=redis),
        mock.patch('core.job_deduplication._get_redis_connection', return_value=redis),
        mock.patch('core.redis.start_job_async_or_sync', side_effect=lambda fn, *a, **kw: followups.append((fn, a))),
    ):
        with django_capture_on_commit_callbacks(execute=True):
            _annotate(user, tasks[0], _choice('animals', 'Dog'))
        # Busy create parks Cat increment and acquires keys.running via enqueue_with_deduplication
        annotation = _create_with_busy_row(
            user, tasks[1], _choice('animals', 'Cat'), callbacks=django_capture_on_commit_callbacks
        )
        assert redis.exists(summary_delta._keys(project.id).running)
        assert len(followups) == 1

        real_apply_increment = summary_delta.apply_increment
        edited = False

        def apply_increment_with_concurrent_edit(pid, delta):
            nonlocal edited
            if not edited:
                edited = True
                # At this instant increment_key is already deleted from Redis, keys.running is still set,
                # and apply_increment has NOT written Cat to Postgres yet.
                assert not redis.exists(summary_delta._pending_increment_key(pid))
                assert redis.exists(summary_delta._keys(pid).running)
                with django_capture_on_commit_callbacks(execute=True):
                    ann = Annotation.objects.get(id=annotation.id)
                    ann.result = [_choice('animals', 'Dog')]
                    ann.save()
            return real_apply_increment(pid, delta)

        with mock.patch.object(summary_delta, 'apply_increment', side_effect=apply_increment_with_concurrent_edit):
            summary_delta.apply_pending_summary_deltas(project.id, project.organization_id)

        summary_delta.apply_pending_summary_deltas(project.id, project.organization_id)

    assert _counters(project)['created_labels'] == {'animals': {'Dog': 2}}
    assert _counters(project) == _expected_from_scratch(project)
    # Follow-up job must have been enqueued for the deferred decrement (and any parked increment)
    assert len(followups) == 2


# =========== reset paths and autocommit discard (review of #4499) ===========


@pytest.mark.django_db(transaction=True)
def test_autocommit_failed_reset_lock_timeout_keeps_parked_increments(business_client, parking_redis, settings):
    """In autocommit mode, a reset blocked by lock_timeout must not discard parked increments."""
    settings.PROJECT_SUMMARY_LOCK_TIMEOUT = '50ms'
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    summary_delta._store_pending_delta(
        parking_redis, project.id, SummaryDelta(created_labels={'animals': Counter(Cat=1)}), increment=True
    )

    holder = _row_holder(project)
    try:
        with pytest.raises(OperationalError):
            summary_delta._apply_with_lock_timeout(
                project.id, SummaryDelta(reset={'created_labels', 'created_annotations'})
            )
    finally:
        holder.rollback()
        holder.close()

    assert parking_redis.exists(summary_delta._pending_increment_key(project.id))


def test_delete_all_tasks_drops_parked_increments_and_decrements(
    project_with_tasks, business_client, increment_on, parking_redis, django_capture_on_commit_callbacks
):
    """DM delete_tasks (all tasks) calls ProjectSummary.reset() and must discard parked deltas on commit."""
    from data_manager.actions.basic import delete_tasks

    project, tasks = project_with_tasks
    _create_with_busy_row(
        business_client.user, tasks[0], _choice('animals', 'Cat'), callbacks=django_capture_on_commit_callbacks
    )
    summary_delta._store_pending_delta(
        parking_redis, project.id, SummaryDelta(created_labels={'animals': Counter(Dog=1)})
    )
    assert parking_redis.exists(summary_delta._pending_increment_key(project.id))
    assert parking_redis.exists(summary_delta._pending_delta_key(project.id))

    with (
        mock.patch('data_manager.actions.basic.start_job_async_or_sync'),
        mock.patch('data_manager.actions.basic.emit_webhooks_for_instance'),
    ):
        with django_capture_on_commit_callbacks(execute=True):
            delete_tasks(project, project.tasks.all())

    summary_delta.apply_pending_summary_deltas(project.id, project.organization_id)
    assert _counters(project)['created_labels'] == {}
    assert _counters(project)['created_annotations'] == {}
    assert not parking_redis.exists(summary_delta._pending_increment_key(project.id))
    assert not parking_redis.exists(summary_delta._pending_delta_key(project.id))


def test_project_summary_reset_tasks_data_based_false_and_rollback(
    project_with_tasks, business_client, parking_redis, django_capture_on_commit_callbacks
):
    """reset(tasks_data_based=False) keeps all_data_columns deltas; rolled-back reset keeps everything."""
    project, _ = project_with_tasks
    parked = SummaryDelta(
        all_data_columns=Counter(text=1),
        created_annotations=Counter({'animals|xxx|choices': 1}),
        created_labels={'animals': Counter(Cat=1)},
        created_labels_drafts={'animals': Counter(Mouse=1)},
    )
    summary_delta._store_pending_delta(parking_redis, project.id, parked, increment=True)
    summary_delta._store_pending_delta(parking_redis, project.id, parked)

    # Rolled-back reset must not discard anything
    with django_capture_on_commit_callbacks(execute=True):
        with pytest.raises(RuntimeError):
            with transaction.atomic():
                project.summary.reset(tasks_data_based=True)
                raise RuntimeError('rollback')
    assert (
        SummaryDelta.from_redis_fields(parking_redis.hgetall(summary_delta._pending_increment_key(project.id)))
        == parked
    )
    assert (
        SummaryDelta.from_redis_fields(parking_redis.hgetall(summary_delta._pending_delta_key(project.id))) == parked
    )

    # Committed reset(tasks_data_based=False) drops annotation/label/draft deltas but preserves all_data_columns
    with django_capture_on_commit_callbacks(execute=True):
        project.summary.reset(tasks_data_based=False)
    remaining_inc = SummaryDelta.from_redis_fields(
        parking_redis.hgetall(summary_delta._pending_increment_key(project.id))
    )
    remaining_dec = SummaryDelta.from_redis_fields(parking_redis.hgetall(summary_delta._pending_delta_key(project.id)))
    assert remaining_inc == SummaryDelta(all_data_columns=Counter(text=1))
    assert remaining_dec == SummaryDelta(all_data_columns=Counter(text=1))


@pytest.mark.django_db(transaction=True)
def test_recalculate_from_scratch_drops_parked_increments_and_decrements(business_client, increment_on, parking_redis):
    """Reset cache (recalculate from scratch) must discard parked increments/decrements so counts are not skewed."""
    project = make_project(project_choices(), business_client.user, use_ml_backend=False)
    task_cat = make_task({'data': {'text': 'a'}}, project)
    task_dog = make_task({'data': {'text': 'b'}}, project)

    # Create Cat against a busy row -> parked in increment_key; create Dog normally + park a stale Dog decrement
    with mock.patch.object(summary_delta, '_apply_with_lock_timeout', side_effect=_lock_not_available()):
        _annotate(business_client.user, task_cat, _choice('animals', 'Cat'))
    _annotate(business_client.user, task_dog, _choice('animals', 'Dog'))
    summary_delta._store_pending_delta(
        parking_redis, project.id, SummaryDelta(created_labels={'animals': Counter(Dog=1)})
    )
    assert parking_redis.exists(summary_delta._pending_increment_key(project.id))
    assert parking_redis.exists(summary_delta._pending_delta_key(project.id))

    summary = ProjectSummary.objects.get(project=project)
    recalculate_created_annotations_and_labels_from_scratch(project, summary, project.organization_id)
    summary_delta.apply_pending_summary_deltas(project.id, project.organization_id)

    assert _counters(project)['created_labels'] == {'animals': {'Cat': 1, 'Dog': 1}}
    assert not parking_redis.exists(summary_delta._pending_increment_key(project.id))
    assert not parking_redis.exists(summary_delta._pending_delta_key(project.id))
