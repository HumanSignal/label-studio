"""This file and its contents are licensed under the Apache License 2.0. Please see the included NOTICE for copyright information and LICENSE for a copy of the license."""

import logging
from collections.abc import Callable, MutableMapping

import ujson as json
from core.current_request import CurrentContext, get_current_request
from core.feature_flags import flag_set
from core.label_config import replace_task_data_undefined_with_config_field
from core.utils.common import load_func, retry_database_locked
from core.utils.db import fast_first
from core.utils.exceptions import extract_message
from django.conf import settings
from django.db import IntegrityError, transaction
from drf_spectacular.utils import extend_schema_field
from fsm.serializer_fields import FSMStateField, fsm_state_fields_enabled
from fsm.state_inference import get_or_infer_state
from fsm.utils import (
    FF_IMPORT_BULK_TASK_STATES,
    bulk_initialize_created_task_states,
    bulk_initialize_inferred_states,
    get_or_initialize_state,
    is_fsm_enabled,
)
from label_studio_sdk.label_interface import LabelInterface
from projects.models import Project
from rest_flex_fields import FlexFieldsModelSerializer
from rest_framework import generics, serializers
from rest_framework.exceptions import ValidationError
from rest_framework.fields import SkipField
from rest_framework.serializers import ModelSerializer
from rest_framework.settings import api_settings
from tasks.exceptions import AnnotationDuplicateError
from tasks.models import Annotation, AnnotationDraft, Prediction, PredictionMeta, Task
from tasks.ordering import apply_annotation_ordering, apply_prediction_ordering
from tasks.result_utils import dedupe_annotation_result_list, sanitize_null_bytes
from tasks.validation import TaskValidator
from users.models import User
from users.serializers import (
    AnnotatorReviewerFirewall,
    AnonymizedUserPrimaryKeyRelatedField,
    UserSerializer,
    is_user_deleted,
)

logger = logging.getLogger(__name__)


def sanitize_prediction_import_payload(prediction):
    """Drop only FSM `state` from prediction import payloads."""
    if not isinstance(prediction, MutableMapping):
        return prediction
    prediction.pop('state', None)
    return prediction


class PredictionQuerySerializer(serializers.Serializer):
    task = serializers.IntegerField(required=False, help_text='Task ID to filter predictions')
    project = serializers.IntegerField(required=False, help_text='Project ID to filter predictions')


@extend_schema_field(
    {
        'type': 'array',
        'title': 'Prediction result list',
        'description': 'List of prediction results for the task',
        'items': {
            'type': 'object',
            'title': 'Prediction result items (regions)',
            'description': 'List of predicted regions for the task',
        },
    }
)
class PredictionResultField(serializers.JSONField):
    pass


@extend_schema_field(
    {
        'type': 'array',
        'title': 'Annotation result list',
        'description': 'List of annotation results for the task',
        'items': {
            'type': 'object',
            'title': 'Annotation result items (regions)',
            'description': 'List of annotated regions for the task',
        },
    }
)
class AnnotationResultField(serializers.JSONField):
    pass


class ImmutableOnUpdateMixin:
    # not a docstring: serializers without their own would inherit it as their OpenAPI description
    # fields listed in `immutable_on_update` are ignored in the request body once the object exists
    immutable_on_update = ()

    def get_fields(self):
        fields = super().get_fields()
        if self.instance is not None:
            for name in self.immutable_on_update:
                if name in fields:
                    fields[name].read_only = True
        return fields


class PredictionSerializer(ImmutableOnUpdateMixin, ModelSerializer):
    immutable_on_update = ('task', 'project')

    result = PredictionResultField()
    model_version = serializers.CharField(
        allow_blank=True,
        required=False,
        help_text='Model version - tag for predictions that can be used to filter tasks in Data Manager, as well as '
        'select specific model version for showing preannotations in the labeling interface',
    )
    created_ago = serializers.CharField(default='', read_only=True, help_text='Delta time from creation time')

    def validate(self, data):
        """Validate prediction using LabelInterface against project configuration"""
        project = None
        if 'task' in data:
            project = data['task'].project
        elif 'project' in data:
            project = data['project']
        ff_user = project.organization.created_by if project else 'auto'

        # Only validate if we're updating the result field
        if 'result' not in data:
            return data

        if not project:
            raise ValidationError('Project is required for prediction validation')

        custom_interface_validator = load_func(getattr(settings, 'CUSTOM_INTERFACE_PREDICTION_VALIDATOR', None))
        if custom_interface_validator:
            validation_errors = custom_interface_validator(project, data.get('result', []))
            if validation_errors:
                raise ValidationError(f'Error validating prediction: {validation_errors}')

        if not flag_set('fflag_feat_utc_210_prediction_validation_15082025', user=ff_user):
            # Skip validation if feature flag is not set
            logger.info(
                f'Skipping prediction validation in PredictionSerializer for user {getattr(ff_user, "id", ff_user)}'
            )
            return super().validate(data)

        # Custom Interface projects normally keep the default <View></View>
        # label_config and are validated above against output_schema instead.
        if not project.label_config_is_not_default:
            return super().validate(data)

        # Validate prediction using LabelInterface
        li = LabelInterface(project.label_config)
        validation_errors = li.validate_prediction(data, return_errors=True)

        if validation_errors:
            raise ValidationError(f'Error validating prediction: {validation_errors}')

        return data

    class Meta:
        model = Prediction
        fields = '__all__'


class ListAnnotationSerializer(serializers.ListSerializer):
    pass


class CompletedByDMSerializer(UserSerializer):
    """DM column user snippet: fields must satisfy Data Manager MST `User` after camelCase."""

    class Meta:
        model = User
        fields = ['id', 'first_name', 'last_name', 'username', 'last_activity', 'avatar', 'email', 'initials']


