import logging
from collections import Counter
from typing import List, Optional, Tuple, Union

from core.feature_flags import flag_set
from core.utils.common import conditional_atomic, db_is_not_sqlite, load_func
from core.utils.db import fast_first
from django.conf import settings
from django.db.models import Case, Count, Exists, F, Max, OuterRef, Q, QuerySet, When
from django.db.models.fields import DecimalField
from projects.functions.stream_history import add_stream_history
from projects.models import Project
from tasks.models import Annotation, Task
from users.models import User

logger = logging.getLogger(__name__)


# Hook for GT-first gating (Enterprise can override via settings)
def _lso_should_attempt_gt_first(user: User, project: Project) -> bool:
    # Open-source default: if project enables annotator evaluation, allow it without onboarding gates
    return bool(project.annotator_evaluation_enabled)


get_tasks_agreement_queryset = load_func(settings.GET_TASKS_AGREEMENT_QUERYSET)
# Enterprise: the rule for projects whose Low Agreement Resolution triggers from dimension scores
low_agreement_by_dimension = load_func(settings.LOW_AGREEMENT_BY_DIMENSION)
should_attempt_ground_truth_first = (
    load_func(settings.SHOULD_ATTEMPT_GROUND_TRUTH_FIRST) or _lso_should_attempt_gt_first
)


# GT evaluation window: LSE-only feature, LSO default always returns False
def _lso_is_user_in_gt_evaluation_window(user: User, project: Project) -> bool:
    return False


is_user_in_gt_evaluation_window = (
    load_func(settings.IS_USER_IN_GT_EVALUATION_WINDOW) or _lso_is_user_in_gt_evaluation_window
)


def annotate_current_overlap(
    qs: QuerySet[Task],
    *,
    base: Optional[Q] = None,
) -> QuerySet[Task]:
    """Annotate ``current_overlap``: distinct Count of ``annotations__completed_by``.

    Pass ``base`` to restrict which annotations count (e.g. non-cancelled, non-ground-truth).
    """
    return qs.annotate(
        current_overlap=Count(
            'annotations__completed_by',
            distinct=True,
            filter=base,
        )
    )


# Enterprise can override via settings (same pattern as SHOULD_ATTEMPT_GROUND_TRUTH_FIRST)
annotate_current_overlap = load_func(settings.ANNOTATE_CURRENT_OVERLAP) or annotate_current_overlap


def get_next_task_logging_level(user: User) -> int:
    level = logging.DEBUG
    if flag_set('fflag_fix_back_dev_4185_next_task_additional_logging_long', user=user):
        level = logging.INFO
    return level


def _get_random_unlocked(task_query: QuerySet[Task], user: User, upper_limit=None) -> Union[Task, None]:
    for task in task_query.order_by('?').only('id')[: settings.RANDOM_NEXT_TASK_SAMPLE_SIZE]:
        try:
            task = Task.objects.select_for_update(skip_locked=True).get(pk=task.id)
            if not task.has_lock(user):
                return task
        except Task.DoesNotExist:
            logger.debug('Task with id {} locked'.format(task.id))


def _get_first_unlocked(tasks_query: QuerySet[Task], user) -> Union[Task, None]:
    # Skip tasks that are locked due to being taken by collaborators
    for task_id in tasks_query.values_list('id', flat=True):
        try:
            task = Task.objects.select_for_update(skip_locked=True).get(pk=task_id)
            if not task.has_lock(user):
                return task

        except Task.DoesNotExist:
            logger.debug('Task with id {} locked'.format(task_id))


DM_QUEUE_SCAN_BATCH_SIZE = 100


def _get_first_unlocked_in_batches(tasks_query: QuerySet[Task], user) -> Union[Task, None]:
    # Same as _get_first_unlocked, but reads the ordered ids in batches: a Data Manager tab can hold
    # many tasks, and usually one of the first few is free
    offset = 0
    while True:
        batch = tasks_query[offset : offset + DM_QUEUE_SCAN_BATCH_SIZE]
        task = _get_first_unlocked(batch, user)
        if task is not None or not batch.exists():
            return task
        offset += DM_QUEUE_SCAN_BATCH_SIZE


