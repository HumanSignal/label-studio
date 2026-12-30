import json
import logging
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
from urllib.parse import urlsplit

import pytest
import requests
import requests_mock
from django.conf import settings
from django.test import override_settings
from django.urls import reverse
from projects.models import Project
from webhooks.models import Webhook, WebhookAction
from webhooks.utils import (
    MAX_WEBHOOK_REDIRECTS,
    _is_same_webhook_origin,
    emit_webhooks,
    emit_webhooks_for_instance,
    run_webhook,
    run_webhook_sync,
)


@pytest.fixture
def organization_webhook(configured_project):
    organization = configured_project.organization
    uri = 'http://127.0.0.1:8000/api/organization/'
    return Webhook.objects.create(
        organization=organization,
        project=None,
        url=uri,
    )


@pytest.fixture
def project_webhook(configured_project):
    organization = configured_project.organization
    uri = 'http://127.0.0.1:8000/api/project/'
    return Webhook.objects.create(
        organization=organization,
        project=configured_project,
        url=uri,
    )


@pytest.fixture
def ml_start_training_webhook(configured_project):
    organization = configured_project.organization
    uri = 'http://0.0.0.0:9090/webhook'
    return Webhook.objects.create(
        organization=organization,
        project=configured_project,
        url=uri,
    )


@pytest.mark.django_db
def test_run_webhook(setup_project_dialog, organization_webhook):
    webhook = organization_webhook
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        run_webhook(organization_webhook, WebhookAction.PROJECT_CREATED, {'data': 'test'})

    request_history = m.request_history
    assert len(request_history) == 1
    assert request_history[0].method == 'POST'
    assert request_history[0].url == organization_webhook.url
    TestCase().assertDictEqual(request_history[0].json(), {'action': WebhookAction.PROJECT_CREATED, 'data': 'test'})


@pytest.mark.django_db
def test_emit_webhooks(setup_project_dialog, organization_webhook):
    webhook = organization_webhook
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        emit_webhooks(webhook.organization, webhook.project, WebhookAction.PROJECT_CREATED, {'data': 'test'})

    request_history = m.request_history
    assert len(request_history) == 1
    assert request_history[0].method == 'POST'
    assert request_history[0].url == webhook.url
    TestCase().assertDictEqual(request_history[0].json(), {'action': WebhookAction.PROJECT_CREATED, 'data': 'test'})


@pytest.mark.django_db
def test_emit_webhooks_for_instance(setup_project_dialog, organization_webhook):
    webhook = organization_webhook
    project_title = 'Projects 1'
    project = Project.objects.create(title=project_title)
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        emit_webhooks_for_instance(
            webhook.organization, webhook.project, WebhookAction.PROJECT_CREATED, instance=project
        )
    assert len(m.request_history) == 1
    assert m.request_history[0].method == 'POST'
    data = m.request_history[0].json()
    assert 'action' in data
    assert 'project' in data
    assert project_title == data['project']['title']


@pytest.mark.django_db
def test_exception_catch(organization_webhook):
    webhook = organization_webhook
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url, exc=requests.exceptions.ConnectTimeout)
        result = run_webhook(webhook, WebhookAction.PROJECT_CREATED)
    assert result is None


# PROJECT CREATE/UPDATE/DELETE API
@pytest.mark.django_db
def test_webhooks_for_projects(configured_project, business_client, organization_webhook):
    webhook = organization_webhook

    # create/update/delete project through API
    # PROJECT_CREATED
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        response = business_client.post(reverse('projects:api:project-list'))

    assert response.status_code == 201
    assert len(list(filter(lambda x: x.url == webhook.url, m.request_history))) == 1

    r = list(filter(lambda x: x.url == webhook.url, m.request_history))[0]
    assert r.json()['action'] == WebhookAction.PROJECT_CREATED

    project_id = response.json()['id']
    # PROJECT_UPDATED
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        response = business_client.patch(
            reverse('projects:api:project-detail', kwargs={'pk': project_id}),
            data=json.dumps({'title': 'Test title'}),
            content_type='application/json',
        )

    assert response.status_code == 200
    assert len(list(filter(lambda x: x.url == webhook.url, m.request_history))) == 1

    r = list(filter(lambda x: x.url == webhook.url, m.request_history))[0]
    assert r.json()['action'] == WebhookAction.PROJECT_UPDATED
    assert r.json()['project']['title'] == 'Test title'

    # PROJECT_DELETED
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        response = business_client.delete(
            reverse('projects:api:project-detail', kwargs={'pk': project_id}),
        )
    assert response.status_code == 204
    assert len(list(filter(lambda x: x.url == organization_webhook.url, m.request_history))) == 1

    r = list(filter(lambda x: x.url == organization_webhook.url, m.request_history))[0]
    assert r.json()['action'] == WebhookAction.PROJECT_DELETED
    assert r.json()['project']['id'] == project_id


