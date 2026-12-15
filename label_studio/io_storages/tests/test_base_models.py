from unittest.mock import patch

from django.test import TestCase, override_settings
from io_storages.models import S3ImportStorage
from io_storages.s3.models import S3ImportStorageLink
from io_storages.tests.factories import AzureBlobExportStorageFactory, S3ImportStorageFactory
from io_storages.utils import StorageObject
from projects.tests.factories import ProjectFactory
from tasks.models import Annotation
from tasks.tests.factories import TaskFactory


class TestImportStorageResolveUris(TestCase):
    """Tests for ImportStorage.resolve_uris method in io_storages/base_models.py."""

    @classmethod
    def setUpTestData(cls):
        cls.storage = S3ImportStorageFactory(bucket='test-bucket')
        cls.task = TaskFactory(project=cls.storage.project)

    @override_settings(HOSTNAME='http://localhost:8080')
    @patch('io_storages.base_models.reverse', return_value='/api/storages/task/1/resolve/')
    def test_single_bare_uri(self, mock_reverse):
        """A bare s3:// URI is resolved to a proxy URL pointing at the hostname."""
        result = self.storage.resolve_uris('s3://test-bucket/file.jpg', self.task)

        assert result is not None
        assert 's3://test-bucket/file.jpg' not in result
        assert 'http://localhost:8080' in result

    @override_settings(HOSTNAME='http://localhost:8080')
    @patch('io_storages.base_models.reverse', return_value='/api/storages/task/1/resolve/')
    def test_multiple_uris_in_html(self, mock_reverse):
        """Two s3:// URIs embedded in HTML are both replaced with proxy URLs."""
        html = (
            '<div>'
            '<img src="s3://test-bucket/img1.jpg" alt="Image 1" style="width:300px;" />'
            '<img src="s3://test-bucket/img2.jpg" alt="Image 2" style="width:300px;" />'
            '</div>'
        )
        result = self.storage.resolve_uris(html, self.task)

        assert result is not None
        assert 's3://test-bucket/img1.jpg' not in result
        assert 's3://test-bucket/img2.jpg' not in result
        assert result.count('http://localhost:8080') == 2

    def test_no_matching_scheme(self):
        """Data containing only URIs of a different scheme returns None."""
        result = self.storage.resolve_uris('gs://other-bucket/file.jpg', self.task)
        assert result is None

    def test_empty_url_scheme_returns_none(self):
        """A storage with an empty url_scheme short-circuits and returns None."""
        with patch.object(self.storage, 'url_scheme', ''):
            result = self.storage.resolve_uris('s3://bucket/file.jpg', self.task)
        assert result is None

    def test_non_string_data_returns_none(self):
        """Non-string, non-container data types (int, None) return None."""
        assert self.storage.resolve_uris(123, self.task) is None
        assert self.storage.resolve_uris(None, self.task) is None

    @override_settings(HOSTNAME='http://localhost:8080')
    @patch('io_storages.base_models.reverse', return_value='/api/storages/task/1/resolve/')
    def test_list_data(self, mock_reverse):
        """A list of URI strings is resolved element-by-element."""
        data = ['s3://test-bucket/a.jpg', 's3://test-bucket/b.jpg']
        result = self.storage.resolve_uris(data, self.task)

        assert isinstance(result, list)
        assert len(result) == 2
        assert 's3://test-bucket/a.jpg' not in result[0]
        assert 's3://test-bucket/b.jpg' not in result[1]

    @override_settings(HOSTNAME='http://localhost:8080')
    @patch('io_storages.base_models.reverse', return_value='/api/storages/task/1/resolve/')
    def test_dict_data(self, mock_reverse):
        """A dict with mixed URI and plain-text values resolves only the URI values."""
        data = {'image': 's3://test-bucket/file.jpg', 'label': 'cat'}
        result = self.storage.resolve_uris(data, self.task)

        assert isinstance(result, dict)
        assert 's3://test-bucket/file.jpg' not in result['image']
        assert result['label'] == 'cat'

    @override_settings(HOSTNAME='http://localhost:8080')
    @patch('io_storages.base_models.reverse', return_value='/api/storages/task/1/resolve/')
    def test_mixed_resolvable_and_unresolvable(self, mock_reverse):
        """URIs from a different bucket are skipped; resolvable ones are still replaced."""
        html = '<img src="s3://test-bucket/img1.jpg" alt="1" /><img src="s3://other-bucket/img2.jpg" alt="2" />'
        result = self.storage.resolve_uris(html, self.task)

        assert result is not None
        assert 's3://test-bucket/img1.jpg' not in result
        assert 's3://other-bucket/img2.jpg' in result

    def test_all_uris_unresolvable_returns_none(self):
        """When can_resolve_url returns False for every URI, the method returns None."""
        html = '<img src="s3://wrong-bucket/img.jpg" alt="test" />'
        result = self.storage.resolve_uris(html, self.task)
        assert result is None

    def test_task_none_returns_none(self):
        """When task is None, resolve_uris logs an error and returns None
        (the ValueError is caught internally, matching resolve_uri behavior).
        """
        result = self.storage.resolve_uris('s3://test-bucket/file.jpg', task=None)
        assert result is None

    @override_settings(HOSTNAME='http://localhost:8080')
    @patch('io_storages.base_models.reverse', return_value='/api/storages/task/1/resolve/')
    def test_bare_uri_with_spaces_in_path(self, mock_reverse):
        """A bare URI with literal spaces in the path is resolved to a proxy URL."""
        uri = 's3://test-bucket/images/some directory/sub folder/img.jpg'
        result = self.storage.resolve_uris(uri, self.task)

        assert result is not None
        assert 's3://test-bucket' not in result
        assert 'http://localhost:8080' in result

    @override_settings(HOSTNAME='http://localhost:8080')
    @patch('io_storages.base_models.reverse', return_value='/api/storages/task/1/resolve/')
    def test_embedded_uri_with_spaces_in_path(self, mock_reverse):
        """A quoted URI embedded in HTML is resolved when its path contains literal spaces."""
        html = '<img src="s3://test-bucket/images/some directory/sub folder/img.jpg" alt="test" />'
        result = self.storage.resolve_uris(html, self.task)

        assert result is not None
        assert 's3://test-bucket/images/some directory/sub folder/img.jpg' not in result
        assert 'http://localhost:8080' in result