def _try_onboarding_ground_truth(tasks: QuerySet[Task], project: Project, user: User) -> Union[Task, None]:
    """Returns task from ground truth set for onboarding. Continuous GT flows through regular ordering."""
    # Check if user is in onboarding window - return early if not
    if not should_attempt_ground_truth_first(user, project):
        return None

    not_solved_tasks_with_ground_truths = _annotate_has_ground_truths(tasks).filter(has_ground_truths=True)
    if not_solved_tasks_with_ground_truths.exists():
        if project.sampling == project.SEQUENCE:
            return _get_first_unlocked(not_solved_tasks_with_ground_truths, user)
        return _get_random_unlocked(not_solved_tasks_with_ground_truths, user)
    return None


def _try_tasks_with_overlap(tasks: QuerySet[Task]) -> Tuple[Union[Task, None], QuerySet[Task]]:
    """Filter out tasks without overlap (doesn't return next task)"""
    tasks_with_overlap = tasks.filter(overlap__gt=1)
    if tasks_with_overlap.exists():
        return None, tasks_with_overlap
    else:
        return None, tasks.filter(overlap=1)


def _try_breadth_first(tasks: QuerySet[Task], user: User, project: Project) -> Union[Task, None]:
    """Try to find tasks with maximum amount of annotations, since we are trying to label tasks as fast as possible"""

    if project.annotator_evaluation_enabled:
        # When annotator evaluation is enabled, ground truth tasks accumulate overlap regardless of the maximum annotations setting.
        # If we include them, they will eventually be front-loaded by the breadth first logic.
        # So we exclude them from the candidates.
        # Onboarding tasks are served by _try_onboarding_ground_truth.
        # When no in progress tasks are found by breadth first, the next step in the pipeline will serve the remaining GT tasks.
        tasks = _annotate_has_ground_truths(tasks)
        tasks = tasks.filter(has_ground_truths=False)

    tasks = tasks.annotate(annotations_count=Count('annotations', filter=~Q(annotations__completed_by=user)))
    max_annotations_count = tasks.aggregate(Max('annotations_count'))['annotations_count__max']

    if max_annotations_count == 0 or max_annotations_count is None:
        # No tasks with annotations, let the next step in the pipeline handle it
        return None

    # Find tasks at the maximum amount of annotations
    candidates = tasks.filter(annotations_count=max_annotations_count)
    if candidates.exists():
        # Select randomly from candidates
        result = _get_random_unlocked(candidates, user)
        return result
    return None


def _try_uncertainty_sampling(
    tasks: QuerySet[Task],
    project: Project,
    user_solved_tasks_array: List[int],
    user: User,
    prepared_tasks: QuerySet[Task],
) -> Union[Task, None]:
    task_with_current_predictions = tasks.filter(predictions__model_version=project.model_version)
    if task_with_current_predictions.exists():
        logger.debug('Use uncertainty sampling')
        # collect all clusters already solved by user, count number of solved task in them
        user_solved_clusters = (
            prepared_tasks.filter(pk__in=user_solved_tasks_array)
            .annotate(cluster=Max('predictions__cluster'))
            .values_list('cluster', flat=True)
        )
        user_solved_clusters = Counter(user_solved_clusters)
        # order each task by the count of how many tasks solved in it's cluster
        cluster_num_solved_map = [When(predictions__cluster=k, then=v) for k, v in user_solved_clusters.items()]

        # WARNING! this call doesn't work after consequent annotate
        num_tasks_with_current_predictions = task_with_current_predictions.count()
        if cluster_num_solved_map:
            task_with_current_predictions = task_with_current_predictions.annotate(
                cluster_num_solved=Case(*cluster_num_solved_map, default=0, output_field=DecimalField())
            )
            # next task is chosen from least solved cluster and with lowest prediction score
            possible_next_tasks = task_with_current_predictions.order_by('cluster_num_solved', 'predictions__score')
        else:
            possible_next_tasks = task_with_current_predictions.order_by('predictions__score')

        num_annotators = project.annotators().count()
        if num_annotators > 1 and num_tasks_with_current_predictions > 0:
            # try to randomize tasks to avoid concurrent labeling between several annotators
            next_task = _get_random_unlocked(
                possible_next_tasks, user, upper_limit=min(num_annotators + 1, num_tasks_with_current_predictions)
            )
        else:
            next_task = _get_first_unlocked(possible_next_tasks, user)
    else:
        # uncertainty sampling fallback: choose by random sampling
        logger.debug(
            f'Uncertainty sampling fallbacks to random sampling '
            f'(current project.model_version={str(project.model_version)})'
        )
        next_task = _get_random_unlocked(tasks, user)
    return next_task