# TASK CREATE/DELETE API
# WE DON'T SUPPORT UPDATE FOR TASK
@pytest.mark.django_db
def test_webhooks_for_tasks(configured_project, business_client, organization_webhook):
    webhook = organization_webhook
    # CREATE
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        response = business_client.post(
            reverse('tasks:api:task-list'),
            data=json.dumps(
                {
                    'project': configured_project.id,
                    'data': {'meta_info': 'meta info A', 'text': 'text A'},
                }
            ),
            content_type='application/json',
        )
    assert response.status_code == 201
    assert len(list(filter(lambda x: x.url == webhook.url, m.request_history))) == 1

    r = list(filter(lambda x: x.url == webhook.url, m.request_history))[0]
    assert r.json()['action'] == WebhookAction.TASKS_CREATED
    assert 'tasks' in r.json()
    assert 'project' in r.json()

    # DELETE
    task_id = response.json()['id']
    url = webhook.url
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', url)
        response = business_client.delete(reverse('tasks:api:task-detail', kwargs={'pk': task_id}))

    assert response.status_code == 204
    assert len(list(filter(lambda x: x.url == webhook.url, m.request_history))) == 1

    r = list(filter(lambda x: x.url == webhook.url, m.request_history))[0]
    assert r.json()['action'] == WebhookAction.TASKS_DELETED
    assert 'tasks' in r.json()
    assert 'project' in r.json()


# TASK CREATE on IMPORT
@pytest.mark.django_db
def test_webhooks_for_tasks_import(configured_project, business_client, organization_webhook):
    from django.core.files.uploadedfile import SimpleUploadedFile

    webhook = organization_webhook

    IMPORT_CSV = Path(__file__).parent.parent / 'test_suites' / 'samples' / 'test_5.csv'

    with open(IMPORT_CSV, 'rb') as file_:
        data = SimpleUploadedFile('test_5.csv', file_.read(), content_type='multipart/form-data')
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        response = business_client.post(
            f'/api/projects/{configured_project.id}/import',
            data={'csv_1': data},
            format='multipart',
        )
    assert response.status_code == 201
    assert response.json()['task_count'] == 3

    assert len(list(filter(lambda x: x.url == webhook.url, m.request_history))) == 1

    r = list(filter(lambda x: x.url == webhook.url, m.request_history))[0]
    assert r.json()['action'] == WebhookAction.TASKS_CREATED
    assert 'tasks' in r.json()
    assert 'project' in r.json()
    assert len(r.json()['tasks']) == response.json()['task_count'] == 3


# ANNOTATION CREATE/UPDATE/DELETE
@pytest.mark.django_db
def test_webhooks_for_annotation(configured_project, business_client, organization_webhook):
    webhook = organization_webhook
    task = configured_project.tasks.all().first()
    # CREATE
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        response = business_client.post(
            f'/api/tasks/{task.id}/annotations?project={configured_project.id}',
            data=json.dumps(
                {
                    'result': [
                        {
                            'value': {'choices': ['class_A']},
                            'id': 'nJS76J03pi',
                            'from_name': 'text_class',
                            'to_name': 'text',
                            'type': 'choices',
                            'origin': 'manual',
                        }
                    ],
                    'draft_id': 0,
                    'parent_prediction': None,
                    'parent_annotation': None,
                    'project': configured_project.id,
                }
            ),
            content_type='application/json',
        )

    assert response.status_code == 201
    assert len(list(filter(lambda x: x.url == webhook.url, m.request_history))) == 1

    r = list(filter(lambda x: x.url == webhook.url, m.request_history))[0]
    assert r.json()['action'] == WebhookAction.ANNOTATION_CREATED
    annotation_id = response.json()['id']

    # UPDATE POST
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        response = business_client.put(
            f'/api/annotations/{annotation_id}?project={configured_project.id}&taskId={task.id}',
            data=json.dumps(
                {
                    'result': [],
                }
            ),
            content_type='application/json',
        )
        assert response.status_code == 200

        response = business_client.patch(
            f'/api/annotations/{annotation_id}?project={configured_project.id}&taskId={task.id}',
            data=json.dumps(
                {
                    'result': [
                        {
                            'value': {'choices': ['class_B']},
                            'id': 'nJS76J03pi',
                            'from_name': 'text_class',
                            'to_name': 'text',
                            'type': 'choices',
                            'origin': 'manual',
                        }
                    ],
                }
            ),
            content_type='application/json',
        )
        assert response.status_code == 200

    assert len(list(filter(lambda x: x.url == webhook.url, m.request_history))) == 2

    for r in list(filter(lambda x: x.url == webhook.url, m.request_history)):
        assert r.json()['action'] == WebhookAction.ANNOTATION_UPDATED

        assert 'task' in r.json()
        assert 'annotation' in r.json()
        assert 'project' in r.json()

    # DELETE
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        response = business_client.delete(
            f'/api/annotations/{annotation_id}',
            content_type='application/json',
        )
    assert response.status_code == 204
    assert len(list(filter(lambda x: x.url == webhook.url, m.request_history))) == 1

    r = list(filter(lambda x: x.url == webhook.url, m.request_history))[0]
    assert r.json()['action'] == WebhookAction.ANNOTATIONS_DELETED
    assert 'annotations' in r.json()
    assert annotation_id == r.json()['annotations'][0]['id']


