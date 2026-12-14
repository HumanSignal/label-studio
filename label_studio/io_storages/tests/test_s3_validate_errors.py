"""S3 Check Connection must return HTTP 400 validation errors, not a 500 Runtime error modal.

For untrusted custom endpoints, ``catch_and_reraise_from_none`` masks ClientError as S3StorageError.
That must still become a ValidationError in the serializer (FIT-3941). Trusted domains (including
supabase.co) keep the underlying ClientError so the serializer can map 403 to the credentials message.
"""

from unittest.mock import MagicMock, patch

import pytest
from botocore.exceptions import ClientError
from django.test import override_settings
from io_storages.s3.models import S3ImportStorage
from io_storages.s3.serializers import S3ImportStorageSerializer
from io_storages.s3.utils import S3StorageError
from rest_framework.exceptions import ValidationError

SUPABASE_ENDPOINT = 'https://iwbqsvavpjrxmctzjfzt.storage.supabase.co/storage/v1/s3'


def _client_error(code='InvalidAccessKeyId', status=403, message='The AWS Access Key Id you provided does not exist'):
    return ClientError(
        {'Error': {'Code': code, 'Message': message}, 'ResponseMetadata': {'HTTPStatusCode': status}},
        'HeadBucket',
    )


@pytest.mark.django_db
@override_settings(S3_TRUSTED_STORAGE_DOMAINS=['amazonaws.com'], SSRF_PROTECTION_ENABLED=True, CLOUD_INSTANCE=True)
def test_untrusted_endpoint_masked_error_becomes_validation_error(project_id):
    serializer = S3ImportStorageSerializer(
        data={
            'project': project_id,
            'bucket': 'ls-test',
            'region_name': 'us-east-1',
            's3_endpoint': SUPABASE_ENDPOINT,
            'aws_access_key_id': 'access-key',
            'aws_secret_access_key': 'secret-key',
        }
    )
    masked = S3StorageError(
        'Debugging info is not available for s3 endpoints on domain: supabase.co. '
        'Please contact your Label Studio devops team if you require detailed error reporting for this domain.'
    )

    with patch.object(S3ImportStorage, 'validate_connection', side_effect=masked):
        with pytest.raises(ValidationError) as excinfo:
            serializer.is_valid(raise_exception=True)

    assert 'Debugging info is not available for s3 endpoints on domain: supabase.co' in str(excinfo.value)


@pytest.mark.django_db
@override_settings(
    S3_TRUSTED_STORAGE_DOMAINS=['amazonaws.com', 'supabase.co'],
    SSRF_PROTECTION_ENABLED=True,
    CLOUD_INSTANCE=True,
)
def test_trusted_supabase_endpoint_maps_403_to_credentials_validation_error(project_id):
    serializer = S3ImportStorageSerializer(
        data={
            'project': project_id,
            'bucket': 'ls-test',
            'region_name': 'us-east-1',
            's3_endpoint': SUPABASE_ENDPOINT,
            'aws_access_key_id': 'access-key',
            'aws_secret_access_key': 'secret-key',
        }
    )

    with patch.object(S3ImportStorage, 'validate_connection', side_effect=_client_error()):
        with pytest.raises(ValidationError) as excinfo:
            serializer.is_valid(raise_exception=True)

    assert 'Cannot connect to S3 ls-test with specified AWS credentials' in str(excinfo.value)


@pytest.mark.django_db
@override_settings(
    S3_TRUSTED_STORAGE_DOMAINS=['amazonaws.com', 'supabase.co'],
    SSRF_PROTECTION_ENABLED=True,
    CLOUD_INSTANCE=True,
)
@pytest.mark.parametrize(
    'code,status',
    [
        ('PermanentRedirect', 301),
        ('InvalidArgument', 400),
    ],
)
def test_non_403_404_client_error_raises_validation_error_with_code(project_id, code, status):
    """Non-403/404 ClientErrors fail validation with the S3 error code instead of passing or blaming credentials."""
    serializer = S3ImportStorageSerializer(
        data={
            'project': project_id,
            'bucket': 'ls-test',
            'region_name': 'us-east-1',
            's3_endpoint': SUPABASE_ENDPOINT,
            'aws_access_key_id': 'access-key',
            'aws_secret_access_key': 'secret-key',
        }
    )

    with patch.object(S3ImportStorage, 'validate_connection', side_effect=_client_error(code=code, status=status)):
        with pytest.raises(ValidationError) as excinfo:
            serializer.is_valid(raise_exception=True)

    message = str(excinfo.value)
    assert f'Cannot connect to S3 ls-test: {code}' in message
    assert 'with specified AWS credentials' not in message


@override_settings(S3_TRUSTED_STORAGE_DOMAINS=['amazonaws.com', 'supabase.co'], SSRF_PROTECTION_ENABLED=True)
def test_catch_and_reraise_keeps_client_error_for_supabase():
    storage = S3ImportStorage(
        bucket='ls-test',
        s3_endpoint=SUPABASE_ENDPOINT,
        aws_access_key_id='access-key',
        aws_secret_access_key='secret-key',
        region_name='us-east-1',
    )
    mock_client = MagicMock()
    mock_client.head_bucket.side_effect = _client_error()

    with pytest.raises(ClientError) as excinfo:
        storage.validate_connection(client=mock_client)

    assert excinfo.value.response['Error']['Code'] == 'InvalidAccessKeyId'


@override_settings(S3_TRUSTED_STORAGE_DOMAINS=['amazonaws.com'], SSRF_PROTECTION_ENABLED=True)
def test_catch_and_reraise_masks_client_error_when_supabase_not_trusted():
    storage = S3ImportStorage(
        bucket='ls-test',
        s3_endpoint=SUPABASE_ENDPOINT,
        aws_access_key_id='access-key',
        aws_secret_access_key='secret-key',
        region_name='us-east-1',
    )
    mock_client = MagicMock()
    mock_client.head_bucket.side_effect = _client_error()

    with pytest.raises(S3StorageError) as excinfo:
        storage.validate_connection(client=mock_client)

    assert 'Debugging info is not available for s3 endpoints on domain: supabase.co' in str(excinfo.value)


@pytest.mark.parametrize(
    'field,raw,expected',
    [
        ('aws_access_key_id', '  access-key\n', 'access-key'),
        ('aws_secret_access_key', '\tsecret-key  ', 'secret-key'),
        ('aws_session_token', '  token  ', 'token'),
        ('aws_session_token', '   ', ''),
    ],
)
def test_credential_fields_strip_pasted_whitespace(field, raw, expected):
    serializer = S3ImportStorageSerializer()
    validator = getattr(serializer, f'validate_{field}')
    assert validator(raw) == expected
