"""On a cloud instance an S3 storage must have its own access keys.

Without them boto3 would fall back to the app's credentials (AWS_* env or the instance role), which belong to the
platform. Every test that expects a refusal also checks that no boto3 session was created.
"""

import base64
import json
from unittest.mock import MagicMock, patch

import pytest
from core.utils.exceptions import StorageKeysRequiredError
from django.test import override_settings
from django.urls import reverse
from io_storages.functions import resolve_import_storage_for_request
from io_storages.proxy_api import ResolveStorageUriAPIMixin
from io_storages.s3.models import (
    S3ExportStorage,
    S3ExportStorageLink,
    S3ImportStorage,
    async_export_annotation_to_s3_storages,
    clients_cache,
)
from io_storages.s3.utils import OWN_KEYS_REQUIRED_MESSAGE
from projects.models import Project
from tasks.models import Annotation, Task
from tests.utils import make_project

BUCKET = 'pytest-bucket'
URI = f's3://{BUCKET}/images/1.jpg'
# public IP literal: passes the SSRF check without DNS, and is not in S3_TRUSTED_STORAGE_DOMAINS
UNTRUSTED_ENDPOINT = 'http://93.184.216.34:9000'
OWN_KEYS = {'aws_access_key_id': 'own-key-id', 'aws_secret_access_key': 'own-secret'}

IMPORT = pytest.param(S3ImportStorage, 'storage-s3', id='import')
EXPORT = pytest.param(S3ExportStorage, 'export-storage-s3', id='export')

cloud = override_settings(CLOUD_INSTANCE=True, SSRF_PROTECTION_ENABLED=True, SYNC_ON_TARGET_STORAGE_CREATION=False)
self_hosted = override_settings(CLOUD_INSTANCE=False, SYNC_ON_TARGET_STORAGE_CREATION=False)

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def clean_clients_cache():
    # the cache outlives a test, so a client built in a self-hosted case would serve a cloud one
    clients_cache.clear()
    yield
    clients_cache.clear()


@pytest.fixture(params=[False, True], ids=['no-app-env-keys', 'app-env-keys'])
def app_env_keys(request, monkeypatch):
    for name, value in (('AWS_ACCESS_KEY_ID', 'app-env-key'), ('AWS_SECRET_ACCESS_KEY', 'app-env-secret')):
        if request.param:
            monkeypatch.setenv(name, value)
        else:
            monkeypatch.delenv(name, raising=False)


@pytest.fixture
def boto_session():
    """Stand-in for boto3.Session: its calls show which keys, if any, would have been used."""
    with patch('boto3.Session') as session:
        client = session.return_value.client.return_value
        client.list_objects_v2.return_value = {'KeyCount': 1}
        client.generate_presigned_url.return_value = 'https://signed.example.com/1.jpg'
        yield session


@pytest.fixture
def project(business_client) -> Project:
    return make_project({}, business_client.user, use_ml_backend=False)


@pytest.fixture
def annotation(business_client, project) -> Annotation:
    task = Task.objects.create(project=project, data={'text': 'x'})
    return Annotation.objects.create(task=task, project=project, result=[], completed_by=business_client.user)


def _url(name, action, **kwargs):
    return reverse(f'storages:api:{name}-{action}', kwargs=kwargs)


def _send(client, method, url, payload):
    return getattr(client, method)(url, data=json.dumps(payload), content_type='application/json')


def _payload(project, **extra):
    return {'project': project.id, 'title': 'S3 storage', 'bucket': BUCKET, **extra}


def _assert_keys_required(response):
    assert response.status_code == 400, response.content
    assert response.json()['validation_errors'] == {'aws_access_key_id': [OWN_KEYS_REQUIRED_MESSAGE]}


# --- create / validate / update ---


@cloud
@pytest.mark.parametrize(
    'name,action',
    [
        ('storage-s3', 'list'),
        ('storage-s3', 'validate'),
        ('storage-s3', 'list-files'),
        ('export-storage-s3', 'list'),
        ('export-storage-s3', 'validate'),
    ],
)
@pytest.mark.parametrize(
    'keys', [{}, {'aws_access_key_id': '  ', 'aws_secret_access_key': ''}], ids=['missing', 'blank']
)
def test_cloud_rejects_new_storage_without_keys(
    business_client, project, boto_session, app_env_keys, name, action, keys
):
    response = _send(business_client, 'post', _url(name, action), _payload(project, **keys))

    _assert_keys_required(response)
    boto_session.assert_not_called()
    assert not S3ImportStorage.objects.filter(project=project).exists()
    assert not S3ExportStorage.objects.filter(project=project).exists()


