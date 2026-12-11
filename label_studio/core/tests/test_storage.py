"""Verify django-storages S3 backends disable botocore 1.36+ flexible checksums for custom endpoints."""

import pytest
from botocore.awsrequest import AWSResponse
from botocore.config import Config
from core.storage import CustomS3Boto3Storage, S3CompatibleBoto3Storage
from storages.backends.s3boto3 import S3Boto3Storage


class _EmptyBody:
    def stream(self, **kwargs):
        yield b''


@pytest.mark.parametrize('storage_cls', [CustomS3Boto3Storage, S3CompatibleBoto3Storage])
def test_s3_compatible_storage_disables_flexible_checksums_for_custom_endpoint(storage_cls):
    """Custom endpoint S3 file storage sets when_required and avoids aws-chunked CRC32 trailers on PutObject."""
    storage = storage_cls(
        bucket_name='test-bucket',
        access_key='storage-key',
        secret_key='storage-secret',
        region_name='us-east-1',
        endpoint_url='https://93.184.216.34:9000',
    )

    assert isinstance(storage, S3Boto3Storage)
    assert storage.config.request_checksum_calculation == 'when_required'
    assert storage.config.response_checksum_validation == 'when_required'

    sent = {}

    def capture(request, **kwargs):
        sent.update({k.lower(): v.decode() if isinstance(v, bytes) else v for k, v in request.headers.items()})
        return AWSResponse(request.url, 200, {}, _EmptyBody())

    client = storage.connection.meta.client
    client.meta.events.register_last('before-send', capture)
    client.put_object(Bucket='test-bucket', Key='upload.json', Body=b'{"ok":true}')

    assert sent.get('x-amz-sdk-checksum-algorithm') is None
    assert sent.get('x-amz-trailer') is None
    assert sent.get('content-encoding') != 'aws-chunked'
    assert not sent['x-amz-content-sha256'].startswith('STREAMING-')


@pytest.mark.parametrize('storage_cls', [CustomS3Boto3Storage, S3CompatibleBoto3Storage])
def test_s3_storage_keeps_sdk_checksum_defaults_for_aws_endpoint(storage_cls):
    """Default AWS S3 file storage (no custom endpoint_url) keeps botocore's default checksum settings."""
    storage = storage_cls(
        bucket_name='test-bucket',
        access_key='storage-key',
        secret_key='storage-secret',
        region_name='us-east-1',
        endpoint_url=None,
    )

    assert storage.config.request_checksum_calculation is None
    assert storage.config.response_checksum_validation is None


def test_s3_compatible_storage_preserves_signature_addressing_and_subclass_config():
    """Merging checksum defaults preserves signature_version/addressing_style and subclass Config overrides."""
    storage = CustomS3Boto3Storage(
        bucket_name='test-bucket',
        access_key='storage-key',
        secret_key='storage-secret',
        region_name='us-east-1',
        endpoint_url='https://93.184.216.34:9000',
        signature_version='s3v4',
        addressing_style='virtual',
    )
    assert storage.config.signature_version == 's3v4'
    assert storage.config.s3 == {'addressing_style': 'virtual'}
    assert storage.config.request_checksum_calculation == 'when_required'
    assert storage.config.response_checksum_validation == 'when_required'

    class ExplicitChecksumStorage(CustomS3Boto3Storage):
        config = Config(signature_version='s3v4', request_checksum_calculation='when_supported')

    overridden = ExplicitChecksumStorage(
        bucket_name='test-bucket',
        access_key='storage-key',
        secret_key='storage-secret',
        region_name='us-east-1',
        endpoint_url='https://93.184.216.34:9000',
    )
    assert overridden.config.signature_version == 's3v4'
    assert overridden.config.request_checksum_calculation == 'when_supported'
    assert overridden.config.response_checksum_validation == 'when_required'
