"""Storage objects served through the resolve endpoints are sandboxed when a browser would run them.

In proxy mode (presign=False) the task and project resolve endpoints return the object bytes from
the app origin. Types a browser renders as a document (HTML, SVG, XML) get an empty
Content-Security-Policy sandbox, the same policy uploaded files get, so they render with an opaque
origin and no scripts. Media types the labeling editor loads inline (images, audio, video, PDF) keep
their usual headers.
"""

import base64
import io

import pytest
from django.urls import reverse
from io_storages.models import S3ImportStorage
from projects.models import Project
from tasks.models import Task

pytestmark = pytest.mark.django_db

BUCKET = 'sandbox-bucket'


class _Body(io.BytesIO):
    def iter_chunks(self, chunk_size=1024):
        while chunk := self.read(chunk_size):
            yield chunk


def _b64(uri):
    return base64.urlsafe_b64encode(uri.encode()).decode()


@pytest.fixture
def project(business_client, project_id):
    return Project.objects.get(pk=project_id)


@pytest.fixture
def storage(project):
    return S3ImportStorage.objects.create(project=project, bucket=BUCKET, presign=False)


def _stream_with_type(content_type):
    def get_bytes_stream(self, uri, range_header=None):
        return _Body(b'<html><body>object</body></html>'), content_type, {'StatusCode': 200}

    return get_bytes_stream


def _task_resolve(client, project, key):
    uri = f's3://{BUCKET}/{key}'
    task = Task.objects.create(project=project, data={'value': uri})
    url = reverse('storages:task-storage-data-resolve', kwargs={'task_id': task.id})
    return client.get(url, {'fileuri': _b64(uri)})


def _project_resolve(client, project, key):
    uri = f's3://{BUCKET}/{key}'
    url = reverse('storages:project-storage-data-resolve', kwargs={'project_id': project.id})
    return client.get(url, {'fileuri': _b64(uri)})


# (object key, content type the storage reports, expected Content-Security-Policy)
CASES = [
    ('page.html', 'text/html', 'sandbox'),
    ('page.html', 'text/html; charset=utf-8', 'sandbox'),
    ('drawing.svg', 'image/svg+xml', 'sandbox'),
    ('doc.xhtml', 'application/xhtml+xml', 'sandbox'),
    ('doc.xml', 'text/xml', 'sandbox'),
    ('doc.xml', 'application/xml', 'sandbox'),
    ('feed.rss', 'application/rss+xml', 'sandbox'),
    # The storage reports a generic type, so the type is guessed from the key.
    ('page.html', 'binary/octet-stream', 'sandbox'),
    ('drawing.svg', 'application/octet-stream', 'sandbox'),
    # The type the storage reports wins over the key's extension.
    ('photo.jpg', 'text/html', 'sandbox'),
    # A list of types (the browser uses the last valid one) or any type not known to be inline-safe.
    ('photo.jpg', 'text/plain, text/html', 'sandbox'),
    ('photo.jpg', 'text/plain; charset=utf-8, text/html', 'sandbox'),
    ('photo.jpg', 'text/plain; a=1, image/svg+xml', 'sandbox'),
    ('photo.jpg', 'text/html,', 'sandbox'),
    ('photo.jpg', 'text/html, invalid', 'sandbox'),
    ('photo.jpg', 'image/jpeg, text/html', 'sandbox'),
    ('photo.jpg', 'text/xsl', 'sandbox'),
    ('photo.jpg', 'TEXT/XSL', 'sandbox'),
    ('photo.jpg', 'text/javascript', 'sandbox'),
    # Media the editor loads inline is left as is.
    ('photo.jpg', 'image/jpeg', None),
    ('photo.png', 'image/png', None),
    ('clip.mp4', 'video/mp4', None),
    ('sound.wav', 'audio/wav', None),
    ('doc.pdf', 'application/pdf', None),
    ('notes.txt', 'text/plain', None),
    ('tasks.json', 'application/json', None),
]


@pytest.mark.parametrize('key,content_type,expected_csp', CASES)
def test_task_resolve_proxy_sandboxes_document_types(
    business_client, project, storage, monkeypatch, key, content_type, expected_csp
):
    monkeypatch.setattr(S3ImportStorage, 'get_bytes_stream', _stream_with_type(content_type))

    response = _task_resolve(business_client, project, key)

    assert response.status_code == 200
    assert response.get('Content-Security-Policy') == expected_csp


@pytest.mark.parametrize(
    'key,content_type,expected_csp',
    [
        ('page.html', 'text/html', 'sandbox'),
        ('drawing.svg', 'image/svg+xml', 'sandbox'),
        ('photo.jpg', 'text/plain, text/html', 'sandbox'),
        ('photo.jpg', 'text/plain; a=1, image/svg+xml', 'sandbox'),
        ('photo.jpg', 'text/xsl', 'sandbox'),
        ('photo.jpg', 'image/jpeg', None),
    ],
)
def test_project_resolve_proxy_sandboxes_document_types(
    business_client, project, storage, monkeypatch, key, content_type, expected_csp
):
    monkeypatch.setattr(S3ImportStorage, 'get_bytes_stream', _stream_with_type(content_type))

    response = _project_resolve(business_client, project, key)

    assert response.status_code == 200
    assert response.get('Content-Security-Policy') == expected_csp


def test_image_keeps_its_headers(business_client, project, storage, monkeypatch):
    monkeypatch.setattr(S3ImportStorage, 'get_bytes_stream', _stream_with_type('image/png'))

    response = _task_resolve(business_client, project, 'photo.png')

    assert response.status_code == 200
    assert response['Content-Type'] == 'image/png'
    assert response['Accept-Ranges'] == 'bytes'
    assert 'Content-Disposition' not in response
