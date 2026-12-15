"""Tests for FIT-2966: route the remaining LSO absolute-URL surfaces through the FIT-2965
``core.utils.org_urls.get_org_origin()`` / ``build_org_url()`` choke point (storage resolve/proxy
URLs, local-files links, the request-file proxy, uploaded-file storage URLs, user avatars, the
template catalog, and data-export resource hostnames).

LSO itself has no per-org domain concept -- ``ORGANIZATION_ORIGIN_RESOLVER`` is unset by default,
so ``get_org_origin()`` always falls back to ``settings.HOSTNAME`` regardless of `organization`.
These tests therefore verify two things per surface:

1. **Flag-off / LSO-default parity**: with no resolver configured, behavior is byte-for-byte
   identical to before this ticket (HOSTNAME-based, or the exact request-derived value for
   data_export).
2. **Delegation**: the surface actually calls through ``get_org_origin``/``build_org_url`` (proven
   by registering a fake ``ORGANIZATION_ORIGIN_RESOLVER`` in ``io_storages.tests.fake_org_resolver``
   -- standing in for LSE's real per-org resolver -- and confirming the surface picks up its
   value). This is what LSE's ``resolve_org_origin`` plugs into in production.
"""

from io import BytesIO
from pathlib import Path
from unittest.mock import ANY, patch

import pytest
from core.storage import StorageProxyMixin
from data_export.api import async_convert
from data_export.models import Export
from django.core.files.storage import FileSystemStorage
from django.test import override_settings
from io_storages.localfiles.models import LocalFilesImportStorage
from io_storages.tests import fake_org_resolver
from io_storages.tests.factories import S3ImportStorageFactory
from projects.tests.factories import ProjectFactory
from rest_framework.test import APITestCase
from tasks.tests.factories import TaskFactory
from users.tests.factories import UserFactory

RESOLVER_TARGET = fake_org_resolver.RESOLVER_TARGET
OR_RESOLVER_TARGET = fake_org_resolver.OR_RESOLVER_TARGET


@pytest.fixture(autouse=True)
def _clear_fake_org_origins():
    fake_org_resolver.clear()
    yield
    fake_org_resolver.clear()


@pytest.mark.django_db
class TestImportStorageResolveUriOrigin:
    def test_flag_off_matches_hostname(self, settings):
        settings.HOSTNAME = 'http://localhost:8080'
        storage = S3ImportStorageFactory(bucket='test-bucket')
        task = TaskFactory(project=storage.project)

        with patch('io_storages.base_models.reverse', return_value='/api/storages/task/1/resolve/'):
            result = storage.resolve_uris('s3://test-bucket/file.jpg', task)

        assert result is not None
        assert 's3://test-bucket/file.jpg' not in result
        assert result.startswith('http://localhost:8080')

    def test_delegates_to_org_resolver(self, settings):
        settings.HOSTNAME = 'http://localhost:8080'
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        storage = S3ImportStorageFactory(bucket='test-bucket')
        task = TaskFactory(project=storage.project)
        fake_org_resolver.register_org_origin(storage.project.organization, 'https://acme.example.com')

        with patch('io_storages.base_models.reverse', return_value='/api/storages/task/1/resolve/'):
            result = storage.resolve_uris('s3://test-bucket/file.jpg', task)

        assert result is not None
        assert result.startswith('https://acme.example.com')
        assert 'localhost:8080' not in result

    def test_sub_path_install_does_not_double_prefix(self, settings):
        """HOSTNAME carries the sub-path and reverse() returns it too; both resolvers agree."""
        settings.HOSTNAME = 'https://onprem.example.com/ls'
        settings.FORCE_SCRIPT_NAME = '/ls'
        storage = S3ImportStorageFactory(bucket='test-bucket')
        task = TaskFactory(project=storage.project)

        with patch('io_storages.base_models.reverse', return_value='/ls/api/storages/task/1/resolve/'):
            batch = storage.resolve_uris('s3://test-bucket/a.jpg', task)
            single = storage.resolve_uri('s3://test-bucket/a.jpg', task)

        assert batch.startswith('https://onprem.example.com/ls/api/storages/task/1/resolve/?fileuri=')
        assert '/ls/ls/' not in batch
        assert batch == single

    def test_resolve_uri_single_value_delegates_to_org_resolver(self, settings):
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        storage = S3ImportStorageFactory(bucket='test-bucket')
        task = TaskFactory(project=storage.project)
        fake_org_resolver.register_org_origin(storage.project.organization, 'https://acme.example.com')

        with patch('io_storages.base_models.reverse', return_value='/api/storages/task/1/resolve/'):
            result = storage.resolve_uri('s3://test-bucket/file.jpg', task)

        assert result.startswith('https://acme.example.com')