class AnnotationSerializer(ImmutableOnUpdateMixin, FlexFieldsModelSerializer):
    """
    Annotation Serializer with FSM state support.

    Note: The 'state' field will be populated from the queryset annotation
    if present, preventing N+1 queries. Use .with_state() on your queryset.
    """

    immutable_on_update = ('task', 'project', 'parent_annotation', 'parent_prediction')

    state = FSMStateField(read_only=True)  # FSM state - automatically uses annotation if present
    """"""

    result = AnnotationResultField(required=False)
    # Set by the enterprise annotation API, which checks it against the task's scope
    asked_dimensions = serializers.ListField(
        child=serializers.CharField(),
        read_only=True,
        allow_null=True,
        help_text='Names of the dimensions the annotator was asked, for a partial annotation. Null for a full annotation',
    )
    locked_answers = serializers.ListField(
        child=serializers.DictField(),
        read_only=True,
        allow_null=True,
        help_text='For a partial annotation, the answers it was given pre-selected and locked, as result items. '
        'Never part of the result. Null when none',
    )
    created_username = serializers.SerializerMethodField(default='', read_only=True, help_text='Username string')
    created_ago = serializers.CharField(default='', read_only=True, help_text='Time delta from creation time')
    completed_by = AnonymizedUserPrimaryKeyRelatedField(required=False, queryset=User.objects.all())
    updated_by = AnonymizedUserPrimaryKeyRelatedField(
        required=False,
        allow_null=True,
        queryset=User.objects.all(),
        help_text='Last user who updated this annotation',
    )
    unique_id = serializers.CharField(required=False, write_only=True)

    def create(self, *args, **kwargs):
        try:
            return super().create(*args, **kwargs)
        except IntegrityError as e:
            errors = [
                'UNIQUE constraint failed: task_completion.unique_id',
                'duplicate key value violates unique constraint "task_completion_unique_id_key"',
            ]
            if any([error in str(e) for error in errors]):
                raise AnnotationDuplicateError()
            raise

    def validate_result(self, value):
        data = value
        # convert from str to json if need
        if isinstance(value, str):
            try:
                data = json.loads(value)
            except:  # noqa: E722
                raise ValueError('annotation "result" can\'t be parse from str to JSON')

        # check result is list
        if not isinstance(data, list):
            raise ValidationError('annotation "result" field in annotation must be list')

        # FIT-1669: collapse `(id, from_name, type)` collisions at the write boundary
        # so the annotation record never persists duplicate-id rows.
        return dedupe_annotation_result_list(data)

    def _resolve_project_for_validation(self, data):
        if 'task' in data:
            return data['task'].project
        if self.instance is not None:
            return self.instance.project
        task = self.context.get('task')
        if task is not None:
            return task.project
        return None

    def validate(self, data):
        """Validate annotation result against project config and custom interface output_schema."""
        if 'result' not in data or data.get('was_cancelled') is True:
            return super().validate(data)

        project = self._resolve_project_for_validation(data)
        custom_interface_validator = load_func(getattr(settings, 'CUSTOM_INTERFACE_ANNOTATION_VALIDATOR', None))
        if custom_interface_validator and project:
            task = data.get('task') or self.context.get('task') or getattr(self.instance, 'task', None)
            request = self.context.get('request')
            user = getattr(request, 'user', None) if request is not None else None
            # Integrity binds to the annotation author, not the acting user:
            # a reviewer editing a contributor's annotation must validate
            # against the contributor's uploads.
            if self.instance is not None:
                user = getattr(self.instance, 'completed_by', None) or user
            # A partial annotation is checked against the questions it was asked and the answers it was given
            # locked: the submitted ones, or on an edit the ones saved with the annotation.
            asked = (
                data['asked_dimensions']
                if 'asked_dimensions' in data
                else getattr(self.instance, 'asked_dimensions', None)
            )
            locked = (
                data['locked_answers'] if 'locked_answers' in data else getattr(self.instance, 'locked_answers', None)
            )
            validation_errors = custom_interface_validator(
                project,
                data.get('result', []),
                task=task,
                user=user,
                asked_dimensions=asked,
                locked_answers=locked,
            )
            if validation_errors:
                raise ValidationError(f'Error validating annotation: {validation_errors}')

        return super().validate(data)

    def get_created_username(self, annotation) -> str:
        user = annotation.completed_by
        if not user:
            return ''

        request = self.context.get('request')
        requester = getattr(request, 'user', None) if request is not None else None
        if AnnotatorReviewerFirewall.should_anonymize(user=user, requester=requester):
            return AnnotatorReviewerFirewall.role_label(user=user, requester=requester)

        project = self.context.get('project') or getattr(annotation, 'project', None)
        if is_user_deleted(user, context=self.context, project=project):
            return f'Deleted User {user.id} deleted-{user.id}-user@example.com, {user.id}'

        name = user.first_name
        if len(user.last_name):
            name = name + ' ' + user.last_name

        name += f' {user.email}, {user.id}'
        return name

    def to_representation(self, obj):
        """Remove state field if FSM state fields are disabled"""
        ret = super().to_representation(obj)
        if not fsm_state_fields_enabled(self.context):
            ret.pop('state', None)
        return ret

    class Meta:
        model = Annotation
        exclude = ['prediction', 'result_count']
        expandable_fields = {'completed_by': (CompletedByDMSerializer,)}


