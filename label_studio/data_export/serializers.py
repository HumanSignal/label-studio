"""This file and its contents are licensed under the Apache License 2.0. Please see the included NOTICE for copyright information and LICENSE for a copy of the license."""

from datetime import timedelta

from core.label_config import replace_task_data_undefined_with_config_field
from core.utils.common import load_func
from data_export.models import DataExport
from django.conf import settings
from django.utils import timezone
from fsm.serializer_fields import FSMStateField, fsm_state_fields_enabled
from label_studio_sdk._extensions.label_studio_tools.core.label_config import is_video_object_tracking
from label_studio_sdk._extensions.label_studio_tools.postprocessing.video import extract_key_frames
from ml.mixins import InteractiveMixin
from rest_flex_fields import FlexFieldsModelSerializer
from rest_framework import serializers
from tasks.models import Annotation, Task
from tasks.serializers import AnnotationDraftSerializer, PredictionSerializer
from users.models import User
from users.serializers import BaseUserSerializer, UserSimpleSerializer

from .models import ConvertedFormat, Export


class CompletedBySerializer(BaseUserSerializer):
    class Meta:
        model = User
        fields = ['id', 'email', 'first_name', 'last_name']


class AnnotationSerializer(FlexFieldsModelSerializer):
    completed_by = serializers.PrimaryKeyRelatedField(read_only=True)
    result = serializers.SerializerMethodField()
    state = FSMStateField(read_only=True)  # FSM state for annotations

    class Meta:
        model = Annotation
        fields = '__all__'
        expandable_fields = {'completed_by': (CompletedBySerializer,)}

    def to_representation(self, instance):
        """Override to conditionally exclude FSM state field when feature flags are disabled."""
        ret = super().to_representation(instance)

        # Remove state field from output if either feature flag is disabled
        if not fsm_state_fields_enabled(self.context):
            ret.pop('state', None)

        return ret

    def get_result(self, obj):
        # run frames extraction on param, result and result type
        if (
            obj.result
            and self.context.get('interpolate_key_frames', False)
            and is_video_object_tracking(
                parsed_config=(self.context.get('project') or obj.project).get_parsed_config()
            )
        ):
            return extract_key_frames(obj.result)
        return obj.result


class BaseExportDataSerializer(FlexFieldsModelSerializer):
    annotations = AnnotationSerializer(many=True, read_only=True)
    file_upload = serializers.ReadOnlyField(source='file_upload_name')
    drafts = serializers.PrimaryKeyRelatedField(many=True, read_only=True)
    predictions = serializers.PrimaryKeyRelatedField(many=True, read_only=True)
    state = FSMStateField(read_only=True)  # FSM state for tasks

    # resolve $undefined$ key in task data, if any
    def to_representation(self, task):
        # avoid long project initializations
        project = getattr(self, '_project', None)
        if project is None:
            project = task.project
            setattr(self, '_project', project)

        data = task.data
        # add interpolate_key_frames param to annotations serializer
        if 'annotations' in self.fields:
            self.fields['annotations'].context['interpolate_key_frames'] = self.context.get(
                'interpolate_key_frames', False
            )
        replace_task_data_undefined_with_config_field(data, project)

        ret = super().to_representation(task)

        # Remove state field from output if either feature flag is disabled
        if not fsm_state_fields_enabled(self.context):
            ret.pop('state', None)

        return ret

    class Meta:
        model = Task
        exclude = ('overlap', 'is_labeled', 'precomputed_agreement')
        expandable_fields = {
            'drafts': (AnnotationDraftSerializer, {'many': True}),
            'predictions': (PredictionSerializer, {'many': True}),
            'annotations': (AnnotationSerializer, {'many': True}),
        }


class ConvertedFormatSerializer(serializers.ModelSerializer):
    class Meta:
        model = ConvertedFormat
        fields = ['id', 'status', 'export_type', 'traceback']

    def to_representation(self, instance):
        from django.conf import settings

        data = super().to_representation(instance)

        if not getattr(settings, 'SHOW_TRACEBACK_FOR_EXPORT_CONVERTER', True):
            # Remove traceback field from output if setting is disabled
            data.pop('traceback', None)

        return data


class ExportSerializer(serializers.ModelSerializer):
    class Meta:
        model = Export
        read_only = [
            'id',
            'created_by',
            'created_at',
            'finished_at',
            'status',
            'md5',
            'counters',
            'converted_formats',
        ]
        fields = ['title', 'since', 'until', 'ephemeral'] + read_only

    created_by = UserSimpleSerializer(required=False)
    converted_formats = ConvertedFormatSerializer(many=True, required=False)
    since = serializers.DateTimeField(
        required=False,
        allow_null=True,
        default=None,
        help_text='Inclusive lower bound on Task.updated_at for an incremental snapshot. '
        'Omit for a full export. Pair with until for a half-open window [since, until).',
    )
    until = serializers.DateTimeField(
        required=False,
        allow_null=True,
        default=None,
        help_text='Exclusive upper bound on Task.updated_at. If omitted, or later than create/request time minus '
        'INCREMENTAL_EXPORT_UNTIL_LAG_SECONDS, the server uses that time instead. '
        'Use the returned value as since on the next incremental create.',
    )
    ephemeral = serializers.BooleanField(
        required=False,
        default=False,
        help_text='When true, the export is omitted from list endpoints. Detail and download by id '
        'still work. TTL deletion (EPHEMERAL_EXPORT_TTL_HOURS, default 24) runs via the RQ cron '
        'scheduler when enabled (SaaS; on-prem `rqcron.enabled`); otherwise delete explicitly.',
    )