@pytest.mark.django_db
class TestLocalFilesGetDataOrigin:
    def _storage(self, settings, tmp_path):
        settings.LOCAL_FILES_DOCUMENT_ROOT = str(tmp_path)
        project = ProjectFactory()
        return LocalFilesImportStorage.objects.create(
            project=project, path=str(tmp_path / 'dataset'), use_blob_urls=True
        )

    def test_flag_off_matches_hostname(self, settings, tmp_path):
        settings.HOSTNAME = 'http://localhost:8080'
        storage = self._storage(settings, tmp_path)

        [obj] = storage.get_data(str(Path(storage.path) / 'cat.jpg'))

        url = next(iter(obj.task_data.values()))
        assert url.startswith('http://localhost:8080/data/local-files/?d=')

    def test_delegates_to_org_resolver(self, settings, tmp_path):
        settings.HOSTNAME = 'http://localhost:8080'
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        storage = self._storage(settings, tmp_path)
        fake_org_resolver.register_org_origin(storage.project.organization, 'https://acme.example.com')

        [obj] = storage.get_data(str(Path(storage.path) / 'cat.jpg'))

        url = next(iter(obj.task_data.values()))
        assert url.startswith('https://acme.example.com/data/local-files/?d=')


@pytest.mark.django_db
class TestTaskResolveUrisProtectedDataOrigin:
    """Task.resolve_uris() task_data_login/password branch (proxies through projects-file-proxy).
    ``projects-file-proxy`` isn't a resolvable URL name in the test URLconf (pre-existing --
    see tasks/tests/test_models.py::test_credential_based_proxy), so `reverse` is mocked here too.
    """

    def test_flag_off_matches_hostname(self, settings):
        settings.HOSTNAME = 'http://localhost:8080'
        project = ProjectFactory(task_data_login='user', task_data_password='pass')
        task = TaskFactory(project=project)

        with patch('tasks.models.reverse', return_value='/projects/1/file-proxy/'):
            resolved = task.resolve_uris({'image': 'http://example.com/image.jpg'}, project)

        assert resolved['image'].startswith('http://localhost:8080')

    def test_delegates_to_org_resolver(self, settings):
        settings.HOSTNAME = 'http://localhost:8080'
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        project = ProjectFactory(task_data_login='user', task_data_password='pass')
        task = TaskFactory(project=project)
        fake_org_resolver.register_org_origin(project.organization, 'https://acme.example.com')

        with patch('tasks.models.reverse', return_value='/projects/1/file-proxy/'):
            resolved = task.resolve_uris({'image': 'http://example.com/image.jpg'}, project)

        assert resolved['image'].startswith('https://acme.example.com')