class AnnotationStubSerializer(FlexFieldsModelSerializer):
    """
    Lightweight Annotation Serializer for lazy loading.

    Returns only minimal metadata needed for annotation list display.
    Used when the client requests annotation stubs
    to improve performance for tasks with many annotations.

    Fields included:
    - id: for selection and hydration
    - created_username: for display in annotation list
    - created_ago: for display in annotation list (relative time string)
    - created_at: for TimeAgo component (actual timestamp)
    - updated_at: for Updated-at sorting in the annotations list
    - completed_by: user id for avatar lookup
    - ground_truth: for showing star indicator
    - was_cancelled: for skip queue / cancel-skip button display
    - is_stub: signals frontend to fetch full data on selection
    """

    created_username = serializers.SerializerMethodField(default='', read_only=True, help_text='Username string')
    created_ago = serializers.CharField(default='', read_only=True, help_text='Time delta from creation time')
    completed_by = AnonymizedUserPrimaryKeyRelatedField(required=False, queryset=User.objects.all())
    # Mark this as a stub so frontend knows to fetch full data on selection
    is_stub = serializers.SerializerMethodField(read_only=True)
    asked_dimensions = serializers.ListField(
        child=serializers.CharField(),
        read_only=True,
        allow_null=True,
        help_text='Names of the dimensions the annotator was asked, for a partial annotation. Null for a full annotation',
    )
    locked_answers = serializers.ListField(
        child=serializers.DictField(),
        read_only=True,
        allow_null=True,
        help_text='For a partial annotation, the answers it was given pre-selected and locked, as result items. '
        'Never part of the result. Null when none',
    )

    def get_created_username(self, annotation) -> str:
        user = annotation.completed_by
        if not user:
            return ''

        request = self.context.get('request')
        requester = getattr(request, 'user', None) if request is not None else None
        if AnnotatorReviewerFirewall.should_anonymize(user=user, requester=requester):
            return AnnotatorReviewerFirewall.role_label(user=user, requester=requester)

        project = self.context.get('project') or getattr(annotation, 'project', None)
        if is_user_deleted(user, context=self.context, project=project):
            return f'Deleted User {user.id} deleted-{user.id}-user@example.com, {user.id}'

        name = user.first_name
        if len(user.last_name):
            name = name + ' ' + user.last_name

        name += f' {user.email}, {user.id}'
        return name

    def get_is_stub(self, annotation) -> bool:
        return True

    class Meta:
        model = Annotation
        # Minimal fields for annotation list display only
        # ground_truth, created_at, updated_at, and was_cancelled are simple model fields (no extra query)
        fields = [
            'id',
            'created_username',
            'created_ago',
            'created_at',
            'updated_at',
            'completed_by',
            'ground_truth',
            'was_cancelled',
            'is_stub',
            'asked_dimensions',
            'locked_answers',
        ]


class TaskSimpleSerializer(ImmutableOnUpdateMixin, FlexFieldsModelSerializer):
    immutable_on_update = ('project',)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields['annotations'] = AnnotationSerializer(many=True, default=[], context=self.context, read_only=True)
        self.fields['predictions'] = PredictionSerializer(many=True, default=[], context=self.context, read_only=True)

    def to_representation(self, instance):
        project = instance.project
        if project:
            # resolve $undefined$ key in task data
            data = instance.data
            replace_task_data_undefined_with_config_field(data, project)

        return super().to_representation(instance)

    class Meta:
        model = Task
        exclude = ('precomputed_agreement', 'allow_skip')


class BaseTaskSerializer(ImmutableOnUpdateMixin, FlexFieldsModelSerializer):
    """Task Serializer with project scheme configs validation"""

    immutable_on_update = ('project',)

    def project(self, task=None):
        """Take the project from context"""
        if 'project' in self.context:
            project = self.context['project']
        elif 'view' in self.context and 'project_id' in self.context['view'].kwargs:
            kwargs = self.context['view'].kwargs
            project = generics.get_object_or_404(Project, kwargs['project_id'])
        elif task:
            project = task.project
        else:
            project = None
        return project

    def validate(self, task):
        instance = self.instance if hasattr(self, 'instance') else None

        project = self.project(task=instance)

        current_request = get_current_request()
        if current_request and current_request.method == 'POST' and not project:
            # raise ValidationError for the project field with standard DRF message
            try:
                self.fields['project'].fail('required')
            except ValidationError as exc:
                raise ValidationError(
                    {
                        'project': exc.detail,
                    }
                )

        validator = TaskValidator(
            project,
            instance=instance if 'data' not in task else None,
        )
        return validator.validate(task)

    def create(self, validated_data):
        # Full-overlap projects skip rearrangement on task add (`_update_tasks_states`
        # only rearranges when cohort < 100%). Seed overlap like bulk import / storage
        # sync so is_labeled uses maximum_annotations instead of the model default of 1.
        # Own this here so both POST /api/tasks/ and POST /api/projects/{id}/tasks/ agree.
        project = validated_data.get('project') or self.project()
        if 'overlap' not in validated_data and project is not None and project.overlap_cohort_percentage >= 100:
            validated_data['overlap'] = project.maximum_annotations
        return super().create(validated_data)

    def to_representation(self, instance):
        project = self.project(instance)
        if project:
            # resolve uri for storage (s3/gcs/etc)
            if self.context.get('resolve_uri', False):
                instance.data = instance.resolve_uris(instance.data, project)

            # resolve $undefined$ key in task data
            data = instance.data
            replace_task_data_undefined_with_config_field(data, project)

        return super().to_representation(instance)

    class Meta:
        model = Task
        exclude = ('precomputed_agreement', 'allow_skip')


FF_BROS_1092_IMPORT_UNKNOWN_COMPLETED_BY = 'fflag_fix_back_bros_1092_import_unknown_completed_by_short'

# Task.import_id is a BigIntegerField (Postgres bigint)
_BIGINT_MIN, _BIGINT_MAX = -(2**63), 2**63 - 1


def get_task_import_id(task: dict) -> int | None:
    """Source task id to keep as ``Task.import_id``: the root ``id`` of an imported task.

    Only a real integer that fits the column is kept. Imported JSON is often not ours: ``id`` can be a
    string, a UUID, a float or a 64-bit unsigned number from another tool. Label Studio always ignored
    a task ``id`` on import, so anything unusable is ignored again instead of failing the import.
    """
    value = task.get('id')
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return value if _BIGINT_MIN <= value <= _BIGINT_MAX else None