@pytest.mark.django_db
def test_webhooks_for_annotation_convert_to_draft(configured_project, business_client, organization_webhook):
    webhook = organization_webhook
    task = configured_project.tasks.all().first()
    response = business_client.post(
        f'/api/tasks/{task.id}/annotations?project={configured_project.id}',
        data=json.dumps({'result': [{'value': {'choices': ['class_A']}}]}),
        content_type='application/json',
    )
    assert response.status_code == 201
    annotation_id = response.json()['id']

    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        response = business_client.post(
            f'/api/annotations/{annotation_id}/convert-to-draft',
            content_type='application/json',
        )
    assert response.status_code == 201
    assert len(list(filter(lambda x: x.url == webhook.url, m.request_history))) == 1

    r = list(filter(lambda x: x.url == webhook.url, m.request_history))[0]
    assert r.json()['action'] == WebhookAction.ANNOTATIONS_DELETED
    assert annotation_id == r.json()['annotations'][0]['id']


# ACTION: DELETE ANNOTATIONS
@pytest.mark.django_db
def test_webhooks_for_action_delete_tasks_annotations(configured_project, business_client, organization_webhook):
    webhook = organization_webhook

    # create annotations for tasks
    for task in configured_project.tasks.all():
        response = business_client.post(
            f'/api/tasks/{task.id}/annotations?project={configured_project.id}',
            data=json.dumps({'result': [{'value': {'choices': ['class_B']}}]}),
            content_type='application/json',
        )
        assert response.status_code == 201

    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        response = business_client.post(
            f'/api/dm/actions?id=delete_tasks_annotations&project={configured_project.id}',
            data=json.dumps(
                {
                    'project': str(configured_project.id),
                    'selectedItems': {'all': True},
                }
            ),
            content_type='application/json',
        )

    assert response.status_code == 200
    assert len(list(filter(lambda x: x.url == webhook.url, m.request_history))) == 1

    r = list(filter(lambda x: x.url == webhook.url, m.request_history))[0]
    assert r.json()['action'] == WebhookAction.ANNOTATIONS_DELETED


# ACTION: DELETE TASKS
@pytest.mark.django_db
def test_webhooks_for_action_delete_tasks(configured_project, business_client, organization_webhook):
    webhook = organization_webhook
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        response = business_client.post(
            f'/api/dm/actions?id=delete_tasks&project={configured_project.id}',
            data=json.dumps(
                {
                    'project': str(configured_project.id),
                    'selectedItems': {'all': True},
                }
            ),
            content_type='application/json',
        )
    assert response.status_code == 200
    assert len(list(filter(lambda x: x.url == webhook.url, m.request_history))) == 1

    r = list(filter(lambda x: x.url == webhook.url, m.request_history))[0]
    assert r.json()['action'] == WebhookAction.TASKS_DELETED


# CREATE TASKS FROM STORAGES
@pytest.mark.django_db
def test_webhooks_for_tasks_from_storages(configured_project, business_client, organization_webhook):
    webhook = organization_webhook
    # CREATE
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        add_url = '/api/storages/s3'
        payload = {
            'bucket': 'pytest-s3-images',
            'project': configured_project.id,
            'title': 'Testing S3 storage (bucket from conftest.py)',
            'use_blob_urls': True,
            'presign_ttl': 3600,
        }
        add_response = business_client.post(add_url, data=json.dumps(payload), content_type='application/json')
        storage_pk = add_response.json()['id']

        # Sync S3 Storage
        sync_url = f'/api/storages/s3/{storage_pk}/sync'
        business_client.post(sync_url)
    # assert response.status_code == 201
    assert len(list(filter(lambda x: x.url == webhook.url, m.request_history))) == 1

    r = list(filter(lambda x: x.url == webhook.url, m.request_history))[0]
    assert r.json()['action'] == WebhookAction.TASKS_CREATED
    assert 'tasks' in r.json()
    assert 'project' in r.json()