class TestCoreStorageProxyMixinOrigin:
    """core.storage.StorageProxyMixin.url() -- accepts an explicit organization; otherwise
    falls back to CurrentContext (set from the request host in LSE)."""

    def test_flag_off_matches_hostname(self, settings):
        from core.storage import StorageProxyMixin

        settings.HOSTNAME = 'http://localhost:8080'

        class _Fake(StorageProxyMixin):
            def url(self, name, storage_url=False, organization=None, *args, **kwargs):
                return super().url(name, storage_url, organization, *args, **kwargs)

        assert _Fake().url('avatars/x.png') == 'http://localhost:8080/storage-data/uploaded/?filepath=avatars/x.png'

    @pytest.mark.django_db
    def test_delegates_to_org_resolver_with_explicit_organization(self, settings):
        from core.storage import StorageProxyMixin

        settings.HOSTNAME = 'http://localhost:8080'
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        org = ProjectFactory().organization
        fake_org_resolver.register_org_origin(org, 'https://acme.example.com')

        class _Fake(StorageProxyMixin):
            def url(self, name, storage_url=False, organization=None, *args, **kwargs):
                return super().url(name, storage_url, organization, *args, **kwargs)

        result = _Fake().url('avatars/x.png', organization=org)

        assert result == 'https://acme.example.com/storage-data/uploaded/?filepath=avatars/x.png'


class _ProxyStorage(StorageProxyMixin, FileSystemStorage):
    """Stands in for the Custom S3/GCS/Azure storages that carry StorageProxyMixin."""


@pytest.mark.django_db
class TestFileUploadUrlOrigin:
    """data_import.models.FileUpload.url pins cloud proxy URLs to project.organization."""

    def test_cloud_url_uses_project_organization(self, settings):
        from data_import.models import FileUpload

        settings.HOSTNAME = 'http://localhost:8080'
        settings.CLOUD_FILE_STORAGE_ENABLED = True
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        project = ProjectFactory()
        fake_org_resolver.register_org_origin(project.organization, 'https://acme.example.com')
        upload = FileUpload(user=project.created_by, project=project, file='upload/1/x.png')
        upload.file.storage = _ProxyStorage()

        assert upload.url == 'https://acme.example.com/storage-data/uploaded/?filepath=upload/1/x.png'

    def test_storage_without_proxy_mixin_keeps_its_own_url(self, settings):
        """MinIO (S3CompatibleBoto3Storage) has no proxy endpoint support: serve the storage URL."""
        from data_import.models import FileUpload

        settings.HOSTNAME = 'http://localhost:8080'
        settings.CLOUD_FILE_STORAGE_ENABLED = True
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        project = ProjectFactory()
        fake_org_resolver.register_org_origin(project.organization, 'https://acme.example.com')
        upload = FileUpload(user=project.created_by, project=project, file='upload/1/x.png')
        upload.file.storage = FileSystemStorage(base_url='/data/')

        assert upload.url == '/data/upload/1/x.png'
        assert 'storage-data' not in upload.url

    def test_explicit_organization_id_skips_project_lookup(self, settings, django_assert_num_queries):
        from data_import.models import FileUpload

        settings.HOSTNAME = 'http://localhost:8080'
        settings.CLOUD_FILE_STORAGE_ENABLED = True
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        project = ProjectFactory()
        fake_org_resolver.register_org_origin(project.organization, 'https://acme.example.com')
        upload = FileUpload.objects.create(user=project.created_by, project=project, file='upload/1/x.png')
        upload = FileUpload.objects.get(pk=upload.pk)
        upload.file.storage = _ProxyStorage()

        with django_assert_num_queries(0):
            url = upload.get_url(project.organization_id)

        assert url == 'https://acme.example.com/storage-data/uploaded/?filepath=upload/1/x.png'

    def test_cloud_url_ignores_mismatched_current_context(self, settings):
        from core.current_request import CurrentContext
        from data_import.models import FileUpload

        settings.HOSTNAME = 'http://localhost:8080'
        settings.CLOUD_FILE_STORAGE_ENABLED = True
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        project = ProjectFactory()
        other = ProjectFactory()
        fake_org_resolver.register_org_origin(project.organization, 'https://acme.example.com')
        fake_org_resolver.register_org_origin(other.organization, 'https://other.example.com')
        upload = FileUpload(user=project.created_by, project=project, file='upload/1/x.png')
        upload.file.storage = _ProxyStorage()

        try:
            CurrentContext.set_organization_id(other.organization_id)
            assert upload.url == 'https://acme.example.com/storage-data/uploaded/?filepath=upload/1/x.png'
        finally:
            CurrentContext.clear()