class TestImportStorageTaskImportId(TestCase):
    """Storage sync keeps the root id of a task-format JSON object as Task.import_id (ImportStorage._build_task)."""

    @classmethod
    def setUpTestData(cls):
        cls.storage = S3ImportStorageFactory(bucket='test-bucket')
        cls.project = cls.storage.project

    def _add_task(self, task_data):
        link_object = StorageObject(key='task.json', task_data=task_data)
        task = S3ImportStorage.add_task(self.project, 1, 1, self.storage, link_object, S3ImportStorageLink)
        task.refresh_from_db()
        return task

    def test_task_format_object_keeps_root_id(self):
        task = self._add_task({'id': 4242, 'data': {'text': 'exported'}})

        assert task.import_id == 4242
        assert task.data == {'text': 'exported'}

    def test_data_only_object_keeps_id_as_data(self):
        task = self._add_task({'id': 4242, 'text': 'flat'})

        assert task.import_id is None
        assert task.data == {'id': 4242, 'text': 'flat'}

    def test_root_id_that_is_not_an_integer_is_ignored(self):
        task = self._add_task({'id': 'row-17', 'data': {'text': 'from another tool'}})

        assert task.import_id is None

    def test_bulk_insert_path_keeps_root_id(self):
        link_object = StorageObject(key='bulk.json', task_data={'id': 7, 'data': {'text': 'bulk'}})
        task, link_kwargs, _, _ = S3ImportStorage._build_task(self.project, 1, 1, link_object)

        (created,) = S3ImportStorage.add_tasks_bulk(
            self.project, self.storage, [(task, link_kwargs)], S3ImportStorageLink
        )

        created.refresh_from_db()
        assert created.import_id == 7