def resolve_completed_by_id(
    completed_by_value,
    members_email_to_id: dict,
    members_ids: set,
    default_user_id: int | None,
) -> int | None:
    """Resolve imported annotation's ``completed_by`` to a valid org-member user id.

    Used by both file imports (``BaseTaskSerializerBulk``) and storage syncs
    (``ImportStorage.add_task``) when
    ``fflag_fix_back_bros_1092_import_unknown_completed_by_short`` is enabled.
    Goal: never reject an import just because the original annotator is not a member
    of the receiving organization. Re-attribute to a sane fallback (importer for file
    imports, ``project.created_by`` for storage sync) so re-imports of cross-org
    snapshots work without manual cleanup.

    Supported input shapes (mirror what Export API can produce):
      - ``None``    -> ``default_user_id`` (annotation had no annotator).
      - ``int``     -> that id if it belongs to the org, otherwise ``default_user_id``.
      - ``dict``    -> try ``email`` first, then ``id``, otherwise ``default_user_id``.
      - any other shape -> ``default_user_id`` with a warning (we never raise here;
        the FF-off path retains strict legacy validation in
        ``_insert_valid_completed_by``).

    Args:
        completed_by_value: raw value from the imported annotation payload.
        members_email_to_id: mapping ``email -> user.id`` for the project organization.
        members_ids: set of ``user.id`` for the project organization.
        default_user_id: fallback id used when the value cannot be resolved.

    Returns:
        Resolved user id, or ``None`` when ``default_user_id`` is also ``None`` —
        caller is expected to drop the ``completed_by`` field so the underlying
        serializer treats it as missing.
    """
    # bool is a subclass of int in Python; reject up-front so True/False don't
    # accidentally match user id 1 / 0 via membership checks below.
    if isinstance(completed_by_value, bool):
        logger.warning('Unknown completed_by shape: %r, falling back to %s', completed_by_value, default_user_id)
        return default_user_id

    if completed_by_value is None:
        return default_user_id

    if isinstance(completed_by_value, int):
        if completed_by_value in members_ids:
            return completed_by_value
        return default_user_id

    if isinstance(completed_by_value, dict):
        email = completed_by_value.get('email')
        if isinstance(email, str) and email in members_email_to_id:
            return members_email_to_id[email]

        candidate_id = completed_by_value.get('id')
        # Same bool guard as above for the nested id field.
        if isinstance(candidate_id, bool):
            candidate_id = None
        if isinstance(candidate_id, int) and candidate_id in members_ids:
            return candidate_id

        return default_user_id

    logger.warning('Unknown completed_by shape: %r, falling back to %s', completed_by_value, default_user_id)
    return default_user_id