@pytest.mark.django_db
class TestUserAvatarUrlOrigin:
    def _user_with_avatar(self, org):
        user = UserFactory(active_organization=org)
        user.avatar.name = 'avatars/test.png'
        return user

    def test_flag_off_matches_hostname(self, settings):
        settings.HOSTNAME = 'http://localhost:8080'
        settings.CLOUD_FILE_STORAGE_ENABLED = False
        org = ProjectFactory().organization
        user = self._user_with_avatar(org)

        assert user.avatar_url == f'http://localhost:8080{user.avatar.url}'

    def test_delegates_to_org_resolver(self, settings):
        settings.HOSTNAME = 'http://localhost:8080'
        settings.CLOUD_FILE_STORAGE_ENABLED = False
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        org = ProjectFactory().organization
        fake_org_resolver.register_org_origin(org, 'https://acme.example.com')
        user = self._user_with_avatar(org)

        assert user.avatar_url == f'https://acme.example.com{user.avatar.url}'


@pytest.mark.django_db
class TestTemplateCatalogOrigin:
    """Cached catalog keeps relative thumbnail paths; TemplateListAPI.list prefixes from the
    request org so flag-on orgs never keep a HOSTNAME baked in at import time.
    """

    def test_cached_catalog_keeps_relative_image_paths(self, settings):
        from projects.api import read_templates_and_groups

        settings.HOSTNAME = 'http://localhost:8080'
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        fake_org_resolver.ORG_ORIGINS[999999] = 'https://acme.example.com'

        result = read_templates_and_groups()

        for config in result['templates']:
            image = config.get('image', '')
            if image:
                assert not image.startswith('http'), image
                assert 'acme.example.com' not in image

    def test_list_prefixes_thumbnails_from_request_org(self, settings):
        from django.test import RequestFactory
        from projects.api import TemplateListAPI

        settings.HOSTNAME = 'http://localhost:8080'
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        org = ProjectFactory().organization
        fake_org_resolver.register_org_origin(org, 'https://acme.example.com')

        request = RequestFactory().get('/api/templates/')
        request.organization = org
        request.user = org.created_by
        response = TemplateListAPI().list(request)

        assert response.status_code == 200
        absolute = [
            c['image']
            for c in response.data['templates']
            if isinstance(c.get('image'), str) and c['image'].startswith('https://acme.example.com/static')
        ]
        assert absolute, 'expected /static thumbnails prefixed with the request org origin'
        for image in absolute:
            assert 'localhost:8080' not in image
        # And the class-level cache must stay relative.
        for config in TemplateListAPI.templates_and_groups['templates']:
            image = config.get('image', '')
            if image.startswith('/static'):
                assert not image.startswith('http')


