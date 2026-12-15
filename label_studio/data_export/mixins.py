import hashlib
import json
import logging
import pathlib
import shutil
from datetime import datetime
from functools import reduce

from core.redis import redis_connected, start_job_async_or_sync
from core.utils.common import batch
from core.utils.io import (
    get_all_dirs_from_dir,
    get_all_files_from_dir,
    get_temp_dir,
)
from data_export.functions import CONVERTER_ACCESS_TOKEN, converter_http_session
from data_manager.models import View
from django.conf import settings
from django.core.files import File
from django.core.files import temp as tempfile
from django.db.models import Prefetch
from django.db.models.query_utils import Q
from django.utils import dateformat, timezone
from fsm.serializer_fields import FSM_STATE_FIELDS_CONTEXT_KEY, fsm_state_fields_enabled
from io_storages.localfiles.functions import project_local_files_resolver
from label_studio_sdk.converter import Converter
from tasks.models import Annotation, AnnotationDraft, Prediction, Task
from users.models import User

ONLY = 'only'
EXCLUDE = 'exclude'


logger = logging.getLogger(__name__)


def _with_state(queryset):
    return queryset.with_state() if hasattr(queryset, 'with_state') else queryset


def _is_expanded(field, expand):
    return expand is None or field in expand


def write_json_array(items, file):
    """Stream items to a binary file as a JSON array.

    Output must stay byte-identical to json.JSONEncoder(ensure_ascii=False).iterencode(list(items)); dumping item by
    item uses the C encoder, which iterencode does not.
    """
    file.write(b'[')
    for i, item in enumerate(items):
        if i:
            file.write(b', ')
        file.write(json.dumps(item, ensure_ascii=False).encode('utf-8'))
    file.write(b']')