@pytest.mark.django_db
def test_start_training_webhook(setup_project_dialog, ml_start_training_webhook, business_client):
    """
    1. Setup: The test uses the project_webhook fixture, which assumes that a webhook
    is already configured for the project.
    2. Mocking the POST Request: The requests_mock.Mocker is used to mock
    the POST request to the webhook URL. This is where you expect the START_TRAINING action to be sent.
    3. Making the Request: The test makes a POST request to the /api/ml/{id}/train endpoint.

    Assertions:
        - The response status code is checked to ensure the request was successful.
        - It verifies that exactly one request was made to the webhook URL.
        - It checks that the request method was POST.
        - The request URL and the JSON payload are validated against expected values.
    """
    from ml.models import MLBackend

    webhook = ml_start_training_webhook
    project = webhook.project
    ml = MLBackend.objects.create(project=project, url='http://0.0.0.0:9090')

    # Mock the POST request to the ML backend train endpoint
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)
        response = business_client.post(
            f'/api/ml/{ml.id}/train',
            data=json.dumps({'action': 'START_TRAINING'}),
            content_type='application/json',
        )

    assert response.status_code == 200
    request_history = m.request_history
    assert len(request_history) == 1
    assert request_history[0].method == 'POST'
    assert request_history[0].url == webhook.url
    assert 'project' in request_history[0].json()
    assert request_history[0].json()['action'] == 'START_TRAINING'


@pytest.mark.django_db
def test_webhook_batching(configured_project, organization_webhook):
    """Test that webhooks for a collection are sent in batches of WEBHOOK_BATCH_SIZE."""
    from django.conf import settings
    from tasks.models import Task
    from webhooks.utils import emit_webhooks_for_instance_sync

    webhook = organization_webhook
    project = configured_project

    # Create multiple tasks to test batching
    tasks = []
    for i in range(250):  # Create more than WEBHOOK_BATCH_SIZE
        task = Task.objects.create(data={'text': f'Test task {i}'}, project=project)
        tasks.append(task)

    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url)

        # Set batch size to 100 for testing
        original_batch_size = getattr(settings, 'WEBHOOK_BATCH_SIZE', 100)
        settings.WEBHOOK_BATCH_SIZE = 100

        try:
            emit_webhooks_for_instance_sync(
                webhook.organization, webhook.project, WebhookAction.TASKS_CREATED, instance=tasks
            )

            # Should have 3 requests (250 tasks / 100 batch size = 3 batches)
            webhook_requests = list(filter(lambda x: x.url == webhook.url, m.request_history))
            assert len(webhook_requests) == 3

            # Check first batch has 100 tasks
            first_batch = webhook_requests[0].json()
            assert 'tasks' in first_batch
            assert len(first_batch['tasks']) == 100

            # Check second batch has 100 tasks
            second_batch = webhook_requests[1].json()
            assert len(second_batch['tasks']) == 100

            # Check third batch has 50 tasks (remaining)
            third_batch = webhook_requests[2].json()
            assert len(third_batch['tasks']) == 50

        finally:
            settings.WEBHOOK_BATCH_SIZE = original_batch_size


@pytest.mark.django_db
def test_webhook_batching_task_deleted_between_batches(configured_project, organization_webhook):
    """Deleting a task while a batch is delivered must not drop other tasks from later batches."""
    from tasks.models import Task
    from webhooks.utils import emit_webhooks_for_instance_sync

    webhook = organization_webhook
    project = configured_project
    task_ids = [Task.objects.create(data={'text': f'Test task {i}'}, project=project).id for i in range(250)]
    deleted_ids = []

    def delete_one_task(request, context):
        if not deleted_ids:
            deleted_ids.append(request.json()['tasks'][0]['id'])
            Task.objects.filter(id=deleted_ids[0]).delete()
        return {}

    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url, json=delete_one_task)
        with override_settings(WEBHOOK_BATCH_SIZE=100):
            emit_webhooks_for_instance_sync(
                webhook.organization, webhook.project, WebhookAction.TASKS_CREATED, instance=task_ids
            )

        webhook_requests = list(filter(lambda x: x.url == webhook.url, m.request_history))
        sent_ids = [t['id'] for r in webhook_requests for t in r.json()['tasks']]

    assert len(sent_ids) == len(set(sent_ids))
    assert set(task_ids) - set(deleted_ids) <= set(sent_ids)