class BaseTaskSerializerBulk(serializers.ListSerializer):
    """Serialize task with annotation from source json data"""

    annotations = AnnotationSerializer(many=True, default=[], read_only=True)
    predictions = PredictionSerializer(many=True, default=[], read_only=True)

    @property
    def project(self):
        return self.context.get('project')

    @staticmethod
    def format_error(i, detail, item):
        if len(detail) == 1:
            code = f' {detail[0].code}' if detail[0].code != 'invalid' else ''
            return f'Error{code} at item {i}: {detail[0]} :: {item}'
        else:
            errors = ', '.join(detail)
            codes = [d.code for d in detail]
            return f'Errors {codes} at item {i}: {errors} :: {item}'

    def to_internal_value(self, data):
        """Body of run_validation for all data items"""
        if data is None:
            raise ValidationError('All tasks are empty (None)')

        if not isinstance(data, list):
            raise ValidationError({api_settings.NON_FIELD_ERRORS_KEY: 'not a list'}, code='not_a_list')

        if not self.allow_empty and len(data) == 0:
            if self.parent and self.partial:
                raise SkipField()
            raise ValidationError({api_settings.NON_FIELD_ERRORS_KEY: 'empty'}, code='empty')

        ret, errors = [], []
        self.annotation_count, self.prediction_count = 0, 0
        for i, item in enumerate(data):
            try:
                validated = self.child.validate(item)
            except ValidationError as exc:
                error = self.format_error(i, exc.detail, item)
                errors.append(error)
                # do not print to user too many errors
                if len(errors) >= 100:
                    errors[99] = '...'
                    break
            else:
                ret.append(validated)
                errors.append({})

                if 'annotations' in item:
                    self.annotation_count += len(item['annotations'])
                if 'predictions' in item:
                    self.prediction_count += len(item['predictions'])

        if any(errors):
            logger.warning("Can't deserialize tasks due to " + str(errors))
            raise ValidationError(errors)

        return ret

    @staticmethod
    def _insert_valid_completed_by(annotations, members_email_to_id, members_ids, default_user, ff_user=None):
        """Insert the correct id for completed_by by email/id in annotations.

        Two modes of operation, gated on
        ``fflag_fix_back_bros_1092_import_unknown_completed_by_short``:

        - FF on (BROS-1092 default): unknown annotators are silently re-attributed
          to ``default_user`` via :func:`resolve_completed_by_id` so cross-org
          re-imports do not 400. ``default_user`` here is the importer (when
          available in serializer context) or ``project.created_by`` as set by
          :meth:`BaseTaskSerializerBulk.create`.
        - FF off: keeps the historical strict validation that raises
          ``ValidationError`` for any value that doesn't resolve to an org member,
          preserving the legacy behavior for rollback.
        """
        use_fallback = flag_set(FF_BROS_1092_IMPORT_UNKNOWN_COMPLETED_BY, user=ff_user)

        for annotation in annotations:
            completed_by = annotation.get('completed_by')

            if use_fallback:
                resolved_id = resolve_completed_by_id(completed_by, members_email_to_id, members_ids, default_user.id)
                if resolved_id is not None:
                    annotation['completed_by_id'] = resolved_id
                annotation.pop('completed_by', None)
                continue

            # --- legacy FF-off branches -------------------------------------------------
            # no completed_by info found - just skip it, will be assigned to the user who imports
            if completed_by is None:
                annotation['completed_by_id'] = default_user.id

            # resolve annotators by email
            elif isinstance(completed_by, dict):
                if 'email' not in completed_by:
                    raise ValidationError("It's expected to have 'email' field in 'completed_by' data in annotations")

                email = completed_by['email']
                if email not in members_email_to_id:
                    if settings.ALLOW_IMPORT_TASKS_WITH_UNKNOWN_EMAILS:
                        annotation['completed_by_id'] = default_user.id
                    else:
                        raise ValidationError(f"Unknown annotator's email {email}")
                else:
                    # overwrite an actual member ID
                    annotation['completed_by_id'] = members_email_to_id[email]

            # old style annotators specification - try to find them by ID
            elif isinstance(completed_by, int) and completed_by in members_ids:
                annotation['completed_by_id'] = completed_by

            # in any other cases - import validation error
            else:
                raise ValidationError(
                    f"Import data contains completed_by={completed_by} which is not a valid annotator's email or ID"
                )
            annotation.pop('completed_by', None)

    @staticmethod
    def _insert_valid_user_reviews(dicts, members_email_to_id, default_user):
        """Insert correct user id by email from snapshot

        :param dicts: draft or review dicts from snapshot
        :param members_email_to_id: mapping from emails to current LS instance user IDs
        :param default_user: if email is not found in membr_email_to_id, this user will be used
        :return:
        """
        for obj in dicts:
            created_by = obj.get('created_by', {})
            email = created_by.get('email') if isinstance(created_by, dict) else None

            # user default user
            if email not in members_email_to_id:
                obj['created_by_id'] = default_user.id
                logger.warning('Email not found in members_email_to_id, default user used instead')

            # resolve annotators by email
            else:
                obj['created_by_id'] = members_email_to_id[email]

            obj.pop('created_by', None)

    @staticmethod
    def _insert_valid_user_drafts(dicts, members_email_to_id, default_user):
        """Insert correct user id by email from snapshot

        :param dicts: draft or review dicts from snapshot
        :param members_email_to_id: mapping from emails to current LS instance user IDs
        :param default_user: if email is not found in membr_email_to_id, this user will be used
        :return:
        """
        for obj in dicts:
            email = obj.get('user')

            # user default user
            if email not in members_email_to_id:
                obj['user_id'] = default_user.id
                logger.warning('Email not found in members_email_to_id, default user used instead')

            # resolve annotators by email
            else:
                obj['user_id'] = members_email_to_id[email]

            obj.pop('user', None)

    @retry_database_locked()
    def create(self, validated_data):
        """Create Tasks, Annotations, etc in bulk"""
        validated_tasks = validated_data
        logging.info(f'Try to serialize tasks with annotations, data len = {len(validated_data)}')
        user = self.context.get('user', None)
        default_user = user or self.project.created_by
        ff_user = self.project.organization.created_by

        # get members from project, we need them to restore annotation.completed_by etc
        organization = self.project.organization
        members_email_to_id = dict(organization.members.values_list('user__email', 'user__id'))
        members_ids = set(members_email_to_id.values())
        logger.debug(f'{len(members_email_to_id)} members found in organization {organization}')

        # to be sure we add tasks with annotations at the same time
        with transaction.atomic():
            # extract annotations, predictions, drafts, reviews, etc
            # all these lists will be grouped by tasks, e.g.:
            # task_annotations = [ [a1, a2], [a3, a4, a5], ... ]
            task_annotations, task_predictions = [], []
            task_drafts, task_reviews = [], []
            for task in validated_tasks:
                # extract annotations from snapshot
                annotations = task.pop('annotations', [])
                self._insert_valid_completed_by(
                    annotations, members_email_to_id, members_ids, default_user, ff_user=ff_user
                )
                task_annotations.append(annotations)

                # extract predictions from snapshot
                predictions = task.pop('predictions', [])
                task_predictions.append(predictions)

                if flag_set('fflag_feat_back_lsdv_5307_import_reviews_drafts_29062023_short', user=ff_user):
                    # extract drafts from snapshot
                    drafts = task.pop('drafts', [])
                    self._insert_valid_user_drafts(drafts, members_email_to_id, default_user)
                    task_drafts.append(drafts)

                    # extract reviews from snapshot annotations
                    for annotation in annotations:
                        reviews = annotation.get('reviews', [])
                        self._insert_valid_user_reviews(reviews, members_email_to_id, default_user)
                        task_reviews.append(reviews)

            db_tasks = self.add_tasks(task_annotations, task_predictions, validated_tasks)
            db_annotations = self.add_annotations(task_annotations, user)
            prediction_errors = self.add_predictions(task_predictions)

            raise_prediction_errors = True
            if not flag_set('fflag_feat_utc_210_prediction_validation_15082025', user=ff_user):
                raise_prediction_errors = False

            # If there are prediction validation errors, raise them
            if prediction_errors and raise_prediction_errors:
                raise ValidationError({'predictions': prediction_errors})

            if db_annotations:
                # Keep ProjectSummary counters in sync for imported annotations so
                # label-distribution statistics don't require a manual summary reset.
                self.project.summary.update_created_annotations_and_labels(db_annotations)

        self.post_process_annotations(user, db_annotations, 'imported')
        self.post_process_tasks(self.project.id, [t.id for t in self.db_tasks])
        if not self.context.get('defer_post_process_custom_callback'):
            self.post_process_custom_callback(self.project.id, user)

        if flag_set('fflag_feat_back_lsdv_5307_import_reviews_drafts_29062023_short', user=ff_user):
            with transaction.atomic():
                # build mapping between new and old ids in annotations,
                # we need it because annotation ids will be known only after saving to db
                annotation_mapping = {v.import_id: v.id for v in db_annotations}
                annotation_mapping[None] = None
                # the sequence of add_ functions is very important because of references to ids
                db_drafts = self.add_drafts(task_drafts, db_tasks, annotation_mapping, self.project)
                if db_drafts:
                    self.project.summary.update_created_labels_drafts(db_drafts)
                self.add_reviews(task_reviews, annotation_mapping, self.project)

        # Backfill FSM states for bulk-created tasks
        # bulk_create() bypasses save() so FSM transitions don't fire automatically
        # Do this after all child entities states(annotations, drafts, reviews) have been backfilled
        self._backfill_task_fsm_states_skipping_inference(self.db_tasks, task_annotations)

        return db_tasks

    def add_predictions(self, task_predictions):
        """Save predictions to DB and set the latest model version in the project"""
        db_predictions = []
        validation_errors = []

        should_validate = self.project.label_config_is_not_default and flag_set(
            'fflag_feat_utc_210_prediction_validation_15082025', user=self.project.organization.created_by
        )

        # add predictions
        last_model_version = None
        for i, predictions in enumerate(task_predictions):
            for j, prediction in enumerate(predictions):
                if not isinstance(prediction, dict):
                    validation_errors.append(f'Task {i}, prediction {j}: Prediction must be a dictionary')
                    continue

                # Strip FSM state field from predictions before validation
                # Exported data may include 'state' which is not a valid prediction field
                if fsm_state_fields_enabled(self.context):
                    prediction.pop('state', None)

                # Validate prediction only when project label config is not default
                if should_validate:
                    try:
                        prediction = sanitize_prediction_import_payload(prediction)
                        li = LabelInterface(self.project.label_config) if should_validate else None
                        validation_errors_list = li.validate_prediction(prediction, return_errors=True)

                        if validation_errors_list:
                            # Format errors for better readability
                            for error in validation_errors_list:
                                validation_errors.append(f'Task {i}, prediction {j}: {error}')
                            continue

                    except Exception as e:
                        validation_errors.append(
                            f'Task {i}, prediction {j}: Error validating prediction - {extract_message(e)}'
                        )
                        continue

                try:
                    # we need to call result normalizer here since "bulk_create" doesn't call save() method
                    result = Prediction.prepare_prediction_result(prediction['result'], self.project)
                    prediction_score = prediction.get('score')
                    if prediction_score is not None:
                        try:
                            prediction_score = float(prediction_score)
                        except ValueError:
                            logger.error(
                                "Can't upload prediction score: should be in float format.Fallback to score=None"
                            )
                            prediction_score = None

                    last_model_version = prediction.get('model_version', 'undefined')
                    db_predictions.append(
                        Prediction(
                            task=self.db_tasks[i],
                            project=self.db_tasks[i].project,
                            result=result,
                            score=prediction_score,
                            model_version=last_model_version,
                        )
                    )
                except Exception as e:
                    validation_errors.append(
                        f'Task {i}, prediction {j}: Failed to create prediction - {extract_message(e)}'
                    )
                    continue

        # Return validation errors if they exist. No prediction is saved then, and the callers still read
        # db_predictions to count the imported predictions.
        if validation_errors:
            self.db_predictions = []
            return validation_errors

        # predictions: DB bulk create
        self.db_predictions = Prediction.objects.bulk_create(db_predictions, batch_size=settings.BATCH_SIZE)
        logging.info(f'Predictions serialization success, len = {len(self.db_predictions)}')

        # renew project model version if it's empty
        if not self.project.model_version and last_model_version is not None:
            self.project.model_version = last_model_version
            self.project.save()

        return None  # No errors

    def add_reviews(self, task_reviews, annotation_mapping, project):
        """Save task reviews to DB"""
        return []

    def add_drafts(self, task_drafts, db_tasks, annotation_mapping, project):
        """Save task drafts to DB"""
        db_drafts = []

        # add drafts
        for i, drafts in enumerate(task_drafts):
            for draft in drafts:
                if not isinstance(draft, dict):
                    continue

                draft.update(
                    {
                        'task_id': db_tasks[i].id,
                        # Use .get() so a draft that references an annotation not present in this
                        # import batch (e.g. its parent annotation was dropped/never imported)
                        # degrades to an unlinked draft (annotation_id=None) instead of raising
                        # KeyError. See ENTERPRISE-V2-BACKEND-6G5.
                        'annotation_id': annotation_mapping.get(draft.get('annotation')),
                        'project': self.project,
                        'import_id': draft.get('id'),
                    }
                )
                # remove redundant/export-only fields
                [
                    draft.pop(field, None)
                    for field in [
                        'id',
                        'task',
                        'annotation',
                        'project',
                        'created_username',
                        'created_ago',
                        'state',
                        'created_by',
                    ]
                ]
                # bulk_create bypasses AnnotationDraft.save(), so strip NUL bytes here too
                # (Postgres JSONB rejects \u0000). See FIT-2353.
                if 'result' in draft:
                    draft['result'] = sanitize_null_bytes(draft['result'])
                db_drafts.append(AnnotationDraft(**draft))

        self.db_drafts = AnnotationDraft.objects.bulk_create(db_drafts, batch_size=settings.BATCH_SIZE)
        logging.info(f'drafts serialization success, len = {len(self.db_drafts)}')

        # Backfill FSM states for bulk-created drafts
        # bulk_create() bypasses save() so FSM transitions don't fire automatically
        if self._bulk_fsm_states_enabled():
            self._initialize_imported_states(self.db_drafts, lambda drafts: [get_or_infer_state(d) for d in drafts])
        else:
            self._backfill_fsm_states(self.db_drafts)

        return self.db_drafts

    def add_annotations(self, task_annotations, user):
        """Save task annotations to DB"""
        db_annotations = []

        # add annotations
        for i, annotations in enumerate(task_annotations):
            for annotation in annotations:
                if not isinstance(annotation, dict):
                    continue

                ground_truth = annotation.pop('ground_truth', True)
                was_cancelled = annotation.pop('was_cancelled', False)
                lead_time = annotation.pop('lead_time', None)

                body = {
                    'task': self.db_tasks[i],
                    'project': self.project,
                    'ground_truth': ground_truth,
                    'was_cancelled': was_cancelled,
                    'completed_by_id': annotation['completed_by_id'],
                    'result': annotation['result'],
                    'lead_time': lead_time,
                    'import_id': annotation.get('id'),
                }
                db_annotations.append(Annotation(**body))

        # annotations: DB bulk create
        if settings.DJANGO_DB == settings.DJANGO_DB_SQLITE:
            self.db_annotations = []
            try:
                last_annotation = Annotation.objects.latest('id')
                current_id = last_annotation.id + 1
            except Annotation.DoesNotExist:
                current_id = 1

            for annotation in db_annotations:
                annotation.id = current_id
                current_id += 1
            self.db_annotations = Annotation.objects.bulk_create(db_annotations, batch_size=settings.BATCH_SIZE)
        else:
            self.db_annotations = Annotation.objects.bulk_create(db_annotations, batch_size=settings.BATCH_SIZE)
        logging.info(f'Annotations serialization success, len = {len(self.db_annotations)}')

        # Backfill FSM states for bulk-created annotations
        # bulk_create() bypasses save() so FSM transitions don't fire automatically
        if self._bulk_fsm_states_enabled():
            self._initialize_imported_states(
                self.db_annotations, lambda annotations: [self._imported_annotation_state(a) for a in annotations]
            )
        else:
            self._backfill_fsm_states(self.db_annotations)

        return self.db_annotations

    def add_tasks(self, task_annotations, task_predictions, validated_tasks):
        """Extract tasks from validated_tasks and store them in DB"""
        db_tasks = []
        max_overlap = self.project.maximum_annotations

        # Acquire a lock on the project to ensure atomicity when calculating inner_id
        project = Project.objects.select_for_update().get(id=self.project.id)

        last_task = fast_first(Task.objects.filter(project=project).order_by('-inner_id'))
        prev_inner_id = last_task.inner_id if last_task else 0
        max_inner_id = (prev_inner_id + 1) if prev_inner_id else 1

        for i, task in enumerate(validated_tasks):
            cancelled_annotations = len([ann for ann in task_annotations[i] if ann.get('was_cancelled', False)])
            total_annotations = len(task_annotations[i]) - cancelled_annotations
            current_overlap = len(set([ann.get('completed_by_id') for ann in task_annotations[i]]))
            t = Task(
                project=self.project,
                data=task['data'],
                meta=task.get('meta', {}),
                overlap=max_overlap,
                is_labeled=current_overlap >= max_overlap,
                file_upload_id=task.get('file_upload_id'),
                inner_id=None if prev_inner_id is None else max_inner_id + i,
                total_predictions=len(task_predictions[i]),
                total_annotations=total_annotations,
                cancelled_annotations=cancelled_annotations,
                allow_skip=task.get('allow_skip', True),
                import_id=get_task_import_id(task),
            )
            db_tasks.append(t)

        # get task ids
        if settings.DJANGO_DB == settings.DJANGO_DB_SQLITE:
            self.db_tasks = []
            try:
                last_task = Task.objects.latest('id')
                current_id = last_task.id + 1
            except Task.DoesNotExist:
                current_id = 1

            for task in db_tasks:
                task.id = current_id
                current_id += 1
            self.db_tasks = Task.objects.bulk_create(db_tasks, batch_size=settings.BATCH_SIZE)
        else:
            self.db_tasks = Task.objects.bulk_create(db_tasks, batch_size=settings.BATCH_SIZE)

        logging.info(f'Tasks serialization success, len = {len(self.db_tasks)}')

        return db_tasks

    def _backfill_task_fsm_states_skipping_inference(self, db_tasks: list, task_annotations: list):
        """
        Backfill FSM states for bulk-created tasks.

        A just-created task without imported annotations is always CREATED, so its state is
        inserted in bulk instead of being inferred and initialized one task at a time. States of
        annotated tasks are inferred for the whole batch at once and inserted in bulk as well.
        """
        if not self._bulk_fsm_states_enabled():
            self._backfill_fsm_states(db_tasks)
            return

        unannotated, annotated = [], []
        for task, annotations in zip(db_tasks, task_annotations):
            (annotated if annotations else unannotated).append(task)

        bulk_initialize_created_task_states(unannotated, user=CurrentContext.get_user())
        self._initialize_imported_states(annotated, self._infer_imported_task_states)

    def _bulk_fsm_states_enabled(self, project=None) -> bool:
        return flag_set(FF_IMPORT_BULK_TASK_STATES, organization=(project or self.project).organization)

    def _initialize_imported_states(self, entities: list, infer_states: Callable[[list], list]):
        """Bulk-insert initial FSM states for entities created by this import, which have none yet."""
        user = CurrentContext.get_user()
        if not entities or not is_fsm_enabled(user):
            return
        bulk_initialize_inferred_states(
            entities,
            infer_states(entities),
            user=user,
            reason='State initialized on import',
            context_data_fn=lambda entity: {'imported': True, 'bulk_operation': True},
        )

    def _imported_annotation_state(self, annotation) -> str:
        return get_or_infer_state(annotation)

    def _infer_imported_task_states(self, tasks: list) -> list:
        """States for tasks created by this import, after all their annotations, drafts and reviews are saved."""
        return [get_or_infer_state(task) for task in tasks]

    def _backfill_fsm_states(self, entities: list, overwrite_state=False):
        """
        Backfill FSM states for entities created via bulk_create().

        bulk_create() bypasses the model's save() method, so FSM transitions
        don't fire automatically. This sets initial state for newly imported entities.
        """
        user = CurrentContext.get_user()
        if not entities or not is_fsm_enabled(user):
            return

        for entity in entities:
            inferred_state = get_or_infer_state(entity)
            get_or_initialize_state(entity, user=user, inferred_state=inferred_state, overwrite_state=overwrite_state)

    @staticmethod
    def post_process_annotations(user, db_annotations, action):
        pass

    @staticmethod
    def on_bulk_annotations_created(db_annotations, user=None):
        pass

    @staticmethod
    def post_process_tasks(user, db_tasks):
        pass

    @staticmethod
    def add_annotation_fields(body, user, action):
        return body

    @staticmethod
    def post_process_custom_callback(project_id, user):
        pass

    @staticmethod
    def post_process_storage_sync(project_id):
        """Runs once after a storage sync created tasks (not per batch); a hook for subclasses."""
        pass

    class Meta:
        model = Task
        fields = '__all__'