class ExportMixin:
    def has_permission(self, user):
        user.project = self.project  # link for activity log
        return self.project.has_permission(user)

    def get_default_title(self):
        return f'{self.project.title.replace(" ", "-")}-at-{dateformat.format(timezone.now(), "Y-m-d-H-i")}'

    def get_download_filename(self, file_name: str) -> str:
        """Build a user-facing download filename from ``Export.title``.

        Uses the slugified title combined with the 8-char md5 suffix already
        present in the stored basename for uniqueness/cache-busting. Falls
        back to the storage basename when the title is empty or slugifies
        away (e.g. all special characters), preserving the legacy
        ``project-{id}-at-{timestamp}-{md5}.{ext}`` pattern.
        """
        from django.utils.text import slugify

        stored_basename = pathlib.PurePosixPath(file_name).name
        stem, dot, ext = stored_basename.rpartition('.')
        if not dot:
            stem, ext = stored_basename, ''

        slug = slugify(self.title or '')[:120].strip('-')
        if not slug:
            return stored_basename

        md5_suffix = stem.rsplit('-', 1)[-1] if '-' in stem else ''
        base = f'{slug}-{md5_suffix}' if md5_suffix else slug
        return f'{base}.{ext}' if ext else base

    def _get_filtered_tasks(self, tasks, task_filter_options=None):
        """
        task_filter_options: None or Dict({
            view: optional int id or View
            skipped: optional None or str:("include|exclude")
            finished: optional None or str:("include|exclude")
            annotated: optional None or str:("include|exclude")
            task_ids: optional list of task ids, internal use only (not exposed by the export API)
        })
        Incremental window uses Export.since / Export.until (half-open [since, until)) even when
        task_filter_options is omitted.
        """
        if isinstance(task_filter_options, dict):
            if 'task_ids' in task_filter_options:
                tasks = tasks.filter(id__in=task_filter_options['task_ids'])
            if 'view' in task_filter_options:
                try:
                    value = int(task_filter_options['view'])
                    prepare_params = View.objects.get(project=self.project, id=value).get_prepare_tasks_params(
                        add_selected_items=True
                    )
                    tab_tasks = Task.prepared.only_filtered(prepare_params=prepare_params).values_list('id', flat=True)
                    tasks = tasks.filter(id__in=tab_tasks)
                except (ValueError, View.DoesNotExist) as exc:
                    logger.warning(f'Incorrect view params {exc}')
            if 'skipped' in task_filter_options:
                value = task_filter_options['skipped']
                if value == ONLY:
                    tasks = tasks.filter(annotations__was_cancelled=True)
                elif value == EXCLUDE:
                    tasks = tasks.exclude(annotations__was_cancelled=True)
            if 'finished' in task_filter_options:
                value = task_filter_options['finished']
                if value == ONLY:
                    tasks = tasks.filter(is_labeled=True)
                elif value == EXCLUDE:
                    tasks = tasks.exclude(is_labeled=True)
            if 'annotated' in task_filter_options:
                value = task_filter_options['annotated']
                # if any annotation exists and is not cancelled
                if value == ONLY:
                    tasks = tasks.filter(annotations__was_cancelled=False)
                elif value == EXCLUDE:
                    tasks = tasks.exclude(annotations__was_cancelled=False)

        since = getattr(self, 'since', None)
        until = getattr(self, 'until', None)
        if since is not None:
            tasks = tasks.filter(updated_at__gte=since)
        if until is not None:
            tasks = tasks.filter(updated_at__lt=until)

        return tasks

    def _get_filtered_annotations_queryset(self, annotation_filter_options=None, with_state=False, expand=None):
        """
        Filtering using disjunction of conditions

        annotation_filter_options: None or Dict({
            usual: optional None or bool:("true|false")
            ground_truth: optional None or bool:("true|false")
            skipped: optional None or bool:("true|false")
        })
        with_state: annotate prefetched reviews with their FSM state
        expand: see get_task_queryset
        """
        queryset = Annotation.objects.all()
        if isinstance(annotation_filter_options, dict):
            q_list = []
            if annotation_filter_options.get('usual'):
                q_list.append(Q(was_cancelled=False, ground_truth=False))
            if annotation_filter_options.get('ground_truth'):
                q_list.append(Q(ground_truth=True))
            if annotation_filter_options.get('skipped'):
                q_list.append(Q(was_cancelled=True))
            if q_list:
                q = reduce(lambda x, y: x | y, q_list)
                queryset = queryset.filter(q)

        if _is_expanded('annotations.completed_by', expand):
            queryset = queryset.select_related('completed_by')
        # prefetch reviews in LSE
        if hasattr(queryset.model, 'reviews'):
            from reviews.models import AnnotationReview

            if _is_expanded('annotations.reviews', expand):
                # the review serializer reads both history results
                reviews_qs = AnnotationReview.objects.select_related(
                    'previous_annotation_history', 'fixed_annotation_history'
                )
                if _is_expanded('annotations.reviews.created_by', expand):
                    reviews_qs = reviews_qs.select_related('created_by')
                if with_state:
                    reviews_qs = _with_state(reviews_qs)
            else:
                reviews_qs = AnnotationReview.objects.only('id', 'annotation_id')
            queryset = queryset.prefetch_related(Prefetch('reviews', queryset=reviews_qs.order_by('id')))

        return queryset

    @staticmethod
    def _get_export_serializer_option(serialization_options, project=None):
        options = {'expand': []}
        if isinstance(serialization_options, dict):
            if (
                'drafts' in serialization_options
                and isinstance(serialization_options['drafts'], dict)
                and not serialization_options['drafts'].get('only_id')
            ):
                options['expand'].append('drafts')
            if (
                'predictions' in serialization_options
                and isinstance(serialization_options['predictions'], dict)
                and not serialization_options['predictions'].get('only_id')
            ):
                options['expand'].append('predictions')
            if 'annotations__completed_by' in serialization_options and not serialization_options[
                'annotations__completed_by'
            ].get('only_id'):
                options['expand'].append('annotations.completed_by')
            options['context'] = {'interpolate_key_frames': settings.INTERPOLATE_KEY_FRAMES}
            if project is not None:
                options['context']['project'] = project
            if 'interpolate_key_frames' in serialization_options:
                options['context']['interpolate_key_frames'] = serialization_options['interpolate_key_frames']
            if serialization_options.get('include_annotation_history') is False:
                options['omit'] = ['annotations.history']
            # download resources
            if serialization_options.get('download_resources') is True:
                options['download_resources'] = True
        return options

    def get_task_queryset(self, ids, annotation_filter_options, expand=None):
        """expand: the export serializer's expand list. Relations it doesn't expand are serialized as IDs only, so
        their payload isn't loaded. None loads everything."""

        # Only annotate FSM state if FSM state fields are enabled
        # This prevents unnecessary query annotations when state won't be serialized
        with_state = fsm_state_fields_enabled()

        annotations_qs = self._get_filtered_annotations_queryset(
            annotation_filter_options=annotation_filter_options, with_state=with_state, expand=expand
        )
        if _is_expanded('drafts', expand):
            drafts_qs = AnnotationDraft.objects.select_related('user')
            if with_state:
                drafts_qs = _with_state(drafts_qs)
        else:
            drafts_qs = AnnotationDraft.objects.only('id', 'task_id')
        if _is_expanded('predictions', expand):
            predictions_qs = Prediction.objects.all()
        else:
            predictions_qs = Prediction.objects.only('id', 'task_id')
        if with_state:
            annotations_qs = _with_state(annotations_qs)

        qs = (
            # everything is ordered by id: without it the output order depends on the query plan
            Task.objects.filter(id__in=ids)
            .order_by('id')
            .select_related('file_upload')  # select_related more efficient for regular foreign-key relationship
            .prefetch_related(
                Prefetch('annotations', queryset=annotations_qs.order_by('id')),
                Prefetch('drafts', queryset=drafts_qs.order_by('id')),
                Prefetch('predictions', queryset=predictions_qs.order_by('id')),
                # only serialized as a list of IDs
                Prefetch('comment_authors', queryset=User.objects.only('id').order_by('id')),
            )
        )

        # Add FSM state annotation to tasks as well to avoid N+1 queries during export
        if with_state:
            qs = _with_state(qs)

        return qs

    def prepare_export_tasks(self, tasks, task_filter_options=None):
        """Hook for subclasses to enrich task instances before serialization (e.g. agreement)."""
        return tasks

    def get_export_data(self, task_filter_options=None, annotation_filter_options=None, serialization_options=None):
        """
        serialization_options: None or Dict({
            drafts: optional
                None
                    or
                Dict({
                    only_id: true/false
                })
            predictions: optional
                None
                    or
                Dict({
                    only_id: true/false
                })
            annotations__completed_by: optional
                None
                    or
                Dict({
                    only_id: true/false
                })
        })
        """
        from .serializers import ExportDataSerializer

        logger.debug('Run get_task_queryset')

        start = datetime.now()
        # TODO: make counters from queryset
        # counters = Project.objects.with_counts().filter(id=self.project.id)[0].get_counters()
        self.counters = {'task_number': 0}
        all_tasks = self.project.tasks
        logger.debug('Tasks filtration')
        task_ids = list(
            self._get_filtered_tasks(all_tasks, task_filter_options=task_filter_options)
            .distinct()
            .order_by('id')
            .values_list('id', flat=True)
        )
        base_export_serializer_option = self._get_export_serializer_option(serialization_options, project=self.project)
        # evaluated once instead of several times per task, annotation, review and draft
        base_export_serializer_option.setdefault('context', {})[FSM_STATE_FIELDS_CONTEXT_KEY] = (
            fsm_state_fields_enabled()
        )
        expand = base_export_serializer_option['expand']
        i = 0

        BATCH_SIZE = self.project.get_task_batch_size()

        for ids in batch(task_ids, BATCH_SIZE):
            i += 1
            tasks = list(self.get_task_queryset(ids, annotation_filter_options, expand=expand))
            logger.debug(f'Batch: {i * BATCH_SIZE}')
            if isinstance(task_filter_options, dict) and task_filter_options.get('only_with_annotations'):
                tasks = [task for task in tasks if task.annotations.exists()]

            tasks = self.prepare_export_tasks(tasks, task_filter_options=task_filter_options)

            if serialization_options and serialization_options.get('include_annotation_history') is True:
                task_ids = [task.id for task in tasks]
                annotation_ids = Annotation.objects.filter(task_id__in=task_ids).values_list('id', flat=True)
                base_export_serializer_option = self.update_export_serializer_option(
                    base_export_serializer_option, annotation_ids
                )

            serializer = ExportDataSerializer(tasks, many=True, **base_export_serializer_option)
            self.counters['task_number'] += len(tasks)
            for task in serializer.data:
                yield task
        duration = datetime.now() - start
        logger.info(
            f'{self.counters["task_number"]} tasks from project {self.project_id} exported in {duration.total_seconds():.2f} seconds'
        )

    def update_export_serializer_option(self, base_export_serializer_option, annotation_ids):
        return base_export_serializer_option

    @staticmethod
    def eval_md5(file):
        md5_object = hashlib.md5()  # nosec
        block_size = 128 * md5_object.block_size
        chunk = file.read(block_size)
        while chunk:
            md5_object.update(chunk)
            chunk = file.read(block_size)
        md5 = md5_object.hexdigest()
        return md5

    def save_file(self, file, md5):
        now = datetime.now()
        file_name = f'project-{self.project.id}-at-{now.strftime("%Y-%m-%d-%H-%M")}-{md5[0:8]}.json'
        file_path = f'{self.project.id}/{file_name}'  # finally file will be in settings.DELAYED_EXPORT_DIR/self.project.id/file_name
        file_ = File(file, name=file_path)
        self.file.save(file_path, file_)
        self.md5 = md5
        self.save(update_fields=['file', 'md5', 'counters'])

    def export_to_file(self, task_filter_options=None, annotation_filter_options=None, serialization_options=None):
        logger.debug(
            f'Run export for {self.id} with params:\n'
            f'task_filter_options: {task_filter_options}\n'
            f'annotation_filter_options: {annotation_filter_options}\n'
            f'serialization_options: {serialization_options}\n'
        )
        try:
            export_data = self.get_export_data(
                task_filter_options=task_filter_options,
                annotation_filter_options=annotation_filter_options,
                serialization_options=serialization_options,
            )
            with tempfile.NamedTemporaryFile(suffix='.export.json', dir=settings.FILE_UPLOAD_TEMP_DIR) as file:
                write_json_array(export_data, file)
                file.seek(0)

                md5 = self.eval_md5(file)
                self.save_file(file, md5)

            self.status = self.Status.COMPLETED
            self.save(update_fields=['status'])

        except Exception as e:
            self.status = self.Status.FAILED
            self.save(update_fields=['status'])
            logger.exception('Export was failed: %s', e)
        finally:
            self.finished_at = datetime.now()
            self.save(update_fields=['finished_at'])

    def run_file_exporting(self, task_filter_options=None, annotation_filter_options=None, serialization_options=None):
        if self.status == self.Status.IN_PROGRESS:
            logger.warning('Try to export with in progress stage')
            return

        self.status = self.Status.IN_PROGRESS
        self.save(update_fields=['status'])

        if redis_connected():
            start_job_async_or_sync(
                export_background,
                self.id,
                task_filter_options,
                annotation_filter_options,
                serialization_options,
                queue_name='default',
                on_failure=set_export_background_failure,
                job_timeout='3h',  # 3 hours
            )
        else:
            self.export_to_file(
                task_filter_options=task_filter_options,
                annotation_filter_options=annotation_filter_options,
                serialization_options=serialization_options,
            )

    def convert_file(self, to_format, download_resources=False, hostname=None, user=None):
        logger.info(
            ('Starting export conversion: export_id=%s project_id=%s to_format=%s download_resources=%s hostname=%s'),
            self.id,
            self.project_id,
            to_format,
            download_resources,
            hostname,
        )
        with get_temp_dir() as tmp_dir:
            OUT = 'out'
            out_dir = pathlib.Path(tmp_dir) / OUT
            out_dir.mkdir(mode=0o700, parents=True, exist_ok=True)

            converter = Converter(
                config=self.project.get_parsed_config(),
                project_dir=None,
                upload_dir=out_dir,
                download_resources=download_resources,
                access_token=CONVERTER_ACCESS_TOKEN,
                hostname=hostname,
                local_files_resolver=project_local_files_resolver(self.project),
                http_session=converter_http_session(hostname, user),
                max_download_size=settings.EXPORT_MEDIA_MAX_DOWNLOAD_SIZE,
            )
            input_name = pathlib.Path(self.file.name).name
            input_file_path = pathlib.Path(tmp_dir) / input_name

            logger.info(
                'Staging export input for conversion: export_id=%s input_name=%s input_path=%s',
                self.id,
                input_name,
                input_file_path,
            )
            with self.file.open() as file_in, open(input_file_path, 'wb') as file_out:
                shutil.copyfileobj(file_in, file_out)
            logger.info(
                'Input staged for conversion: export_id=%s input_size_bytes=%s',
                self.id,
                input_file_path.stat().st_size,
            )

            logger.info(
                'Running converter: export_id=%s to_format=%s output_dir=%s',
                self.id,
                to_format,
                out_dir,
            )
            converter.convert(input_file_path, out_dir, to_format, is_dir=False)
            logger.info('Converter finished: export_id=%s to_format=%s', self.id, to_format)

            files = get_all_files_from_dir(out_dir)
            dirs = get_all_dirs_from_dir(out_dir)
            logger.info(
                'Conversion output discovered: export_id=%s files=%s dirs=%s',
                self.id,
                len(files),
                len(dirs),
            )

            if len(files) == 0 and len(dirs) == 0:
                logger.info('Conversion has no output: export_id=%s to_format=%s', self.id, to_format)
                return None
            elif len(files) == 1 and len(dirs) == 0:
                output_file = files[0]
                filename = pathlib.Path(input_name).stem + pathlib.Path(output_file).suffix
                output_kind = 'single_file'
            else:
                shutil.make_archive(out_dir, 'zip', out_dir)
                output_file = pathlib.Path(tmp_dir) / (str(out_dir.stem) + '.zip')
                filename = pathlib.Path(input_name).stem + '.zip'
                output_kind = 'zip_archive'

            logger.info(
                (
                    'Streaming conversion output to temporary file: export_id=%s output_kind=%s '
                    'output_file=%s output_size_bytes=%s final_name=%s'
                ),
                self.id,
                output_kind,
                output_file,
                pathlib.Path(output_file).stat().st_size,
                filename,
            )
            result_file = tempfile.NamedTemporaryFile(
                suffix=pathlib.Path(filename).suffix,
                dir=settings.FILE_UPLOAD_TEMP_DIR,
            )
            with open(output_file, mode='rb') as f:
                shutil.copyfileobj(f, result_file)
            result_size = result_file.tell()
            result_file.seek(0)
            logger.info(
                'Conversion file ready: export_id=%s filename=%s size_bytes=%s',
                self.id,
                filename,
                result_size,
            )
            return File(result_file, name=filename)


def export_background(
    export_id, task_filter_options, annotation_filter_options, serialization_options, *args, **kwargs
):
    from data_export.models import Export

    Export.objects.get(id=export_id).export_to_file(
        task_filter_options,
        annotation_filter_options,
        serialization_options,
    )


def set_export_background_failure(job, connection, type, value, traceback):
    from data_export.models import Export

    export_id = job.args[0]
    Export.objects.filter(id=export_id).update(status=Export.Status.FAILED)