@pytest.mark.django_db
def test_auto_disable_increments_on_connection_error(organization_webhook):
    webhook = organization_webhook
    assert webhook.consecutive_failures == 0
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url, exc=requests.exceptions.ConnectTimeout)
        run_webhook(webhook, WebhookAction.PROJECT_CREATED)
    webhook.refresh_from_db()
    assert webhook.consecutive_failures == 1
    assert webhook.is_active is True


@pytest.mark.django_db
def test_auto_disable_non_2xx_counts_and_2xx_resets(organization_webhook):
    webhook = organization_webhook
    # a 500 response is a failure and increments the counter
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url, status_code=500)
        run_webhook(webhook, WebhookAction.PROJECT_CREATED)
    webhook.refresh_from_db()
    assert webhook.consecutive_failures == 1

    # a subsequent 2xx response resets the counter
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url, status_code=200)
        run_webhook(webhook, WebhookAction.PROJECT_CREATED)
    webhook.refresh_from_db()
    assert webhook.consecutive_failures == 0
    assert webhook.is_active is True


@pytest.mark.django_db
def test_2xx_resets_counter_with_stale_instance(organization_webhook):
    webhook = organization_webhook
    assert webhook.consecutive_failures == 0
    # a parallel delivery failed after this instance was loaded
    Webhook.objects.filter(pk=webhook.pk).update(consecutive_failures=1)

    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url, status_code=200)
        run_webhook(webhook, WebhookAction.PROJECT_CREATED)
    webhook.refresh_from_db()
    assert webhook.consecutive_failures == 0


@pytest.mark.django_db
@override_settings(WEBHOOK_MAX_CONSECUTIVE_FAILURES=3)
def test_auto_disable_at_threshold(organization_webhook):
    webhook = organization_webhook
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url, status_code=500)
        for _ in range(3):
            run_webhook(webhook, WebhookAction.PROJECT_CREATED)
    webhook.refresh_from_db()
    assert webhook.consecutive_failures == 3
    assert webhook.is_active is False


@pytest.mark.django_db
@override_settings(WEBHOOK_MAX_CONSECUTIVE_FAILURES=3)
def test_success_midstreak_prevents_disable(organization_webhook):
    webhook = organization_webhook
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url, status_code=500)
        run_webhook(webhook, WebhookAction.PROJECT_CREATED)
        run_webhook(webhook, WebhookAction.PROJECT_CREATED)
    webhook.refresh_from_db()
    assert webhook.consecutive_failures == 2

    # a success resets the streak so the next failure doesn't cross the threshold
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url, status_code=200)
        run_webhook(webhook, WebhookAction.PROJECT_CREATED)
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url, status_code=500)
        run_webhook(webhook, WebhookAction.PROJECT_CREATED)
    webhook.refresh_from_db()
    assert webhook.consecutive_failures == 1
    assert webhook.is_active is True


@pytest.mark.django_db
@override_settings(WEBHOOK_MAX_CONSECUTIVE_FAILURES=0)
def test_auto_disable_kill_switch(organization_webhook):
    webhook = organization_webhook
    with requests_mock.Mocker(real_http=True) as m:
        m.register_uri('POST', webhook.url, status_code=500)
        for _ in range(5):
            run_webhook(webhook, WebhookAction.PROJECT_CREATED)
    webhook.refresh_from_db()
    assert webhook.consecutive_failures == 0
    assert webhook.is_active is True


@pytest.mark.django_db
def test_reenable_resets_failure_counter(configured_project, business_client, organization_webhook):
    webhook = organization_webhook
    Webhook.objects.filter(pk=webhook.pk).update(consecutive_failures=50, is_active=False)

    response = business_client.patch(
        f'/api/webhooks/{webhook.pk}/',
        data=json.dumps({'is_active': True}),
        content_type='application/json',
    )
    assert response.status_code == 200
    webhook.refresh_from_db()
    assert webhook.is_active is True
    assert webhook.consecutive_failures == 0


@pytest.mark.django_db
def test_url_change_resets_failure_counter(configured_project, business_client, organization_webhook):
    webhook = organization_webhook
    Webhook.objects.filter(pk=webhook.pk).update(consecutive_failures=10)

    response = business_client.patch(
        f'/api/webhooks/{webhook.pk}/',
        data=json.dumps({'url': 'http://127.0.0.1:8000/api/organization/new/'}),
        content_type='application/json',
    )
    assert response.status_code == 200
    webhook.refresh_from_db()
    assert webhook.consecutive_failures == 0