def _annotate_has_ground_truths(tasks: QuerySet[Task]) -> QuerySet[Task]:
    ground_truth = Annotation.objects.filter(task=OuterRef('pk'), ground_truth=True)
    return tasks.annotate(has_ground_truths=Exists(ground_truth))


def get_not_solved_tasks_qs(
    user: User,
    project: Project,
    prepared_tasks: QuerySet[Task],
    assigned_flag: Union[bool, None],
    queue_info: str,
) -> Tuple[QuerySet[Task], List[int], str, bool]:
    user_solved_tasks_array = user.annotations.filter(project=project, task__isnull=False)
    user_solved_tasks_array = user_solved_tasks_array.distinct().values_list('task__pk', flat=True)
    not_solved_tasks = prepared_tasks.exclude(pk__in=user_solved_tasks_array)

    # annotation can't have postponed draft, so skip annotation__project filter
    postponed_drafts = user.drafts.filter(task__project=project, was_postponed=True)
    if postponed_drafts.exists():
        user_postponed_tasks = postponed_drafts.distinct().values_list('task__pk', flat=True)
        not_solved_tasks = not_solved_tasks.exclude(pk__in=user_postponed_tasks)

    prioritized_on_agreement = False
    include_gt = is_user_in_gt_evaluation_window(user, project)

    # if annotator is assigned for tasks, they must solve it regardless of is_labeled=True
    if not assigned_flag:
        # low agreement strategy for auto-assigned annotators:
        # Include tasks that have been completed if their agreement is not at threshold
        if is_low_agreement_resolution_active(project, user, assigned_flag):
            lse_project = project.lse_project
            qs = annotate_current_overlap(get_tasks_agreement_queryset(not_solved_tasks))
            capacity_pred = Q(
                current_overlap__lt=F('overlap') + (lse_project.max_additional_annotators_assignable or 0)
            )

            dimension_rule = low_agreement_by_dimension(project) if low_agreement_by_dimension else None
            if dimension_rule:
                # Low tasks are those with a candidate row, and only the fresh ones among the lowest are served
                qs = dimension_rule.annotate_score(qs)
                fresh_task_ids = dimension_rule.fresh_candidate_task_ids(qs.filter(capacity_pred), project)
                low_agreement_pred = Q(pk__in=fresh_task_ids) | Q(is_labeled=False)
            else:
                low_agreement_pred = Q(_agreement__lt=lse_project.agreement_threshold, is_labeled=True) | Q(
                    is_labeled=False
                )

            if include_gt:
                qs = _annotate_has_ground_truths(qs)
                # Include GT tasks + apply low-agreement+capacity to the rest.
                not_solved_tasks = qs.filter(Q(has_ground_truths=True) | (low_agreement_pred & capacity_pred))
            else:
                not_solved_tasks = qs.filter(low_agreement_pred & capacity_pred)

            prioritized_on_agreement, not_solved_tasks = _prioritize_low_agreement_tasks(
                not_solved_tasks, lse_project, dimension_rule
            )

        # otherwise, filtering out completed tasks is sufficient
        else:
            if include_gt:
                # Include GT tasks + is labeled=False
                not_solved_tasks = _annotate_has_ground_truths(not_solved_tasks)
                not_solved_tasks = not_solved_tasks.filter(Q(is_labeled=False) | Q(has_ground_truths=True))
            else:
                not_solved_tasks = not_solved_tasks.filter(is_labeled=False)

    if not flag_set('fflag_fix_back_lsdv_4523_show_overlap_first_order_27022023_short'):
        # show tasks with overlap > 1 first (unless tasks are already prioritized on agreement)
        if project.show_overlap_first and not prioritized_on_agreement:
            # don't output anything - just filter tasks with overlap
            logger.debug(f'User={user.id} tries overlap first from prepared tasks')
            _, not_solved_tasks = _try_tasks_with_overlap(not_solved_tasks)
            queue_info += (' & ' if queue_info else '') + 'Show overlap first'

    # Strict task overlap enforcement: filter out tasks where overlap is already reached
    # This prevents users entering label stream from getting tasks that are already at their annotation limit
    # Note: Postponed tasks are NOT filtered here - they are served with overlap_reached flag
    # so users can see their work and understand why they can't submit
    if flag_set('fflag_feat_all_fit_1304_strict_overlap', user=user) and not assigned_flag:
        lse_project = getattr(project, 'lse_project', None)
        if lse_project and getattr(lse_project, 'strict_task_overlap', False):
            # Calculate effective overlap limit
            # When agreement_threshold is set, allow additional annotators up to max_additional_annotators_assignable
            max_additional = 0
            if lse_project.agreement_threshold is not None:
                max_additional = lse_project.max_additional_annotators_assignable or 0

            # Exclude tasks where current overlap >= effective limit.
            # Ground truth annotations don't count toward overlap.
            overlap_tasks_qs = annotate_current_overlap(
                Task.objects.filter(project=project),
                base=Q(annotations__was_cancelled=False, annotations__ground_truth=False),
            ).filter(current_overlap__gte=F('overlap') + max_additional)

            # Align bulk exclusion with Task.is_overlap_reached_for_user (LSE): while the user is
            # still in their GT evaluation window, tasks that have a ground truth annotation must
            # remain in the pool for onboarding / continuous GT — strict overlap must not empty the
            # label stream for those tasks.
            if include_gt:
                overlap_tasks_qs = overlap_tasks_qs.exclude(annotations__ground_truth=True)

            overlap_task_ids = list(overlap_tasks_qs.values_list('pk', flat=True))

            if overlap_task_ids:
                not_solved_tasks = not_solved_tasks.exclude(pk__in=overlap_task_ids)

    return not_solved_tasks, user_solved_tasks_array, queue_info, prioritized_on_agreement