ONLY_OR_EXCLUDE_CHOICE = [
    2 * ['only'],
    2 * ['exclude'],
    2 * [None],
]


class TaskFilterOptionsSerializer(serializers.Serializer):
    view = serializers.IntegerField(
        required=False, help_text='Apply filters from the view ID (a tab from the Data Manager)'
    )
    skipped = serializers.ChoiceField(
        choices=ONLY_OR_EXCLUDE_CHOICE,
        allow_null=True,
        required=False,
        help_text='`only` - include all tasks with skipped annotations<br>'
        '`exclude` - exclude all tasks with skipped annotations',
    )
    finished = serializers.ChoiceField(
        choices=ONLY_OR_EXCLUDE_CHOICE,
        allow_null=True,
        required=False,
        help_text='`only` - include all finished tasks (is_labeled = true)<br>`exclude` - exclude all finished tasks',
    )
    annotated = serializers.ChoiceField(
        choices=ONLY_OR_EXCLUDE_CHOICE,
        allow_null=True,
        required=False,
        help_text='`only` - include all tasks with at least one not skipped annotation<br>'
        '`exclude` - exclude all tasks with at least one not skipped annotation',
    )
    only_with_annotations = serializers.BooleanField(default=False, required=False, help_text='')


class AnnotationFilterOptionsSerializer(serializers.Serializer):
    usual = serializers.BooleanField(
        allow_null=True, required=False, default=True, help_text='Include not skipped and not ground truth annotations'
    )
    ground_truth = serializers.BooleanField(
        allow_null=True, required=False, help_text='Include ground truth annotations'
    )
    skipped = serializers.BooleanField(allow_null=True, required=False, help_text='Include skipped annotations')


class SerializationOptionsSerializer(serializers.Serializer):
    class SerializationOption(serializers.Serializer):
        only_id = serializers.BooleanField(
            default=False, required=False, help_text='Include a full json body or IDs only'
        )

    drafts = SerializationOption(required=False, help_text='JSON dict with parameters')
    predictions = SerializationOption(required=False, help_text='JSON dict with parameters')
    include_annotation_history = serializers.BooleanField(
        default=False, help_text='Include annotation history', required=False
    )
    annotations__completed_by = SerializationOption(required=False, help_text='JSON dict with parameters')
    interpolate_key_frames = serializers.BooleanField(
        default=settings.INTERPOLATE_KEY_FRAMES, help_text='Interpolate video key frames', required=False
    )


class ExportConvertSerializer(serializers.Serializer):
    export_type = serializers.CharField(help_text='Export file format.')
    download_resources = serializers.BooleanField(help_text='Download resources in converter.', required=False)

    def validate_export_type(self, value):
        project = self.context.get('project')
        # Formats marked disabled don't apply to this project's config: the UI greys them out, and converting
        # anyway fails in the worker or writes an empty file.
        enabled_formats = [f['name'] for f in DataExport.get_export_formats(project) if not f.get('disabled')]
        if value not in enabled_formats:
            raise serializers.ValidationError(f'{value} is not supported export format for this project')
        return value


class ExportCreateSerializer(ExportSerializer):
    class Meta(ExportSerializer.Meta):
        fields = ExportSerializer.Meta.fields + [
            'task_filter_options',
            'annotation_filter_options',
            'serialization_options',
        ]

    task_filter_options = TaskFilterOptionsSerializer(required=False, default=None)
    annotation_filter_options = AnnotationFilterOptionsSerializer(required=False, default=None)
    serialization_options = SerializationOptionsSerializer(required=False, default=None)

    def validate(self, attrs):
        attrs = super().validate(attrs)
        since = attrs.get('since')
        until = attrs.get('until')
        if until is not None and since is None:
            raise serializers.ValidationError({'until': 'until requires since'})
        if since is not None:
            # The exclusive upper bound may not pass create time (minus a small lag, so writes that commit after
            # the export query but stamp updated_at before now() are less likely to fall between consecutive
            # windows; the lag is dropped when it would invert a very recent since). A later until (omitted, or
            # a client clock running ahead) is capped there: the export runs now, so anything changed after it
            # but before a future until would otherwise fall into neither this snapshot nor the next one.
            now = timezone.now()
            if since >= now:
                raise serializers.ValidationError({'since': 'since must be in the past'})
            lagged = now - timedelta(seconds=settings.INCREMENTAL_EXPORT_UNTIL_LAG_SECONDS)
            latest_until = lagged if lagged > since else now
            if until is None or until > latest_until:
                attrs['until'] = until = latest_until
        if since is not None and since >= until:
            raise serializers.ValidationError({'until': 'until must be after since ([since, until) window)'})
        return attrs


class ExportParamSerializer(serializers.Serializer):
    interpolate_key_frames = serializers.BooleanField(
        default=settings.INTERPOLATE_KEY_FRAMES, help_text='Interpolate video key frames.', required=False
    )
    download_resources = serializers.BooleanField(
        default=settings.CONVERTER_DOWNLOAD_RESOURCES, help_text='Download resources in converter.', required=False
    )
    # deprecated param to delete
    export_type = serializers.CharField(default='JSON', help_text='Export file format.', required=False)
    exportType = serializers.CharField(help_text='Export file format.', required=False)
    download_all_tasks = serializers.BooleanField(
        default=False, help_text='Download all tasks or only finished.', required=False
    )


class BaseExportDataSerializerForInteractive(InteractiveMixin, BaseExportDataSerializer):
    pass


ExportDataSerializer = load_func(settings.EXPORT_DATA_SERIALIZER)