@pytest.mark.django_db
@override_settings(SSRF_PROTECTION_ENABLED=True)
def test_webhook_api_rejects_local_url_when_ssrf_enabled(configured_project, business_client):
    payload = {
        'project': configured_project.id,
        'url': 'http://127.0.0.1:9000/webhook',
        'send_payload': True,
        'send_for_all_actions': True,
        'headers': {},
        'is_active': True,
        'actions': [WebhookAction.PROJECT_UPDATED],
    }

    response = business_client.post('/api/webhooks/', data=json.dumps(payload), content_type='application/json')
    assert response.status_code in (400, 403)


class _RecordingReceiver:
    """Loopback receiver that records requests and answers with the configured status and Location per path."""

    def __init__(self, routes=None):
        self.routes = routes or {}
        self.cookies = {}
        self.requests = []
        receiver = self

        class Handler(BaseHTTPRequestHandler):
            def _handle(self):
                body = self.rfile.read(int(self.headers.get('Content-Length') or 0))
                receiver.requests.append((self.command, self.path, self.headers, body))
                status, location = receiver.routes.get(self.path, (200, None))
                self.send_response(status)
                if location:
                    self.send_header('Location', location)
                if self.path in receiver.cookies:
                    self.send_header('Set-Cookie', receiver.cookies[self.path])
                self.send_header('Content-Length', '0')
                self.end_headers()

            do_GET = do_POST = _handle

            def log_message(self, *args):
                pass

        self.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.port = self.server.server_address[1]
        self.url = f'http://127.0.0.1:{self.port}'
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()


@pytest.fixture
def receivers():
    started = []

    def start(routes=None):
        started.append(_RecordingReceiver(routes))
        return started[-1]

    yield start
    for receiver in started:
        receiver.close()


# Loopback must stay reachable for the receivers, so ban a subnet they never use.
_loopback_allowed = override_settings(
    SSRF_PROTECTION_ENABLED=True, USE_DEFAULT_BANNED_SUBNETS=False, USER_ADDITIONAL_BANNED_SUBNETS=['10.0.0.0/8']
)


def _deliver(webhook, url):
    webhook.url = url
    webhook.headers = {'X-Custom': 'custom-value', 'Authorization': 'Bearer token-value'}
    webhook.save()
    response = run_webhook_sync(webhook, WebhookAction.PROJECT_UPDATED, {'data': 'payload-value'})
    webhook.refresh_from_db()
    return response


@pytest.mark.django_db
@_loopback_allowed
@pytest.mark.parametrize('ssrf_protection', [True, False])
@pytest.mark.parametrize('status', [301, 302, 303, 307, 308])
def test_redirect_to_another_origin_is_a_failed_delivery(organization_webhook, receivers, status, ssrf_protection):
    other = receivers()
    configured = receivers({'/hook': (status, f'{other.url}/other')})

    with override_settings(SSRF_PROTECTION_ENABLED=ssrf_protection):
        response = _deliver(organization_webhook, f'{configured.url}/hook')

    assert len(configured.requests) == 1
    assert other.requests == []
    assert response.status_code == status
    assert organization_webhook.consecutive_failures == 1


@pytest.mark.django_db
@_loopback_allowed
def test_redirect_to_another_hostname_is_not_followed(organization_webhook, receivers):
    receiver = receivers()
    receiver.routes['/hook'] = (307, f'http://localhost:{receiver.port}/other')

    response = _deliver(organization_webhook, f'{receiver.url}/hook')

    assert response.status_code == 307
    assert [path for _, path, _, _ in receiver.requests] == ['/hook']
    assert organization_webhook.consecutive_failures == 1


@pytest.mark.django_db
@_loopback_allowed
@pytest.mark.parametrize('ssrf_protection', [True, False])
@pytest.mark.parametrize('status', [307, 308])
def test_redirect_within_the_origin_keeps_headers_and_payload(
    organization_webhook, receivers, status, ssrf_protection
):
    receiver = receivers({'/hook': (status, '/hook/')})

    with override_settings(SSRF_PROTECTION_ENABLED=ssrf_protection):
        response = _deliver(organization_webhook, f'{receiver.url}/hook')

    assert response.status_code == 200
    method, path, headers, body = receiver.requests[1]
    assert (method, path) == ('POST', '/hook/')
    assert headers.get_all('X-Custom') == ['custom-value']
    assert headers.get_all('Authorization') == ['Bearer token-value']
    assert headers.get_all('Content-Type') == ['application/json']
    assert json.loads(body) == {'action': WebhookAction.PROJECT_UPDATED, 'data': 'payload-value'}
    assert organization_webhook.consecutive_failures == 0