class TestExportStorageSaveAnnotationsStatus(TestCase):
    """ExportStorage.save_annotations should only mutate sync status when update_status is True."""

    @classmethod
    def setUpTestData(cls):
        cls.project = ProjectFactory()

    def _storage(self):
        return AzureBlobExportStorageFactory(project=self.project)

    def test_update_status_false_skips_sync_status(self):
        """A partial export (update_status=False) must not touch the storage sync status."""
        storage = self._storage()
        with (
            patch.object(type(storage), 'info_set_in_progress') as m_in_progress,
            patch.object(type(storage), 'info_update_progress') as m_update,
            patch.object(type(storage), 'info_set_completed') as m_completed,
            patch.object(type(storage), 'save_annotation'),
        ):
            storage.save_annotations(Annotation.objects.none(), update_status=False)

        m_in_progress.assert_not_called()
        m_update.assert_not_called()
        m_completed.assert_not_called()

    def test_update_status_true_updates_sync_status(self):
        """A full sync (default update_status=True) keeps updating the storage sync status."""
        storage = self._storage()
        with (
            patch.object(type(storage), 'info_set_in_progress') as m_in_progress,
            patch.object(type(storage), 'info_set_completed') as m_completed,
            patch.object(type(storage), 'save_annotation'),
        ):
            storage.save_annotations(Annotation.objects.none())

        m_in_progress.assert_called_once()
        m_completed.assert_called_once()

    def _annotation_queryset(self):
        # Create the annotation before any storage exists so creation does not trigger an export.
        task = TaskFactory(project=self.project)
        Annotation.objects.create(task=task, project=self.project, completed_by=self.project.created_by, result=[])
        return Annotation.objects.filter(task__project=self.project)

    def test_failed_export_partial_raises_and_keeps_status(self):
        """update_status=False: a failed annotation export raises and leaves the storage status untouched."""
        annotations = self._annotation_queryset()
        storage = self._storage()
        with (
            patch.object(type(storage), 'info_set_in_progress') as m_in_progress,
            patch.object(type(storage), 'info_update_progress') as m_update,
            patch.object(type(storage), 'info_set_completed') as m_completed,
            patch.object(type(storage), 'save_annotation', side_effect=RuntimeError('boom')),
        ):
            with self.assertRaises(RuntimeError):
                storage.save_annotations(annotations, update_status=False)

        m_in_progress.assert_not_called()
        m_update.assert_not_called()
        m_completed.assert_not_called()

    def test_failed_export_full_sync_raises_without_completing(self):
        """update_status=True: a failed annotation export raises and does not mark the sync completed.

        The storage is marked FAILED out-of-band by the RQ on_failure=storage_background_failure callback.
        """
        annotations = self._annotation_queryset()
        storage = self._storage()
        with (
            patch.object(type(storage), 'info_set_in_progress'),
            patch.object(type(storage), 'info_set_completed') as m_completed,
            patch.object(type(storage), 'save_annotation', side_effect=RuntimeError('boom')),
        ):
            with self.assertRaises(RuntimeError):
                storage.save_annotations(annotations)

        m_completed.assert_not_called()


