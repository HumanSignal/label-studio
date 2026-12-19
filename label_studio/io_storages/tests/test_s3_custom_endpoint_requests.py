"""What an S3 client sends to a custom (S3-compatible) endpoint.

A request to a third-party gateway must carry the storage's own credentials (never an app env
session token paired with storage keys) and disable botocore 1.36+ default flexible checksums
that many S3-compatible gateways reject on writes (FIT-3941).
"""

import pytest
from botocore.awsrequest import AWSResponse
from django.test import override_settings
from io_storages.s3.utils import get_client_and_resource

# Public IP literal: passes the SSRF checks without a DNS lookup; no request leaves the process.
# HTTPS exercises botocore's streaming aws-chunked CRC32 trailer path when flexible checksums are active.
CUSTOM_ENDPOINT = 'https://93.184.216.34:9000'


class _EmptyBody:
    def stream(self, **kwargs):
        yield b''


@pytest.fixture
def s3_env(monkeypatch):
    monkeypatch.setenv('AWS_MAX_ATTEMPTS', '1')
    for name in ('AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN', 'AWS_PROFILE', 'S3_ENDPOINT'):
        monkeypatch.delenv(name, raising=False)


def send_head_bucket(client):
    """Call HeadBucket without network and return (url, headers) of the signed request."""
    captured = {}

    def capture(request, **kwargs):
        captured['url'] = request.url
        captured['headers'] = {
            k.lower(): v.decode() if isinstance(v, bytes) else v for k, v in request.headers.items()
        }
        return AWSResponse(request.url, 200, {}, _EmptyBody())

    client.meta.events.register_last('before-send', capture)
    client.head_bucket(Bucket='pytest-s3-images')
    return captured['url'], captured['headers']


def send_put_object(client):
    """Call PutObject without network and return the signed request headers."""
    sent = {}

    def capture(request, **kwargs):
        sent.update({k.lower(): v.decode() if isinstance(v, bytes) else v for k, v in request.headers.items()})
        return AWSResponse(request.url, 200, {}, _EmptyBody())

    client.meta.events.register_last('before-send', capture)
    client.put_object(Bucket='pytest-s3-images', Key='task.json', Body=b'{"text":"hi"}')
    return sent


@override_settings(SSRF_PROTECTION_ENABLED=True, CLOUD_INSTANCE=True)
@pytest.mark.parametrize('s3_endpoint', [CUSTOM_ENDPOINT, None], ids=['custom-endpoint', 'aws'])
def test_storage_keys_are_never_paired_with_env_session_token(s3_env, monkeypatch, s3_endpoint):
    """A storage's own access key must never inherit AWS_SESSION_TOKEN from the app environment."""
    monkeypatch.setenv('AWS_SESSION_TOKEN', 'platform-session-token')

    client, resource = get_client_and_resource('storage-key-id', 'storage-secret', None, 'us-east-1', s3_endpoint)

    for s3_client in (client, resource.meta.client):
        _, headers = send_head_bucket(s3_client)
        assert 'x-amz-security-token' not in headers
        assert 'Credential=storage-key-id/' in headers['authorization']


@override_settings(SSRF_PROTECTION_ENABLED=True, CLOUD_INSTANCE=True)
def test_storage_session_token_is_sent_with_storage_keys(s3_env, monkeypatch):
    """An explicit storage session token is sent rather than the app env session token."""
    monkeypatch.setenv('AWS_SESSION_TOKEN', 'platform-session-token')

    client, _ = get_client_and_resource('storage-key-id', 'storage-secret', 'storage-token', 'us-east-1', None)

    _, headers = send_head_bucket(client)
    assert headers['x-amz-security-token'] == 'storage-token'


@override_settings(SSRF_PROTECTION_ENABLED=True, CLOUD_INSTANCE=False)
def test_operator_env_credentials_keep_their_session_token(s3_env, monkeypatch):
    """Self-hosted: blank storage keys use the operator's env credentials as a set, token included."""
    monkeypatch.setenv('AWS_ACCESS_KEY_ID', 'operator-key-id')
    monkeypatch.setenv('AWS_SECRET_ACCESS_KEY', 'operator-secret')
    monkeypatch.setenv('AWS_SESSION_TOKEN', 'operator-session-token')

    client, _ = get_client_and_resource(None, None, None, 'us-east-1', CUSTOM_ENDPOINT)

    _, headers = send_head_bucket(client)
    assert headers['x-amz-security-token'] == 'operator-session-token'
    assert 'Credential=operator-key-id/' in headers['authorization']