@pytest.mark.django_db
@_loopback_allowed
@pytest.mark.parametrize('status', [301, 302, 303])
def test_redirect_within_the_origin_that_changes_the_method_sends_no_payload(organization_webhook, receivers, status):
    receiver = receivers({'/hook': (status, '/done')})

    _deliver(organization_webhook, f'{receiver.url}/hook')

    method, path, headers, body = receiver.requests[1]
    assert (method, path, body) == ('GET', '/done', b'')
    assert headers['X-Custom'] == 'custom-value'
    assert organization_webhook.consecutive_failures == 0


@pytest.mark.django_db
@_loopback_allowed
def test_redirect_chain_stops_where_it_leaves_the_origin(organization_webhook, receivers):
    configured = receivers()
    other = receivers({'/other': (307, f'{configured.url}/back')})
    configured.routes.update({'/hook': (307, '/next'), '/next': (307, f'{other.url}/other')})

    response = _deliver(organization_webhook, f'{configured.url}/hook')

    assert [path for _, path, _, _ in configured.requests] == ['/hook', '/next']
    assert other.requests == []
    assert response.status_code == 307
    assert organization_webhook.consecutive_failures == 1


@pytest.mark.django_db
@_loopback_allowed
def test_redirect_chain_within_the_origin_keeps_cookies(organization_webhook, receivers):
    receiver = receivers({'/hook': (307, '/next'), '/next': (308, '/next/')})
    receiver.cookies['/hook'] = 'session=abc; Path=/'

    _deliver(organization_webhook, f'{receiver.url}/hook')

    received = [(path, headers['Cookie']) for _, path, headers, _ in receiver.requests]
    assert received == [('/hook', None), ('/next', 'session=abc'), ('/next/', 'session=abc')]


@pytest.mark.django_db
@_loopback_allowed
def test_redirect_loop_within_the_origin_ends_as_a_failed_delivery(organization_webhook, receivers):
    receiver = receivers({'/hook': (307, '/hook')})

    response = _deliver(organization_webhook, f'{receiver.url}/hook')

    assert len(receiver.requests) == 1 + MAX_WEBHOOK_REDIRECTS
    assert response.status_code == 307
    assert organization_webhook.consecutive_failures == 1


@pytest.mark.django_db
@_loopback_allowed
def test_unfollowed_redirect_is_logged_without_url_headers_or_payload(organization_webhook, receivers, caplog):
    configured = receivers({'/hook': (307, 'http://other.example/path?key=query-value')})

    with caplog.at_level(logging.WARNING):
        _deliver(organization_webhook, f'{configured.url}/hook')

    messages = [r.getMessage() for r in caplog.records if 'redirect' in r.getMessage()]
    assert len(messages) == 1
    assert f'Webhook {organization_webhook.pk} ' in messages[0]
    assert '307' in messages[0]
    for value in ('other.example', 'query-value', 'custom-value', 'token-value', 'payload-value'):
        assert value not in caplog.text


@pytest.mark.parametrize(
    'url, expected',
    [
        ('https://hooks.example.com/other', True),
        ('https://HOOKS.example.com/hook', True),
        ('HTTPS://hooks.example.com:443/hook', True),
        ('https://user@hooks.example.com/hook', True),
        ('https://hooks.example.com:8443/hook', False),
        ('https://hooks.example.com:0/hook', False),
        ('http://hooks.example.com/hook', False),
        ('https://www.hooks.example.com/hook', False),
        ('https://hooks.example.com.other.example/hook', False),
        ('https://hooks.example.com@other.example/hook', False),
        ('https://other.example\\@hooks.example.com/hook', False),
        ('https://other.example/https://hooks.example.com/', False),
        ('https://hooks.example.com:port/hook', False),
        ('ftp://hooks.example.com/hook', False),
        ('', False),
    ],
)
def test_same_webhook_origin(url, expected):
    assert _is_same_webhook_origin('https://hooks.example.com/hook', url) is expected


@pytest.mark.parametrize(
    'configured, url, expected',
    [
        ('http://hooks.example.com/hook', 'https://hooks.example.com/hook', True),
        ('http://hooks.example.com:80/hook', 'https://hooks.example.com:443/hook', True),
        ('http://hooks.example.com/hook', 'https://other.example/hook', False),
        ('http://hooks.example.com/hook', 'https://hooks.example.com:8443/hook', False),
        ('http://hooks.example.com:8080/hook', 'https://hooks.example.com/hook', False),
        ('http://[::1]:8080/hook', 'http://[::1]:8080/other', True),
        ('http://[::1]:8080/hook', 'http://[::1]:8081/other', False),
    ],
)
def test_same_webhook_origin_https_upgrade_and_ports(configured, url, expected):
    assert _is_same_webhook_origin(configured, url) is expected