class TestExportFailureMessage(TestCase):
    """FIT-3893: a failed export says why (a permissions problem on the target path) instead of only a count."""

    @classmethod
    def setUpTestData(cls):
        cls.project = ProjectFactory()
        task = TaskFactory(project=cls.project)
        Annotation.objects.create(task=task, project=cls.project, completed_by=cls.project.created_by, result=[])

    def _storage(self):
        from io_storages.s3.models import S3ExportStorage

        return S3ExportStorage.objects.create(project=self.project, bucket='my-bucket', prefix='target/unauthorised')

    def _export(self, storage, error):
        with (
            patch.object(type(storage), 'info_set_in_progress'),
            patch.object(type(storage), 'save_annotation', side_effect=error),
        ):
            with self.assertRaises(RuntimeError) as ctx:
                storage.save_annotations(Annotation.objects.filter(project=self.project))
        return str(ctx.exception)

    def test_s3_access_denied_is_reported_as_a_permissions_problem(self):
        from botocore.exceptions import ClientError

        error = ClientError(
            {
                'Error': {'Code': 'AccessDenied', 'Message': 'Access Denied'},
                'ResponseMetadata': {'HTTPStatusCode': 403},
            },
            'PutObject',
        )
        message = self._export(self._storage(), error)

        assert 'permission' in message.lower()
        assert 'my-bucket' in message and 'target/unauthorised' in message
        assert 'AccessDenied' in message
        assert '1 annotation(s) failed to export' in message

    def test_gcs_forbidden_is_reported_as_a_permissions_problem(self):
        from google.api_core.exceptions import Forbidden

        message = self._export(self._storage(), Forbidden('caller does not have storage.objects.create access'))

        assert 'permission' in message.lower()
        assert 'storage.objects.create' in message

    def test_other_errors_include_the_cause(self):
        message = self._export(self._storage(), ConnectionError('endpoint unreachable'))

        assert 'permission' not in message.lower()
        assert 'endpoint unreachable' in message

    def test_storage_card_error_shows_the_permissions_message(self):
        """The storage card shows the last traceback line; it must carry the permissions explanation."""
        from botocore.exceptions import ClientError

        storage = self._storage()
        storage.meta['time_in_progress'] = storage.created_at.isoformat()
        error = ClientError({'Error': {'Code': 'AccessDenied', 'Message': 'Access Denied'}}, 'PutObject')
        with (
            patch.object(type(storage), 'info_set_in_progress'),
            patch.object(type(storage), 'save_annotation', side_effect=error),
        ):
            try:
                storage.save_annotations(Annotation.objects.filter(project=self.project))
            except RuntimeError:
                storage.info_set_failed()

        last_line = storage.traceback.strip().splitlines()[-1]
        assert 'permission' in last_line.lower(), last_line

    def test_stored_traceback_does_not_embed_the_sdk_exception(self):
        """Only the short cause line reaches the storage card; the SDK's own traceback stays in the server log."""
        storage = self._storage()
        storage.meta['time_in_progress'] = storage.created_at.isoformat()
        error = PermissionError('denied')
        with (
            patch.object(type(storage), 'info_set_in_progress'),
            patch.object(type(storage), 'save_annotation', side_effect=error),
        ):
            try:
                storage.save_annotations(Annotation.objects.filter(project=self.project))
            except RuntimeError:
                storage.info_set_failed()

        assert 'The above exception was the direct cause' not in storage.traceback
        assert 'During handling of the above exception' not in storage.traceback

    def test_storage_card_gets_a_plain_language_message(self):
        """FIT-3893 follow-up: the card shows a sentence, not a traceback; the technical text stays in traceback."""
        from botocore.exceptions import ClientError

        storage = self._storage()
        storage.meta['time_in_progress'] = storage.created_at.isoformat()
        error = ClientError({'Error': {'Code': 'AccessDenied', 'Message': 'Access Denied'}}, 'PutObject')
        with (
            patch.object(type(storage), 'info_set_in_progress'),
            patch.object(type(storage), 'save_annotation', side_effect=error),
        ):
            try:
                storage.save_annotations(Annotation.objects.filter(project=self.project))
            except RuntimeError:
                storage.info_set_failed()

        message = storage.meta['error_message']
        assert message.startswith('Label Studio doesn\'t have permission to write to "my-bucket/target/unauthorised"')
        assert 'AccessDenied' in message
        assert 'Traceback' not in message and 'ClientError' not in message and 'RuntimeError' not in message
        assert 'Traceback' in storage.traceback

    def test_plain_language_message_for_other_failures(self):
        storage = self._storage()
        storage.meta['time_in_progress'] = storage.created_at.isoformat()
        with (
            patch.object(type(storage), 'info_set_in_progress'),
            patch.object(type(storage), 'save_annotation', side_effect=ConnectionError('endpoint unreachable')),
        ):
            try:
                storage.save_annotations(Annotation.objects.filter(project=self.project))
            except RuntimeError:
                storage.info_set_failed()

        assert storage.meta['error_message'].startswith("1 annotation(s) couldn't be exported.")

    def test_next_sync_clears_the_message(self):
        storage = self._storage()
        storage.meta = {'error_message': 'old failure'}
        storage.save(update_fields=['meta'])

        storage.info_set_queued()
        storage.refresh_from_db()

        assert 'error_message' not in storage.meta
