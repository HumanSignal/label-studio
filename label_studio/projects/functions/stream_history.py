from django.conf import settings
from django.db import transaction
from django.db.models import Count, Exists, OuterRef, Q
from projects.models import LabelStreamHistory
from tasks.models import Annotation, Task

TASK_ID_KEY = 'taskId'
ANNOTATION_ID_KEY = 'annotationId'


def add_stream_history(next_task, user, project):
    """Record ``next_task`` as the newest entry of the user's label stream history.

    A task that is already in the history moves to the end (keeping its annotation id), so
    the task next_task just served is always the last entry and the editor's "next" arrow
    cannot jump from it to older entries from previous sessions.
    """
    if next_task is None:
        return
    with transaction.atomic():
        history, _ = LabelStreamHistory.objects.get_or_create(user=user, project=project)
        entry = {TASK_ID_KEY: next_task.id, ANNOTATION_ID_KEY: None}
        data = []
        for item in history.data or []:
            if item[TASK_ID_KEY] == next_task.id:
                entry = item
            else:
                data.append(item)
        data.append(entry)
        history.data = data[-settings.LABEL_STREAM_HISTORY_LIMIT :]
        history.save()


def fill_history_annotation(user, task, annotation):
    history = user.histories.filter(project=task.project).first()
    if history and history.data:
        for item in history.data:
            if item[TASK_ID_KEY] == task.id:
                item[ANNOTATION_ID_KEY] = annotation.id
        history.save()


def get_label_stream_history(user, project):
    """The user's label stream history without deleted tasks and annotations.

    Only reads: saving the filtered list here could drop a task that next_task adds at the same time.
    """
    history = user.histories.filter(project=project).first()
    if history is None or not history.data:
        return []

    task_ids = {item[TASK_ID_KEY] for item in history.data}
    annotation_ids = {item[ANNOTATION_ID_KEY] for item in history.data}
    existing_task_ids = set(Task.objects.filter(pk__in=task_ids).values_list('id', flat=True))
    existing_annotation_ids = set(Annotation.objects.filter(pk__in=annotation_ids).values_list('id', flat=True))

    result = []
    for item in history.data:
        if item[TASK_ID_KEY] not in existing_task_ids:
            continue
        if item[ANNOTATION_ID_KEY] not in existing_annotation_ids:
            item[ANNOTATION_ID_KEY] = None
        result.append(item)
    return result


def label_stream_scope_tasks(request, project):
    """The tasks a Data Manager stream covers, from its ``query`` parameter (FIT-3976).

    A stream started from the Data Manager ("Label Tasks As Displayed", selected tasks) sends the same filters,
    ordering and selection as its next_task calls, as a JSON object in ``query``. Without ``query`` the stream
    covers the whole project.
    """
    import json
    from urllib.parse import unquote

    from data_manager.functions import get_prepare_params
    from rest_framework.exceptions import ValidationError

    if 'query' in request.GET:
        try:
            scope = json.loads(unquote(request.GET['query']))
        except ValueError:
            scope = None
        if not isinstance(scope, dict):
            raise ValidationError(
                {'query': 'Must be a JSON object with Data Manager filters, ordering or selectedItems'}
            )
    prepare_params = get_prepare_params(request, project)
    prepare_params.ordering = []
    return Task.prepared.only_filtered(prepare_params=prepare_params).order_by()


def scope_label_stream_history(request, project, history, tasks=None):
    """Keep the history entries a Data Manager stream may open (FIT-3976).

    The stored history is the user's whole project stream, from every session, so without this "previous" could
    open a task outside the stream. The stored history is not changed. Without ``query`` it is returned as is.
    ``tasks`` overrides the stream's tasks (LSE narrows them for Manual mode, as next_task does).
    """
    if not history or 'query' not in request.GET:
        return history

    if tasks is None:
        tasks = label_stream_scope_tasks(request, project)
    task_ids = [item[TASK_ID_KEY] for item in history]
    in_scope = set(tasks.filter(pk__in=task_ids).values_list('id', flat=True))
    return [item for item in history if item[TASK_ID_KEY] in in_scope]


def label_stream_counts(tasks, user, project):
    """The label stream counter ("M of N") over a Data Manager stream's tasks (FIT-3976).

    Same rule as the project's labeling queue (``ProjectSerializer.get_queue_total`` / ``get_queue_done``), over
    ``tasks`` only: the total is the tasks still unlabeled plus those the user already annotated, and done is
    those the user annotated (submitted only, when skipped tasks come back to the user).

    The stream reads it once when it opens: the total does not change when the user submits, and done moves by
    one per submit, which the editor counts itself. The user's annotations are matched with a semi-join, so
    the database reads whichever side is smaller, the tab or the user's annotations in the project.
    """
    tasks = tasks.order_by()
    mine = Annotation.objects.filter(task_id=OuterRef('pk'), completed_by_id=user.id, project_id=project.id)
    unlabeled = tasks.filter(is_labeled=False).count()
    labeled_mine, annotated = (
        tasks.filter(Exists(mine))
        .aggregate(labeled_mine=Count('pk', filter=Q(is_labeled=True)), annotated=Count('pk'))
        .values()
    )
    if project.skip_queue == project.SkipQueue.REQUEUE_FOR_ME:
        done = tasks.filter(Exists(mine.filter(was_cancelled=False))).count()
    else:
        done = annotated
    return {'queue_total': unlabeled + labeled_mine, 'queue_done': done}