@override_settings(CLOUD_INSTANCE=True, SSRF_PROTECTION_ENABLED=False)
def test_cloud_rejects_storage_without_keys_when_ssrf_protection_is_off(business_client, project, boto_session):
    response = _send(business_client, 'post', _url('storage-s3', 'list'), _payload(project))

    _assert_keys_required(response)
    boto_session.assert_not_called()


@cloud
def test_cloud_rejects_storage_without_bucket_and_keys(business_client, project, boto_session):
    response = _send(
        business_client, 'post', _url('storage-s3', 'list'), {'project': project.id, 'title': 'S3 storage'}
    )

    _assert_keys_required(response)
    boto_session.assert_not_called()


@cloud
@pytest.mark.parametrize('model,name', [IMPORT, EXPORT])
def test_cloud_rejects_update_of_keyless_storage(business_client, project, boto_session, model, name):
    storage = model.objects.create(project=project, title='original', bucket=BUCKET)

    response = _send(business_client, 'patch', _url(name, 'detail', pk=storage.id), {'title': 'renamed'})

    _assert_keys_required(response)
    boto_session.assert_not_called()


@cloud
@pytest.mark.parametrize('model,name', [IMPORT, EXPORT])
def test_cloud_rejects_removing_stored_key(business_client, project, boto_session, model, name):
    storage = model.objects.create(project=project, title='original', bucket=BUCKET, **OWN_KEYS)

    response = _send(business_client, 'patch', _url(name, 'detail', pk=storage.id), {'aws_access_key_id': ''})

    _assert_keys_required(response)
    boto_session.assert_not_called()
    storage.refresh_from_db()
    assert storage.aws_access_key_id == OWN_KEYS['aws_access_key_id']


@cloud
@pytest.mark.parametrize('model,name', [IMPORT, EXPORT])
def test_cloud_accepts_storage_with_own_keys(business_client, project, boto_session, model, name):
    created = _send(business_client, 'post', _url(name, 'list'), _payload(project, **OWN_KEYS))
    assert created.status_code == 201, created.content
    storage_id = created.json()['id']

    # the API never returns the keys, so later requests come without them
    validated = _send(business_client, 'post', _url(name, 'validate'), _payload(project, id=storage_id))
    assert validated.status_code == 200, validated.content
    for method, payload in (
        ('patch', {'title': 'renamed'}),
        ('patch', {'bucket': BUCKET, 'title': 'renamed'}),
        ('put', _payload(project, title='renamed')),
    ):
        updated = _send(business_client, method, _url(name, 'detail', pk=storage_id), payload)
        assert updated.status_code == 200, updated.content

    assert model.objects.get(pk=storage_id).aws_access_key_id == OWN_KEYS['aws_access_key_id']
    assert {call.kwargs['aws_access_key_id'] for call in boto_session.call_args_list} == {'own-key-id'}


@cloud
@pytest.mark.parametrize('model,name', [IMPORT, EXPORT])
@pytest.mark.parametrize('bucket', [{}, {'bucket': ''}, {'bucket': BUCKET}], ids=['no-bucket', 'blank', 'bucket'])
@pytest.mark.parametrize('stored_keys', [OWN_KEYS, {}], ids=['stored-keys', 'stored-keyless'])
def test_cloud_create_from_saved_storage_never_saves_keyless_one(
    business_client, project, boto_session, model, name, bucket, stored_keys
):
    stored = model.objects.create(project=project, title='stored', bucket=BUCKET, **stored_keys)

    payload = {'project': project.id, 'title': 'copy', 'id': stored.id, **bucket}
    response = _send(business_client, 'post', _url(name, 'list'), payload)

    created = model.objects.filter(project=project).exclude(pk=stored.pk)
    if stored_keys:
        assert response.status_code == 201, response.content
        assert created.get().aws_access_key_id == OWN_KEYS['aws_access_key_id']
        assert created.get().aws_secret_access_key == OWN_KEYS['aws_secret_access_key']
    else:
        _assert_keys_required(response)
        assert not created.exists()
        boto_session.assert_not_called()


@cloud
@pytest.mark.parametrize('model,name', [IMPORT, EXPORT])
def test_cloud_keyless_storage_can_get_keys_or_be_deleted(business_client, project, boto_session, model, name):
    storage = model.objects.create(project=project, title='original', bucket=BUCKET)
    detail = _url(name, 'detail', pk=storage.id)

    assert _send(business_client, 'patch', detail, OWN_KEYS).status_code == 200
    storage.refresh_from_db()
    assert storage.aws_access_key_id == OWN_KEYS['aws_access_key_id']

    model.objects.filter(pk=storage.id).update(aws_access_key_id=None)
    assert business_client.delete(detail).status_code == 204


# --- storages saved without keys ---