@pytest.mark.django_db
class TestDataExportHostnameOrigin(APITestCase):
    """data_export.api.ExportAPI.get() / ExportConvertAPI.post() -- these previously derived
    their `hostname` from the request, so flag-off parity means matching `get_export_hostname()`
    (PLT-1331: the request-derived value when ALLOWED_HOSTS pins the Host header, None otherwise),
    not settings.HOSTNAME (which may be empty on SaaS).
    """

    @classmethod
    def setUpTestData(cls):
        cls.project = ProjectFactory()
        cls.user = cls.project.created_by

    @override_settings(ALLOWED_HOSTS=['testserver'])
    def test_export_get_flag_off_matches_request_derived_origin(self):
        self.client.force_authenticate(user=self.user)

        with patch(
            'data_export.api.DataExport.generate_export_file',
            return_value=(BytesIO(b'{}'), 'application/json', 'export.json'),
        ) as mock_generate:
            response = self.client.get(f'/api/projects/{self.project.id}/export')

        assert response.status_code == 200
        _, kwargs = mock_generate.call_args
        assert kwargs['hostname'] == 'http://testserver/'

    def test_export_get_delegates_to_org_resolver(self):
        fake_org_resolver.register_org_origin(self.project.organization, 'https://acme.example.com')
        self.client.force_authenticate(user=self.user)

        with override_settings(ORGANIZATION_ORIGIN_OR_RESOLVER=OR_RESOLVER_TARGET):
            with patch(
                'data_export.api.DataExport.generate_export_file',
                return_value=(BytesIO(b'{}'), 'application/json', 'export.json'),
            ) as mock_generate:
                response = self.client.get(f'/api/projects/{self.project.id}/export')

        assert response.status_code == 200
        _, kwargs = mock_generate.call_args
        assert kwargs['hostname'] == 'https://acme.example.com'

    @override_settings(ALLOWED_HOSTS=['testserver'])
    @patch('data_export.api.start_job_async_or_sync')
    def test_export_convert_flag_off_matches_request_derived_origin(self, mock_start_job):
        export = Export.objects.create(project=self.project)
        self.client.force_authenticate(user=self.user)

        response = self.client.post(
            f'/api/projects/{self.project.id}/exports/{export.id}/convert', {'export_type': 'CSV'}
        )

        assert response.status_code == 200
        mock_start_job.assert_called_once_with(
            async_convert, ANY, 'CSV', self.project, 'http://testserver/', download_resources=False, on_failure=ANY
        )

    @patch('data_export.api.start_job_async_or_sync')
    def test_export_convert_delegates_to_org_resolver(self, mock_start_job):
        export = Export.objects.create(project=self.project)
        self.client.force_authenticate(user=self.user)
        fake_org_resolver.register_org_origin(self.project.organization, 'https://acme.example.com')

        with override_settings(ORGANIZATION_ORIGIN_OR_RESOLVER=OR_RESOLVER_TARGET):
            response = self.client.post(
                f'/api/projects/{self.project.id}/exports/{export.id}/convert', {'export_type': 'CSV'}
            )

        assert response.status_code == 200
        mock_start_job.assert_called_once_with(
            async_convert,
            ANY,
            'CSV',
            self.project,
            'https://acme.example.com',
            download_resources=False,
            on_failure=ANY,
        )


_resolver_calls = []


def _counting_resolver(organization=None):
    _resolver_calls.append(organization)
    return 'https://acme.example.com'


class TestOrgOriginRequestMemo:
    """get_org_origin() resolves once per request for an explicit organization."""

    def setup_method(self):
        _resolver_calls.clear()

    def test_memoized_within_a_request(self, settings):
        from core.current_request import CurrentContext
        from core.utils.org_urls import get_org_origin

        settings.ORGANIZATION_ORIGIN_RESOLVER = f'{__name__}._counting_resolver'
        CurrentContext.set_request(type('Request', (), {'user': None})())
        try:
            assert [get_org_origin(7) for _ in range(3)] == ['https://acme.example.com'] * 3
            assert len(_resolver_calls) == 1
            get_org_origin(8)
            assert len(_resolver_calls) == 2
        finally:
            CurrentContext.clear()

    def test_not_memoized_outside_a_request(self, settings):
        from core.utils.org_urls import get_org_origin

        settings.ORGANIZATION_ORIGIN_RESOLVER = f'{__name__}._counting_resolver'
        for _ in range(3):
            get_org_origin(7)
        assert len(_resolver_calls) == 3

    def test_not_memoized_without_an_organization(self, settings):
        from core.current_request import CurrentContext
        from core.utils.org_urls import get_org_origin

        settings.ORGANIZATION_ORIGIN_RESOLVER = f'{__name__}._counting_resolver'
        CurrentContext.set_request(type('Request', (), {'user': None})())
        try:
            for _ in range(3):
                get_org_origin()
            assert len(_resolver_calls) == 3
        finally:
            CurrentContext.clear()