def _prioritize_low_agreement_tasks(tasks, lse_project, dimension_rule=None):
    # if there are any tasks with agreement below the threshold which are labeled, prioritize them over the rest
    # and return all tasks to be considered for sampling in order by least agreement
    if dimension_rule:
        # tasks keep only the fresh candidates; order by the candidate's lowest dimension score
        if tasks.filter(_low_agreement_score__isnull=False, is_labeled=True).exists():
            return True, tasks.order_by('-is_labeled', '_low_agreement_score')
        return False, tasks

    prioritized_low_agreement = tasks.filter(_agreement__lt=lse_project.agreement_threshold, is_labeled=True)

    if prioritized_low_agreement.exists():
        return True, tasks.order_by('-is_labeled', '_agreement')

    return False, tasks


def get_next_task_without_dm_queue(
    user: User,
    project: Project,
    not_solved_tasks: QuerySet,
    assigned_flag: Union[bool, None],
    prioritized_low_agreement: bool,
) -> Tuple[Union[Task, None], bool, str]:
    next_task = None
    use_task_lock = True
    queue_info = ''

    # Manually assigned tasks
    if assigned_flag:
        logger.debug(f'User={user.id} try to get task from assigned')
        next_task = not_solved_tasks.first()
        use_task_lock = False
        queue_info += (' & ' if queue_info else '') + 'Manually assigned queue'

    # Task lock: if current user already has a locked task, return it (without setting the lock again)
    if not next_task:
        next_task = Task.get_locked_by(user, tasks=not_solved_tasks)
        if next_task:
            logger.debug(f'User={user.id} got already locked for them {next_task}')
            use_task_lock = False
            queue_info += (' & ' if queue_info else '') + 'Task lock'

    # Ground truth: attempt to label ground truth tasks in onboarding window
    if not next_task:
        logger.debug(f'User={user.id} tries ground truth from prepared tasks')
        next_task = _try_onboarding_ground_truth(not_solved_tasks, project, user)
        if next_task:
            queue_info += (' & ' if queue_info else '') + 'Onboarding ground truth queue'

    # Low agreement strategy: reassign this annotator to low agreement tasks
    if not next_task and prioritized_low_agreement:
        logger.debug(f'User={user.id} tries low agreement from prepared tasks')
        next_task = _get_first_unlocked(not_solved_tasks, user)
        if next_task:
            queue_info += (' & ' if queue_info else '') + 'Low agreement queue'

    # Breadth first: label in-progress tasks first;
    if not next_task and project.maximum_annotations > 1:
        # if there are already labeled tasks, but task.overlap still < project.maximum_annotations, randomly sampling from them
        logger.debug(f'User={user.id} tries depth first from prepared tasks')
        next_task = _try_breadth_first(not_solved_tasks, user, project)
        if next_task:
            queue_info += (' & ' if queue_info else '') + 'Breadth first queue'

    return next_task, use_task_lock, queue_info