@cloud
@pytest.mark.parametrize('model,name', [IMPORT, EXPORT])
@pytest.mark.parametrize('endpoint', [None, UNTRUSTED_ENDPOINT], ids=['aws', 'untrusted-endpoint'])
def test_cloud_sync_refuses_keyless_storage(
    business_client, project, boto_session, app_env_keys, model, name, endpoint
):
    storage = model.objects.create(project=project, title='keyless', bucket=BUCKET, s3_endpoint=endpoint)

    with patch.object(model, 'sync') as sync:
        response = business_client.post(_url(name, 'sync', pk=storage.id))

    assert response.status_code == 400, response.content
    assert response.json()['detail'] == OWN_KEYS_REQUIRED_MESSAGE
    sync.assert_not_called()
    boto_session.assert_not_called()


@cloud
@pytest.mark.parametrize('model,name', [IMPORT, EXPORT])
def test_cloud_background_sync_marks_keyless_storage_failed(annotation, project, boto_session, model, name):
    storage = model.objects.create(project=project, title='keyless', bucket=BUCKET)

    with patch('io_storages.base_models.redis_connected', return_value=False):
        storage.sync()

    storage.refresh_from_db()
    assert storage.status == model.Status.FAILED
    assert storage.meta['error_message'] == OWN_KEYS_REQUIRED_MESSAGE
    boto_session.assert_not_called()


@cloud
@pytest.mark.parametrize('presign,expected_status', [(True, 404), (False, 424)])
def test_cloud_resolve_refuses_keyless_storage(
    business_client, project, boto_session, app_env_keys, presign, expected_status
):
    S3ImportStorage.objects.create(project=project, title='keyless', bucket=BUCKET, presign=presign)
    task = Task.objects.create(project=project, data={'image': URI})

    response = business_client.get(
        reverse('storages:task-storage-data-resolve', kwargs={'task_id': task.id}),
        {'fileuri': base64.urlsafe_b64encode(URI.encode()).decode()},
    )

    assert response.status_code == expected_status
    if not presign:
        assert response.json()['detail'] == OWN_KEYS_REQUIRED_MESSAGE
    boto_session.assert_not_called()


@cloud
def test_cloud_export_refuses_keyless_storage(annotation, project, boto_session, app_env_keys):
    storage = S3ExportStorage.objects.create(project=project, title='keyless', bucket=BUCKET)

    with pytest.raises(StorageKeysRequiredError):
        storage.save_annotation(annotation)
    with pytest.raises(StorageKeysRequiredError):
        storage.delete_annotation(annotation)

    boto_session.assert_not_called()


# --- a keyless storage next to a working one ---


def _keyless_and_keyed(model, project, keyless_first, **extra):
    keys = [{}, OWN_KEYS] if keyless_first else [OWN_KEYS, {}]
    storages = [model.objects.create(project=project, title='s', bucket=BUCKET, **k, **extra) for k in keys]
    return storages if keyless_first else storages[::-1]


keyless_position = pytest.mark.parametrize('keyless_first', [True, False], ids=['keyless-first', 'keyless-last'])


@cloud
@keyless_position
def test_cloud_annotation_is_exported_past_keyless_storage(annotation, project, boto_session, keyless_first):
    keyless, keyed = _keyless_and_keyed(S3ExportStorage, project, keyless_first)

    async_export_annotation_to_s3_storages(annotation.id)

    assert list(S3ExportStorageLink.objects.values_list('storage_id', flat=True)) == [keyed.id]
    boto_session.return_value.resource.return_value.Object.return_value.put.assert_called_once()
    keyless.refresh_from_db()
    assert keyless.status == S3ExportStorage.Status.FAILED
    assert keyless.meta['error_message'] == OWN_KEYS_REQUIRED_MESSAGE
    keyed.refresh_from_db()
    assert keyed.status == S3ExportStorage.Status.INITIALIZED


@cloud
@keyless_position
@pytest.mark.parametrize('keyless_prefix', [None, 'images'])
def test_cloud_files_resolve_past_keyless_storage(project, boto_session, keyless_first, keyless_prefix):
    keyless, keyed = _keyless_and_keyed(S3ImportStorage, project, keyless_first)
    # with a prefix, the keyless storage matches the file better than the working one
    S3ImportStorage.objects.filter(pk=keyless.pk).update(prefix=keyless_prefix)
    if keyless_prefix:
        S3ImportStorage.objects.filter(pk=keyed.pk).update(prefix='tasks')
    task = Task.objects.create(project=project, data={'image': URI})

    assert resolve_import_storage_for_request(URI, task) == keyed
    for instance in (task, project):
        assert instance.resolve_storage_uri(URI)['url'] == 'https://signed.example.com/1.jpg'