TaskSerializer = load_func(settings.TASK_SERIALIZER)


class TaskWithAnnotationsSerializer(TaskSerializer):
    """ """

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields['annotations'] = AnnotationSerializer(many=True, default=[], context=self.context)

    class Meta:
        model = Task
        list_serializer_class = load_func(settings.TASK_SERIALIZER_BULK)

        exclude = ()


class AnnotationDraftSerializer(ImmutableOnUpdateMixin, ModelSerializer):
    """
    AnnotationDraft Serializer with FSM state support.

    Note: The 'state' field will be populated from the queryset annotation
    if present, preventing N+1 queries. Use .with_state() on your queryset.
    """

    immutable_on_update = ('task', 'annotation')

    state = FSMStateField(read_only=True)  # FSM state - automatically uses annotation if present
    user = serializers.CharField(default=serializers.CurrentUserDefault())
    created_by = CompletedByDMSerializer(source='user', read_only=True, allow_null=True)
    created_username = serializers.SerializerMethodField(default='', read_only=True, help_text='User name string')
    created_ago = serializers.CharField(default='', read_only=True, help_text='Delta time from creation time')

    def get_created_username(self, draft):
        user = draft.user
        if not user:
            return ''

        request = self.context.get('request')
        requester = getattr(request, 'user', None) if request is not None else None
        if AnnotatorReviewerFirewall.should_anonymize(user=user, requester=requester):
            return AnnotatorReviewerFirewall.role_label(user=user, requester=requester)

        project = self.context.get('project')
        if not project and getattr(draft, 'task', None):
            project = getattr(draft.task, 'project', None)
        if is_user_deleted(user, context=self.context, project=project):
            return f'Deleted User {user.id} deleted-{user.id}-user@example.com, {user.id}'

        name = user.first_name
        last_name = user.last_name
        if len(last_name):
            name = name + ' ' + last_name
        name += (' ' if name else '') + f'{user.email}, {user.id}'
        return name

    def to_representation(self, obj):
        """Remove state field if feature flags are disabled"""
        ret = super().to_representation(obj)
        if not fsm_state_fields_enabled(self.context):
            ret.pop('state', None)
        # Firewall: the `user` field serializes to str(user) (username/email); hide it for others.
        draft_user = getattr(obj, 'user', None)
        if draft_user is not None and 'user' in ret:
            request = self.context.get('request')
            requester = getattr(request, 'user', None) if request is not None else None
            if AnnotatorReviewerFirewall.should_anonymize(user=draft_user, requester=requester):
                ret['user'] = AnnotatorReviewerFirewall.role_label(user=draft_user, requester=requester)
        return ret

    class Meta:
        model = AnnotationDraft
        fields = '__all__'