def is_low_agreement_resolution_active(project: Project, user: User, assigned_flag: Union[bool, None]) -> bool:
    """Whether Low Agreement Resolution hands labeled tasks below the agreement threshold to this user."""
    if assigned_flag:
        return False
    lse_project = getattr(project, 'lse_project', None)
    return bool(
        lse_project
        and lse_project.agreement_threshold is not None
        and get_tasks_agreement_queryset
        and user.is_project_annotator(project)
        # Once the project used up its extra annotations, it behaves as if it had no agreement threshold
        and not lse_project.extra_annotations_cap_reached()
    )


def _low_agreement_requeue_q(
    project: Project, user: User, assigned_flag: Union[bool, None], requeued: QuerySet
) -> Optional[Q]:
    """Match the user's postponed or skipped tasks that are labeled and still below the agreement threshold.

    Room for another annotator is left to ``Task.has_lock`` at hand-out. With no extra annotators a labeled
    task has no room, and ``has_lock`` can't handle a null maximum, so those tasks stay out.
    """
    if not is_low_agreement_resolution_active(project, user, assigned_flag):
        return None
    lse_project = project.lse_project
    if not lse_project.max_additional_annotators_assignable:
        return None
    # A skip stays after its annotator submits the task later: don't hand them the task a second time.
    submitted = user.annotations.filter(project=project, was_cancelled=False).values('task_id')
    low_agreement_tasks = (
        get_tasks_agreement_queryset(Task.objects.filter(pk__in=requeued.values('task_id')), annotate=['_agreement'])
        .filter(is_labeled=True, _agreement__lt=lse_project.agreement_threshold)
        .exclude(pk__in=submitted)
    )
    return Q(task__in=low_agreement_tasks.values('pk'))


def _eligible_unfinished_or_gt_q(*, include_gt: bool) -> Q:
    """Match unfinished tasks, and (when in GT eval window) labeled GT tasks too.

    Postponed/skipped queues historically required ``task__is_labeled=False``. With
    Annotator Evaluation, overlap-full GT tasks are still eligible for the user
    (FIT-1631 main pool); postponed drafts on those tasks must re-enter the same way
    (FIT-2612).
    """
    if include_gt:
        return Q(task__is_labeled=False) | Q(task__annotations__ground_truth=True)
    return Q(task__is_labeled=False)


