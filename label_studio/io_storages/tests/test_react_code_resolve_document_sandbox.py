"""Files served by the ReactCode resolve endpoint are sandboxed when a browser would render them as a document.

The endpoint serves project uploads from the application origin, so an uploaded HTML, SVG or XML
file opened directly would run its scripts with the viewer's session. Such responses carry
Content-Security-Policy: sandbox, the same policy the upload download endpoint already applies,
so they render with an opaque origin and no scripts. Other types (images, audio, video, JSON)
keep their headers so ReactCode interfaces load them as before.
"""

import base64
import json

import pytest
from data_import.models import FileUpload
from django.core.files.uploadedfile import SimpleUploadedFile
from django.http import StreamingHttpResponse
from io_storages.react_code_proxy import ReactCodeResolveView
from tests.conftest import project_choices
from tests.utils import make_project

pytestmark = pytest.mark.django_db

MARKUP = b'<html><body><script>document.title = "marker"</script></body></html>'


@pytest.fixture
def project(business_client):
    return make_project(project_choices(), business_client.user, use_ml_backend=False)


def _import_file(client, project, filename, content):
    response = client.post(
        f'/api/projects/{project.id}/import',
        {filename: SimpleUploadedFile(filename, content)},
        format='multipart',
    )
    assert response.status_code == 201, response.content
    return FileUpload.objects.filter(project=project).latest('id')


def _mint_token(client, project):
    response = client.post(
        '/api/react-code/token/',
        data=json.dumps({'project_id': project.id}),
        content_type='application/json',
    )
    assert response.status_code == 200, response.content
    return response.json()['token']


def _resolve(client, token, fileuri):
    encoded = base64.urlsafe_b64encode(fileuri.encode()).decode()
    return client.get(f'/api/react-code/resolve/{token}/', {'fileuri': encoded})


@pytest.mark.parametrize(
    'filename,content,expected_type',
    [
        ('page.html', MARKUP, 'text/html'),
        ('page.htm', MARKUP, 'text/html'),
        ('drawing.svg', b'<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>', 'image/svg+xml'),
        ('doc.xml', b'<?xml version="1.0"?><root/>', 'application/xml'),
    ],
)
def test_uploaded_document_is_served_sandboxed(business_client, project, filename, content, expected_type):
    upload = _import_file(business_client, project, filename, content)
    token = _mint_token(business_client, project)

    response = _resolve(business_client, token, '/data/' + upload.file.name)

    assert response.status_code == 200
    assert response['Content-Type'].startswith(expected_type)
    assert response['Content-Security-Policy'] == 'sandbox'
    assert b''.join(response.streaming_content) == content


def test_stored_xhtml_is_served_sandboxed(business_client, project):
    """XHTML is not an import format, but a stored upload with that extension is still a document."""
    upload = FileUpload.objects.create(
        user=business_client.user, project=project, file=SimpleUploadedFile('doc.xhtml', MARKUP)
    )
    token = _mint_token(business_client, project)

    response = _resolve(business_client, token, '/data/' + upload.file.name)

    assert response.status_code == 200
    assert response['Content-Type'] == 'application/xhtml+xml'
    assert response['Content-Security-Policy'] == 'sandbox'


@pytest.mark.parametrize(
    'filename,content,expected_type',
    [
        ('photo.jpg', b'\xff\xd8\xff\xe0', 'image/jpeg'),
        ('clip.mp3', b'ID3', 'audio/mpeg'),
        ('data.json', b'[{"text": "hello"}]', 'application/json'),
    ],
)
def test_uploaded_media_keeps_its_headers(business_client, project, filename, content, expected_type):
    upload = FileUpload.objects.create(
        user=business_client.user, project=project, file=SimpleUploadedFile(filename, content)
    )
    token = _mint_token(business_client, project)

    response = _resolve(business_client, token, '/data/' + upload.file.name)

    assert response.status_code == 200
    assert response['Content-Type'] == expected_type
    assert 'Content-Security-Policy' not in response
    assert response['Access-Control-Allow-Origin'] == '*'


@pytest.mark.parametrize(
    'content_type,expected_csp',
    [
        ('text/html; charset=utf-8', 'sandbox'),
        ('image/svg+xml', 'sandbox'),
        ('application/rss+xml', 'sandbox'),
        ('text/plain, text/html', 'sandbox'),
        ('text/plain; a=1, image/svg+xml', 'sandbox'),
        ('text/html,', 'sandbox'),
        ('text/xsl', 'sandbox'),
        ('image/png', None),
    ],
)
def test_storage_resolve_response_is_sandboxed(business_client, project, monkeypatch, content_type, expected_csp):
    """Storage URIs go through the shared resolve path; the ReactCode endpoint sandboxes what it returns."""

    def fake_resolve(self, request, fileuri, project):
        return StreamingHttpResponse(iter([b'<html></html>']), content_type=content_type)

    monkeypatch.setattr(ReactCodeResolveView, 'resolve', fake_resolve)
    token = _mint_token(business_client, project)

    response = _resolve(business_client, token, 's3://bucket/page.html')

    assert response.status_code == 200
    assert response.get('Content-Security-Policy') == expected_csp
    assert response['Access-Control-Allow-Origin'] == '*'