@pytest.mark.django_db
@override_settings(SSRF_PROTECTION_ENABLED=False)
def test_redirect_from_http_to_https_on_the_same_host_is_followed(organization_webhook):
    with requests_mock.Mocker() as m, patch('core.utils.io.validate_url_for_ssrf'):
        m.post(
            'http://hooks.example.com/hook', status_code=308, headers={'Location': 'https://hooks.example.com/hook'}
        )
        m.post('https://hooks.example.com/hook', status_code=200)
        _deliver(organization_webhook, 'http://hooks.example.com/hook')

    assert [r.url for r in m.request_history] == ['http://hooks.example.com/hook', 'https://hooks.example.com/hook']
    assert m.request_history[1].headers['X-Custom'] == 'custom-value'
    assert m.request_history[1].json()['data'] == 'payload-value'
    assert m.request_history[1].timeout == settings.WEBHOOK_TIMEOUT
    assert organization_webhook.consecutive_failures == 0


@pytest.mark.django_db
@override_settings(SSRF_PROTECTION_ENABLED=False)
def test_redirect_back_to_the_configured_scheme_is_followed(organization_webhook):
    with requests_mock.Mocker() as m, patch('core.utils.io.validate_url_for_ssrf'):
        m.post('http://hooks.example.com/hook', status_code=307, headers={'Location': 'https://hooks.example.com/a'})
        m.post('https://hooks.example.com/a', status_code=307, headers={'Location': 'http://hooks.example.com/b'})
        m.post('http://hooks.example.com/b', status_code=200)
        _deliver(organization_webhook, 'http://hooks.example.com/hook')

    assert [(r.scheme, r.path) for r in m.request_history] == [('http', '/hook'), ('https', '/a'), ('http', '/b')]
    assert m.request_history[2].headers['X-Custom'] == 'custom-value'
    assert 'Authorization' not in m.request_history[2].headers
    assert organization_webhook.consecutive_failures == 0


@pytest.mark.django_db
@override_settings(SSRF_PROTECTION_ENABLED=True, USE_DEFAULT_BANNED_SUBNETS=True)
def test_followed_redirect_is_checked_against_reserved_addresses(organization_webhook, caplog):
    """The address of a followed redirect is validated again, even though the host did not change."""
    with requests_mock.Mocker() as m, patch('core.utils.io.socket.gethostbyname') as lookup:
        lookup.side_effect = lambda host: '10.11.12.13' if m.request_history else '93.184.216.34'
        m.post('http://hooks.example.com/hook', status_code=307, headers={'Location': '/next'})
        m.post('http://hooks.example.com/next', status_code=200)
        response = _deliver(organization_webhook, 'http://hooks.example.com/hook')

    assert [r.path for r in m.request_history] == ['/hook']
    assert response is None
    assert 'reserved network address' in caplog.text
    assert organization_webhook.consecutive_failures == 1


@pytest.mark.django_db
@_loopback_allowed
@pytest.mark.parametrize('location', ['http://127.0.0.1:port/next', 'http://127.0.0.1:99999/next', 'http://[::1/next'])
def test_malformed_redirect_is_a_failed_delivery(organization_webhook, receivers, location):
    receiver = receivers({'/hook': (307, location)})

    response = _deliver(organization_webhook, f'{receiver.url}/hook')

    assert response is None or response.status_code == 307

    assert len(receiver.requests) == 1
    assert organization_webhook.consecutive_failures == 1


@pytest.mark.parametrize(
    'location',
    [
        '/next',
        '//hooks.example.com/next',
        '//other.example/next',
        'https://HOOKS.example.com:443/next',
        'https://hooks.example.com@other.example/next',
        'https://other.example\\@hooks.example.com/next',
        'https://hooks.example.com\\@other.example/next',
        'https://hooks.example.com%2f@other.example/next',
        'https://other.example#@hooks.example.com/next',
        'https:\\\\other.example/next',
        'https:///other.example/next',
        'https://hooks.example.com:0443/next',
    ],
)
def test_same_webhook_origin_matches_the_address_that_is_contacted(location):
    configured = 'https://hooks.example.com/hook'
    with requests_mock.Mocker() as m:
        m.post(configured, status_code=307, headers={'Location': location})
        next_url = requests.post(configured, allow_redirects=False).next.url

    contacted = urlsplit(requests.Request('POST', next_url).prepare().url)
    is_configured = (contacted.scheme, contacted.hostname, contacted.port or 443) == (
        'https',
        'hooks.example.com',
        443,
    )
    assert _is_same_webhook_origin(configured, next_url) is is_configured