def skipped_queue(next_task, prepared_tasks, project, user, assigned_flag, queue_info):
    if not next_task and project.skip_queue == project.SkipQueue.REQUEUE_FOR_ME:
        include_gt = is_user_in_gt_evaluation_window(user, project)
        skipped = Q(project=project, task__isnull=False, was_cancelled=True)
        eligible = _eligible_unfinished_or_gt_q(include_gt=include_gt)
        low_agreement = _low_agreement_requeue_q(project, user, assigned_flag, user.annotations.filter(skipped))
        if low_agreement is not None:
            eligible |= low_agreement
        q = skipped & eligible
        skipped_tasks = user.annotations.filter(q).order_by('updated_at').values_list('task__pk', flat=True).distinct()
        if skipped_tasks.exists():
            preserved_order = Case(*[When(pk=pk, then=pos) for pos, pk in enumerate(skipped_tasks)])
            skipped_tasks = prepared_tasks.filter(pk__in=skipped_tasks).order_by(preserved_order)

            # for assigned annotators locks don't make sense, moreover,
            # _get_first_unlocked breaks label stream for manual mode because
            # it evaluates locks based on auto-mode logic and returns None
            # when there are no more tasks to label in auto-mode
            if assigned_flag:
                next_task = fast_first(skipped_tasks)
            else:
                next_task = _get_first_unlocked(skipped_tasks, user)
            queue_info = 'Skipped queue'

    return next_task, queue_info


def postponed_queue(next_task, prepared_tasks, project, user, assigned_flag, queue_info):
    if not next_task:
        include_gt = is_user_in_gt_evaluation_window(user, project)
        postponed = Q(task__project=project, task__isnull=False, was_postponed=True)
        eligible = _eligible_unfinished_or_gt_q(include_gt=include_gt)
        low_agreement = _low_agreement_requeue_q(project, user, assigned_flag, user.drafts.filter(postponed))
        if low_agreement is not None:
            eligible |= low_agreement
        q = postponed & eligible
        postponed_tasks = user.drafts.filter(q).order_by('updated_at').values_list('task__pk', flat=True).distinct()
        if postponed_tasks.exists():
            preserved_order = Case(*[When(pk=pk, then=pos) for pos, pk in enumerate(postponed_tasks)])
            postponed_tasks = prepared_tasks.filter(pk__in=postponed_tasks).order_by(preserved_order)

            # for assigned annotators locks don't make sense, moreover,
            # _get_first_unlocked breaks label stream for manual mode because
            # it evaluates locks based on auto-mode logic and returns None
            # when there are no more tasks to label in auto-mode
            if assigned_flag:
                next_task = fast_first(postponed_tasks)
            else:
                next_task = _get_first_unlocked(postponed_tasks, user)
            if next_task is not None:
                next_task.allow_postpone = False
            queue_info = 'Postponed draft queue'

    return next_task, queue_info


def get_task_from_qs_with_sampling(
    not_solved_tasks: QuerySet[Task],
    user_solved_tasks_array: List[int],
    prepared_tasks: QuerySet,
    user: User,
    project: Project,
    queue_info: str,
) -> Tuple[Union[Task, None], str]:
    next_task = None
    if project.sampling == project.SEQUENCE:
        logger.debug(f'User={user.id} tries sequence sampling from prepared tasks')
        next_task = _get_first_unlocked(not_solved_tasks, user)
        if next_task:
            queue_info += (' & ' if queue_info else '') + 'Sequence queue'

    elif project.sampling == project.UNCERTAINTY:
        logger.debug(f'User={user.id} tries uncertainty sampling from prepared tasks')
        next_task = _try_uncertainty_sampling(not_solved_tasks, project, user_solved_tasks_array, user, prepared_tasks)
        if next_task:
            queue_info += (' & ' if queue_info else '') + 'Active learning or random queue'

    elif project.sampling == project.UNIFORM:
        logger.debug(f'User={user.id} tries random sampling from prepared tasks')
        next_task = _get_random_unlocked(not_solved_tasks, user)
        if next_task:
            queue_info += (' & ' if queue_info else '') + 'Uniform random queue'

    return next_task, queue_info