# --- deleting data exported to a keyless storage ---


def _delete_annotation(client, annotation):
    return client.delete(reverse('tasks:api-annotations:annotation-detail', kwargs={'pk': annotation.id}))


def _assert_annotation_delete_refused(client, annotation, boto_session):
    response = _delete_annotation(client, annotation)

    assert response.status_code == 400, response.content
    assert response.json()['detail'] == OWN_KEYS_REQUIRED_MESSAGE
    assert Annotation.objects.filter(pk=annotation.pk).exists()
    boto_session.assert_not_called()


@cloud
def test_cloud_annotation_delete_is_refused_by_keyless_storage(business_client, annotation, project, boto_session):
    # as with any storage error, the annotation stays while its exported copy can't be deleted
    storage = S3ExportStorage.objects.create(project=project, title='keyless', bucket=BUCKET, can_delete_objects=True)
    S3ExportStorageLink.objects.create(storage=storage, annotation=annotation)

    _assert_annotation_delete_refused(business_client, annotation, boto_session)


@cloud
@keyless_position
def test_cloud_annotation_delete_is_refused_before_any_object_is_deleted(
    business_client, annotation, project, boto_session, keyless_first
):
    storages = _keyless_and_keyed(S3ExportStorage, project, keyless_first, can_delete_objects=True)
    # unsaved: a Postgres schema built from migrations still allows only one S3 export link per annotation
    links = [
        S3ExportStorageLink(storage=storage, annotation=annotation)
        for storage in sorted(storages, key=lambda storage: storage.id)
    ]

    with patch('io_storages.s3.models.S3ExportStorageLink.objects.filter') as filter_links:
        filter_links.return_value.__iter__.return_value = links
        _assert_annotation_delete_refused(business_client, annotation, boto_session)


@cloud
def test_cloud_annotation_delete_ignores_keyless_storage_that_keeps_objects(
    business_client, annotation, project, boto_session
):
    storage = S3ExportStorage.objects.create(project=project, title='keyless', bucket=BUCKET)
    S3ExportStorageLink.objects.create(storage=storage, annotation=annotation)

    assert _delete_annotation(business_client, annotation).status_code == 204
    boto_session.assert_not_called()


@cloud
@pytest.mark.parametrize('target', ['storage', 'project'])
def test_cloud_keyless_storage_and_its_project_can_be_deleted(
    business_client, annotation, project, boto_session, target
):
    storage = S3ExportStorage.objects.create(project=project, title='keyless', bucket=BUCKET, can_delete_objects=True)
    S3ExportStorageLink.objects.create(storage=storage, annotation=annotation)
    url = {
        'storage': _url('export-storage-s3', 'detail', pk=storage.id),
        'project': reverse('projects:api:project-detail', kwargs={'pk': project.id}),
    }[target]

    assert business_client.delete(url).status_code == 204

    assert not S3ExportStorage.objects.filter(pk=storage.pk).exists()
    if target == 'storage':
        # removing the storage is the way to unblock the annotation
        assert _delete_annotation(business_client, annotation).status_code == 204
    boto_session.assert_not_called()


# --- self-hosted ---


@self_hosted
@pytest.mark.parametrize('model,name', [IMPORT, EXPORT])
def test_self_hosted_keeps_using_operator_credentials(
    business_client, project, boto_session, monkeypatch, model, name
):
    monkeypatch.setenv('AWS_ACCESS_KEY_ID', 'operator-env-key')
    monkeypatch.setenv('AWS_SECRET_ACCESS_KEY', 'operator-env-secret')

    created = _send(business_client, 'post', _url(name, 'list'), _payload(project))
    assert created.status_code == 201, created.content
    with patch.object(model, 'sync') as sync:
        synced = business_client.post(_url(name, 'sync', pk=created.json()['id']))

    assert synced.status_code == 200, synced.content
    sync.assert_called_once()
    assert {call.kwargs['aws_access_key_id'] for call in boto_session.call_args_list} == {'operator-env-key'}


# --- streamer delegation ---


@pytest.mark.parametrize(
    'cloud_instance,streamer_type,expected',
    [(False, 's3', True), (True, 's3', None), (False, 's3s', None), (False, 'azure', None)],
)
def test_delegation_allows_ambient_credentials_only_for_self_hosted_s3(cloud_instance, streamer_type, expected):
    storage = MagicMock(id=42)
    with override_settings(CLOUD_INSTANCE=cloud_instance):
        response = ResolveStorageUriAPIMixin().delegate_to_streamer(
            MagicMock(), URI, MagicMock(), storage, streamer_type
        )

    assert json.loads(response.content).get('allow_ambient_credentials') is expected