class TaskWithAnnotationsAndPredictionsAndDraftsSerializer(TaskSerializer):
    predictions = serializers.SerializerMethodField(default=[], read_only=True)
    annotations = serializers.SerializerMethodField(default=[], read_only=True)
    drafts = serializers.SerializerMethodField(default=[], read_only=True)
    updated_by = serializers.SerializerMethodField(default=[], read_only=True)

    def get_updated_by(self, task):
        return [{'user_id': task.updated_by_id}] if task.updated_by_id else []

    def _get_user(self):
        if 'request' in self.context and hasattr(self.context['request'], 'user'):
            return self.context['request'].user

    def get_predictions(self, task):
        predictions = task.predictions
        if task.project.model_version:
            predictions = predictions.filter(model_version=task.project.model_version)
        predictions = apply_prediction_ordering(predictions, self.context.get('annotations_ordering'))
        return PredictionSerializer(predictions, many=True, read_only=True, default=[], context=self.context).data

    def get_annotations(self, task):
        """Return annotations only for the current user"""
        annotations = task.annotations

        user = self._get_user()
        if user and user.is_annotator:
            annotations = annotations.filter(completed_by=user)

        annotations = apply_annotation_ordering(annotations, self.context.get('annotations_ordering'))
        return AnnotationSerializer(annotations, many=True, read_only=True, default=[], context=self.context).data

    def get_drafts(self, task):
        """Return drafts only for the current user"""
        # it's for swagger documentation
        if not isinstance(task, Task):
            return AnnotationDraftSerializer(many=True)

        drafts = task.drafts
        if 'request' in self.context and hasattr(self.context['request'], 'user'):
            user = self.context['request'].user
            drafts = drafts.filter(user=user)

        return AnnotationDraftSerializer(drafts, many=True, read_only=True, default=[], context=self.context).data


