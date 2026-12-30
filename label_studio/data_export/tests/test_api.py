import json
from unittest.mock import ANY, patch

from data_export.api import ExportDownloadAPI, async_convert
from data_export.models import ConvertedFormat, Export
from django.core.files.base import ContentFile
from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from projects.tests.factories import ProjectFactory
from rest_framework.test import APIRequestFactory, APITestCase, force_authenticate
from tasks.tests.factories import AnnotationDraftFactory, AnnotationFactory, PredictionFactory, TaskFactory
from tests.utils import mock_feature_flag

ASYNC_EXPORT_FLAG = 'fflag_fix_all_lsdv_4813_async_export_conversion_22032023_short'


@patch('data_export.api.start_job_async_or_sync')
class TestExportConvertAPI(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.project = ProjectFactory()
        cls.user = cls.project.created_by
        cls.export = Export.objects.create(project=cls.project)

    def test_convert_export(self, mock_start_job_async_or_sync):
        self.client.force_authenticate(user=self.user)

        assert ConvertedFormat.objects.count() == 0

        response = self.client.post(
            f'/api/projects/{self.project.id}/exports/{self.export.id}/convert',
            {'export_type': 'CSV'},
        )
        assert response.status_code == 200
        cf = ConvertedFormat.objects.get(export=self.export, export_type='CSV', status=ConvertedFormat.Status.CREATED)

        mock_start_job_async_or_sync.assert_called_once_with(
            async_convert,
            cf.id,
            'CSV',
            self.project,
            ANY,
            download_resources=False,
            on_failure=ANY,
        )

    def test_convert_export_already_started(self, mock_start_job_async_or_sync):
        self.client.force_authenticate(user=self.user)

        ConvertedFormat.objects.create(export=self.export, export_type='CSV', status=ConvertedFormat.Status.CREATED)

        response = self.client.post(
            f'/api/projects/{self.project.id}/exports/{self.export.id}/convert',
            {'export_type': 'CSV'},
        )
        assert response.status_code == 400
        assert response.json()['validation_errors']['non_field_errors'] == ['Conversion to CSV already started']
        mock_start_job_async_or_sync.assert_not_called()

    def test_convert_export_previous_failed(self, mock_start_job_async_or_sync):
        self.client.force_authenticate(user=self.user)

        ConvertedFormat.objects.create(export=self.export, export_type='CSV', status=ConvertedFormat.Status.FAILED)

        response = self.client.post(
            f'/api/projects/{self.project.id}/exports/{self.export.id}/convert',
            {'export_type': 'CSV'},
        )
        assert response.status_code == 200
        mock_start_job_async_or_sync.assert_called_once_with(
            async_convert,
            ANY,
            'CSV',
            self.project,
            ANY,
            download_resources=False,
            on_failure=ANY,
        )


# Two data keys: the converter supports only JSON, JSON_MIN, CSV and TSV for this config
MULTI_KEY_CONFIG = """
<View>
  <Image name="image" value="$image"/>
  <Text name="note" value="$note"/>
  <RectangleLabels name="box" toName="image"><Label value="Car"/></RectangleLabels>
  <Labels name="ner" toName="note"><Label value="Person"/></Labels>
</View>
"""

IMAGE_BOX_CONFIG = """
<View>
  <Image name="image" value="$image"/>
  <RectangleLabels name="box" toName="image"><Label value="Car"/></RectangleLabels>
</View>
"""


@patch('data_export.api.start_job_async_or_sync')
class TestExportConvertDisabledFormat(APITestCase):
    """The convert API must refuse formats the project's config marks disabled (the UI greys them out)."""

    def _convert(self, project, export_type):
        export = Export.objects.create(project=project)
        self.client.force_authenticate(user=project.created_by)
        response = self.client.post(
            f'/api/projects/{project.id}/exports/{export.id}/convert',
            {'export_type': export_type},
        )
        return response, export

    def test_disabled_format_returns_400_and_creates_no_row(self, mock_start_job_async_or_sync):
        project = ProjectFactory(label_config=MULTI_KEY_CONFIG)
        for export_type in ('COCO', 'VOC', 'YOLO', 'BRUSH_TO_PNG', 'BRUSH_TO_NUMPY'):
            with self.subTest(export_type=export_type):
                response, export = self._convert(project, export_type)
                assert response.status_code == 400
                assert response.json()['validation_errors']['export_type'] == [
                    f'{export_type} is not supported export format for this project'
                ]
                assert not ConvertedFormat.objects.filter(export=export).exists()
        mock_start_job_async_or_sync.assert_not_called()

    def test_unknown_format_returns_400(self, mock_start_job_async_or_sync):
        project = ProjectFactory(label_config=IMAGE_BOX_CONFIG)
        response, export = self._convert(project, 'NOT_A_FORMAT')
        assert response.status_code == 400
        assert not ConvertedFormat.objects.filter(export=export).exists()
        mock_start_job_async_or_sync.assert_not_called()

    def test_enabled_format_still_converts(self, mock_start_job_async_or_sync):
        for config, export_type in ((MULTI_KEY_CONFIG, 'CSV'), (IMAGE_BOX_CONFIG, 'COCO'), (IMAGE_BOX_CONFIG, 'YOLO')):
            with self.subTest(export_type=export_type):
                mock_start_job_async_or_sync.reset_mock()
                project = ProjectFactory(label_config=config)
                response, export = self._convert(project, export_type)
                assert response.status_code == 200
                assert ConvertedFormat.objects.filter(export=export, export_type=export_type).exists()
                mock_start_job_async_or_sync.assert_called_once()


@override_settings(USE_NGINX_FOR_EXPORT_DOWNLOADS=False)
class TestExportDownloadFilename(APITestCase):
    """The download endpoint must use ``Export.title`` for the response
    filename when set, and fall back to the storage basename otherwise.
    See UTC-857 / TRIAG-1864."""

    @classmethod
    def setUpTestData(cls):
        cls.project = ProjectFactory()
        cls.user = cls.project.created_by

    def _create_completed_export(self, title, *, stored_basename, content=b'{}'):
        export = Export.objects.create(project=self.project, title=title, status=Export.Status.COMPLETED)
        export.file.save(f'{self.project.id}/{stored_basename}', ContentFile(content))
        # ``post_save`` may reset an empty title to a default; restore the
        # value the caller asked for so we test the legacy path explicitly.
        if export.title != title:
            Export.objects.filter(pk=export.pk).update(title=title)
            export.refresh_from_db()
        return export

    def _download(self, export, *, export_type=None):
        self.client.force_authenticate(user=self.user)
        url = f'/api/projects/{self.project.id}/exports/{export.id}/download'
        if export_type is not None:
            url += f'?exportType={export_type}'
        return self.client.get(url)

    @staticmethod
    def _md5_suffix(file_name):
        """Extract the 8-char-ish md5 fragment Django storage may have salted
        with a random suffix (``..._abc1234``)."""
        import os

        stem, _, _ = os.path.basename(file_name).rpartition('.')
        return stem.rsplit('-', 1)[-1] if '-' in stem else ''

    @mock_feature_flag(flag_name=ASYNC_EXPORT_FLAG, value=True, parent_module='data_export.api')
    def test_download_uses_slugified_title(self):
        export = self._create_completed_export(
            'Alec is cool', stored_basename='project-1-at-2026-01-23-16-16-48a6bac9.json'
        )
        suffix = self._md5_suffix(export.file.name)
        expected = f'alec-is-cool-{suffix}.json'

        response = self._download(export)

        assert response.status_code == 200
        assert response['Content-Disposition'] == f'attachment; filename="{expected}"'
        assert response['filename'] == expected

    @mock_feature_flag(flag_name=ASYNC_EXPORT_FLAG, value=True, parent_module='data_export.api')
    def test_download_converted_format_uses_title_with_correct_extension(self):
        export = self._create_completed_export(
            'My CSV Export', stored_basename='project-1-at-2026-01-23-16-16-48a6bac9.json'
        )
        converted = ConvertedFormat.objects.create(
            export=export, export_type='CSV', status=ConvertedFormat.Status.COMPLETED
        )
        converted.file.save(
            f'{self.project.id}/project-1-at-2026-01-23-16-16-deadbeef.csv',
            ContentFile(b'a,b\n1,2\n'),
        )
        suffix = self._md5_suffix(converted.file.name)
        expected = f'my-csv-export-{suffix}.csv'

        response = self._download(export, export_type='CSV')

        assert response.status_code == 200
        assert response['Content-Disposition'] == f'attachment; filename="{expected}"'
        assert response['filename'] == expected

    @mock_feature_flag(flag_name=ASYNC_EXPORT_FLAG, value=True, parent_module='data_export.api')
    def test_download_falls_back_to_storage_basename_when_title_empty(self):
        import os

        export = self._create_completed_export('', stored_basename='project-1-at-2026-01-23-16-16-48a6bac9.json')
        expected = os.path.basename(export.file.name)

        response = self._download(export)

        assert response.status_code == 200
        # Header must contain only the basename, not the ``{project_id}/`` directory prefix.
        assert response['Content-Disposition'] == f'attachment; filename="{expected}"'
        assert response['filename'] == expected
        assert f'{self.project.id}/' not in response['Content-Disposition']

    @mock_feature_flag(flag_name=ASYNC_EXPORT_FLAG, value=False, parent_module='data_export.api')
    def test_download_uses_title_in_legacy_branch(self):
        """Same behavior must apply when the async-conversion flag is off."""
        export = self._create_completed_export(
            'Alec is cool', stored_basename='project-1-at-2026-01-23-16-16-48a6bac9.json'
        )
        suffix = self._md5_suffix(export.file.name)
        expected = f'alec-is-cool-{suffix}.json'

        response = self._download(export)

        assert response.status_code == 200
        assert response['Content-Disposition'] == f'attachment; filename="{expected}"'
        assert response['filename'] == expected

    @override_settings(USE_NGINX_FOR_EXPORT_DOWNLOADS=True)
    @mock_feature_flag(flag_name=ASYNC_EXPORT_FLAG, value=True, parent_module='data_export.api')
    def test_download_nginx_path_uses_title(self):
        """NGINX-accelerated downloads must also use the slugified title and
        never leak the storage path into Content-Disposition."""
        export = self._create_completed_export(
            'Alec is cool', stored_basename='project-1-at-2026-01-23-16-16-48a6bac9.json'
        )
        suffix = self._md5_suffix(export.file.name)
        expected = f'alec-is-cool-{suffix}.json'

        response = self._download(export)

        assert response.status_code == 200
        assert response['Content-Disposition'] == f'attachment; filename="{expected}"'
        assert response['filename'] == expected
        assert 'X-Accel-Redirect' in response
        assert f'{self.project.id}/' not in response['Content-Disposition']


@override_settings(USE_NGINX_FOR_EXPORT_DOWNLOADS=False)
class TestExportDownloadConvertedFormatStatus(APITestCase):
    """Downloading a converted format must return a clean 4xx, never a 500,
    when that format's conversion failed or has not finished. See FIT-3777."""

    @classmethod
    def setUpTestData(cls):
        cls.project = ProjectFactory()
        cls.user = cls.project.created_by

    def setUp(self):
        self.export = Export.objects.create(project=self.project, title='snap', status=Export.Status.COMPLETED)
        self.export.file.save(f'{self.project.id}/snapshot.json', ContentFile(b'[]'))
        self.client.force_authenticate(user=self.user)
        # Return the 500 response instead of re-raising, so a regression fails on the status code.
        self.client.raise_request_exception = False

    def _download(self, export_type):
        return self.client.get(
            f'/api/projects/{self.project.id}/exports/{self.export.id}/download?exportType={export_type}',
            HTTP_ACCEPT='application/json',
        )

    def _view_detail(self, export_type):
        """Call the view directly and return the error detail. Through the test client, a 404 on this
        slash-less route is re-resolved by CommonMiddlewareAppendSlashWithoutRedirect and served as the
        generic HTML 404 page, which hides the view's message."""
        request = APIRequestFactory().get('/download', {'exportType': export_type})
        force_authenticate(request, user=self.user)
        response = ExportDownloadAPI.as_view()(request, pk=self.project.id, export_pk=self.export.id)
        return response.status_code, str(response.data['detail'])

    def _converted(self, export_type, status, content=None):
        converted = ConvertedFormat.objects.create(
            export=self.export,
            export_type=export_type,
            status=status,
            traceback='Traceback (most recent call last):\nKeyError: secret-internal-detail',
        )
        if content is not None:
            converted.file.save(f'{self.project.id}/converted.{export_type.lower()}', ContentFile(content))
        return converted

    @mock_feature_flag(flag_name=ASYNC_EXPORT_FLAG, value=True, parent_module='data_export.api')
    def test_failed_conversion_returns_400_without_traceback(self):
        self._converted('COCO', ConvertedFormat.Status.FAILED)

        response = self._download('COCO')

        assert response.status_code == 400
        body = response.content.decode()
        assert 'COCO conversion failed' in body
        assert 'secret-internal-detail' not in body
        assert 'Traceback' not in body

    @mock_feature_flag(flag_name=ASYNC_EXPORT_FLAG, value=True, parent_module='data_export.api')
    def test_unfinished_conversion_returns_404(self):
        for status in (ConvertedFormat.Status.CREATED, ConvertedFormat.Status.IN_PROGRESS):
            with self.subTest(status=status.value):
                ConvertedFormat.objects.filter(export=self.export).delete()
                self._converted('VOC', status)

                response = self._download('VOC')

                assert response.status_code == 404
                assert self._view_detail('VOC') == (404, 'VOC format is not converted yet')

    @mock_feature_flag(flag_name=ASYNC_EXPORT_FLAG, value=True, parent_module='data_export.api')
    def test_completed_conversion_without_file_returns_404(self):
        self._converted('CSV', ConvertedFormat.Status.COMPLETED)

        response = self._download('CSV')

        assert response.status_code == 404
        assert self._view_detail('CSV') == (404, 'CSV format is not converted yet')

    @mock_feature_flag(flag_name=ASYNC_EXPORT_FLAG, value=True, parent_module='data_export.api')
    def test_successful_retry_after_failure_downloads_new_file(self):
        self._converted('CSV', ConvertedFormat.Status.FAILED)
        self._converted('CSV', ConvertedFormat.Status.COMPLETED, content=b'a,b\n1,2\n')

        response = self._download('CSV')

        assert response.status_code == 200
        assert b''.join(response.streaming_content) == b'a,b\n1,2\n'


class TestExportAPIQueryCount(APITestCase):
    def _export_query_count(self, n_tasks):
        project = ProjectFactory()
        for _ in range(n_tasks):
            task = TaskFactory(project=project)
            annotation = AnnotationFactory(task=task)
            PredictionFactory(task=task)
            draft = AnnotationDraftFactory(task=task, annotation=annotation)
            task.comment_authors.add(draft.user)

        self.client.force_authenticate(user=project.created_by)
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get(f'/api/projects/{project.id}/export?exportType=JSON')
        assert response.status_code == 200
        assert len(json.loads(b''.join(response.streaming_content))) == n_tasks
        return len(queries)

    def test_query_count_does_not_grow_with_tasks(self):
        # Every task has its own draft author and comment author, so drafts, their users and
        # comment authors must be loaded per batch of tasks, not per task or per user.
        assert self._export_query_count(3) == self._export_query_count(30)