@override_settings(SSRF_PROTECTION_ENABLED=True, CLOUD_INSTANCE=True)
@pytest.mark.parametrize('s3_endpoint', [CUSTOM_ENDPOINT, None], ids=['custom-endpoint', 'aws'])
@pytest.mark.parametrize('blank_token', ['', None], ids=['empty-string', 'none'])
def test_presigned_url_has_no_token_param_for_a_blank_storage_token(s3_env, s3_endpoint, blank_token):
    """Blank aws_session_token ('') normalizes to None so presigned URLs omit X-Amz-Security-Token."""
    from io_storages.s3.utils import resolve_s3_url

    client, _ = get_client_and_resource('storage-key-id', 'storage-secret', blank_token, 'us-east-1', s3_endpoint)

    url = resolve_s3_url('s3://bucket/image.png', client, presign=True)

    assert 'X-Amz-Security-Token' not in url


@override_settings(SSRF_PROTECTION_ENABLED=True, CLOUD_INSTANCE=True)
def test_custom_endpoint_put_object_skips_flexible_checksums(s3_env):
    """User-supplied custom endpoints disable botocore 1.36+ aws-chunked CRC32 trailers on PutObject."""
    client, resource = get_client_and_resource('storage-key-id', 'storage-secret', None, 'us-east-1', CUSTOM_ENDPOINT)

    for s3_client in (client, resource.meta.client):
        headers = send_put_object(s3_client)
        assert headers.get('x-amz-sdk-checksum-algorithm') is None
        assert headers.get('x-amz-trailer') is None
        assert headers.get('content-encoding') != 'aws-chunked'
        assert not headers['x-amz-content-sha256'].startswith('STREAMING-')
        assert (s3_client.meta.config.s3 or {}).get('addressing_style') is None


@override_settings(SSRF_PROTECTION_ENABLED=True, CLOUD_INSTANCE=False)
def test_env_s3_endpoint_put_object_skips_flexible_checksums(s3_env, monkeypatch):
    """Self-hosted S3_ENDPOINT env var also disables botocore 1.36+ flexible checksums on PutObject."""
    monkeypatch.setenv('S3_ENDPOINT', CUSTOM_ENDPOINT)

    client, resource = get_client_and_resource('storage-key-id', 'storage-secret', None, 'us-east-1', None)

    for s3_client in (client, resource.meta.client):
        headers = send_put_object(s3_client)
        assert headers.get('x-amz-sdk-checksum-algorithm') is None
        assert headers.get('x-amz-trailer') is None
        assert headers.get('content-encoding') != 'aws-chunked'
        assert not headers['x-amz-content-sha256'].startswith('STREAMING-')


@override_settings(SSRF_PROTECTION_ENABLED=False, CLOUD_INSTANCE=False)
def test_custom_endpoint_keeps_auto_addressing_style(s3_env):
    """Leaving addressing_style at botocore's default (auto) uses path-style for custom gateways without breaking s3-accelerate."""
    custom_client, _ = get_client_and_resource(
        'storage-key-id', 'storage-secret', None, 'us-east-1', f'{CUSTOM_ENDPOINT}/storage/v1/s3'
    )
    custom_url, _ = send_head_bucket(custom_client)
    assert custom_url == f'{CUSTOM_ENDPOINT}/storage/v1/s3/pytest-s3-images'

    accelerate_client, _ = get_client_and_resource(
        'storage-key-id', 'storage-secret', None, 'us-east-1', 'https://s3-accelerate.amazonaws.com'
    )
    accelerate_url, _ = send_head_bucket(accelerate_client)
    assert accelerate_url == 'https://pytest-s3-images.s3-accelerate.amazonaws.com/'


@override_settings(SSRF_PROTECTION_ENABLED=True, CLOUD_INSTANCE=True)
def test_aws_put_object_keeps_flexible_checksums(s3_env):
    """AWS's own default S3 endpoint keeps botocore's default CRC32 flexible checksums."""
    client, _ = get_client_and_resource('storage-key-id', 'storage-secret', None, 'us-east-1', None)

    headers = send_put_object(client)

    assert headers.get('x-amz-sdk-checksum-algorithm') == 'CRC32'
    assert 'x-amz-checksum-crc32' in (headers.get('x-amz-trailer') or '')