def get_next_task(
    user: User,
    prepared_tasks: QuerySet,
    project: Project,
    dm_queue: Union[bool, None],
    assigned_flag: Union[bool, None] = None,
) -> Tuple[Union[Task, None], str]:
    logger.debug(f'get_next_task called. user: {user.id}, project: {project}, dm_queue: {dm_queue}')

    with conditional_atomic(predicate=db_is_not_sqlite):
        next_task = None
        use_task_lock = True
        queue_info = ''

        not_solved_tasks, user_solved_tasks_array, queue_info, prioritized_low_agreement = get_not_solved_tasks_qs(
            user, project, prepared_tasks, assigned_flag, queue_info
        )

        if not dm_queue:
            next_task, use_task_lock, queue_info = get_next_task_without_dm_queue(
                user, project, not_solved_tasks, assigned_flag, prioritized_low_agreement
            )

        if flag_set('fflag_fix_back_lsdv_4523_show_overlap_first_order_27022023_short'):
            # show tasks with overlap > 1 first
            if not next_task and project.show_overlap_first:
                # don't output anything - just filter tasks with overlap
                logger.debug(f'User={user.id} tries overlap first from prepared tasks')
                _, tasks_with_overlap = _try_tasks_with_overlap(not_solved_tasks)
                queue_info += (' & ' if queue_info else '') + 'Show overlap first'
                next_task, queue_info = get_task_from_qs_with_sampling(
                    tasks_with_overlap, user_solved_tasks_array, prepared_tasks, user, project, queue_info
                )

        if not next_task:
            if dm_queue:
                queue_info += (' & ' if queue_info else '') + 'Data manager queue'
                logger.debug(f'User={user.id} tries sequence sampling from prepared tasks')
                if assigned_flag:
                    # locks don't apply to manually assigned tasks (see skipped_queue)
                    next_task = not_solved_tasks.first()
                else:
                    # keep the tab's order, but skip tasks other users have reserved
                    next_task = _get_first_unlocked_in_batches(not_solved_tasks, user)

            else:
                next_task, queue_info = get_task_from_qs_with_sampling(
                    not_solved_tasks, user_solved_tasks_array, prepared_tasks, user, project, queue_info
                )

        next_task, queue_info = postponed_queue(next_task, prepared_tasks, project, user, assigned_flag, queue_info)

        next_task, queue_info = skipped_queue(next_task, prepared_tasks, project, user, assigned_flag, queue_info)

        if next_task and use_task_lock:
            # set lock for the task with TTL 3x time more then current average lead time (or 1 hour by default)
            next_task.set_lock(user)

        logger.log(
            get_next_task_logging_level(user),
            f'get_next_task finished. next_task: {next_task}, queue_info: {queue_info}',
        )

        # debug for critical overlap issue
        if next_task and flag_set('fflag_fix_back_dev_4185_next_task_additional_logging_long', user):
            try:
                count = next_task.annotations.filter(was_cancelled=False).count()
                task_overlap_reached = count >= next_task.overlap
                global_overlap_reached = count >= project.maximum_annotations
                locks = next_task.locks.count() > project.maximum_annotations - next_task.annotations.count()
                if next_task.is_labeled or task_overlap_reached or global_overlap_reached or locks:
                    from tasks.serializers import TaskSimpleSerializer

                    local = dict(locals())
                    local.pop('prepared_tasks', None)
                    local.pop('user_solved_tasks_array', None)
                    local.pop('not_solved_tasks', None)

                    task = TaskSimpleSerializer(next_task).data
                    task.pop('data', None)
                    task.pop('predictions', None)
                    for i, a in enumerate(task['annotations']):
                        task['annotations'][i] = dict(task['annotations'][i])
                        task['annotations'][i].pop('result', None)

                    project = next_task.project
                    project_data = {
                        'maximum_annotations': project.maximum_annotations,
                        'skip_queue': project.skip_queue,
                        'sampling': project.sampling,
                        'annotator_evaluation_enabled': project.annotator_evaluation_enabled,
                        'show_overlap_first': project.show_overlap_first,
                        'overlap_cohort_percentage': project.overlap_cohort_percentage,
                        'project_id': project.id,
                        'title': project.title,
                    }
                    logger.info(
                        f'DEBUG INFO: get_next_task is_labeled/overlap: '
                        f'LOCALS ==> {local} :: PROJECT ==> {project_data} :: '
                        f'NEXT_TASK ==> {task}'
                    )
            except Exception as e:
                logger.error(f'get_next_task is_labeled/overlap try/except: {str(e)}')
                pass

        add_stream_history(next_task, user, project)
        return next_task, queue_info