class NextTaskSerializer(TaskWithAnnotationsAndPredictionsAndDraftsSerializer):
    unique_lock_id = serializers.SerializerMethodField()

    def get_unique_lock_id(self, task):
        user = self.context['request'].user
        lock = task.locks.filter(user=user).first()
        if lock:
            return lock.unique_id

    def get_predictions(self, task):
        predictions = task.get_predictions_for_prelabeling()
        predictions = apply_prediction_ordering(predictions, self.context.get('annotations_ordering'))
        return PredictionSerializer(predictions, many=True, read_only=True, default=[], context=self.context).data

    def get_annotations(self, task):
        result = []
        if self.context.get('annotations', False):
            # Support lazy loading of annotations (FIT-720)
            # When annotations_stub is True, return lightweight stubs without result field
            use_stub = self.context.get('annotations_stub', False)
            user = self.context['request'].user

            if use_stub:
                # Get annotations queryset and filter by user
                annotations = task.annotations
                if user.is_annotator:
                    annotations = annotations.filter(completed_by=user)
                else:
                    annotations = annotations.filter(completed_by=user)
                annotations = apply_annotation_ordering(annotations, self.context.get('annotations_ordering'))
                return AnnotationStubSerializer(annotations, many=True, read_only=True, context=self.context).data
            else:
                annotations = super().get_annotations(task)
                for annotation in annotations:
                    if annotation.get('completed_by') == user.id:
                        result.append(annotation)
        return result


class TaskIDWithAnnotationsAndPredictionsSerializer(ModelSerializer):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields['annotations'] = AnnotationSerializer(many=True, default=[], context=self.context)
        self.fields['predictions'] = PredictionSerializer(many=True, default=[], context=self.context)

    class Meta:
        model = Task
        fields = ['id', 'annotations', 'predictions']


class TaskIDOnlySerializer(ModelSerializer):
    class Meta:
        model = Task
        fields = ['id']


class PredictionMetaSerializer(ModelSerializer):
    """Serializer for PredictionMeta model"""

    class Meta:
        model = PredictionMeta
        fields = '__all__'
        read_only_fields = ['prediction', 'failed_prediction']


# LSE inherits this serializer
TaskSerializerBulk = load_func(settings.TASK_SERIALIZER_BULK)
