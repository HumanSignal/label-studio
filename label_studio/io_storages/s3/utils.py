"""This file and its contents are licensed under the Apache License 2.0. Please see the included NOTICE for copyright information and LICENSE for a copy of the license."""

import base64
import fnmatch
import functools
import importlib.metadata
import logging
import mimetypes
import re
from urllib.parse import urlparse

import boto3
from botocore.awsrequest import (
    AWSHTTPConnection,
    AWSHTTPConnectionPool,
    AWSHTTPSConnection,
    AWSHTTPSConnectionPool,
)
from botocore.exceptions import ClientError
from core.utils.exceptions import StorageKeysRequiredError
from core.utils.io import _SsrfGuardedConnectionMixin, validate_url_for_ssrf
from core.utils.params import get_env
from django.conf import settings
from tldextract import TLDExtract

logger = logging.getLogger(__name__)


OWN_KEYS_REQUIRED_MESSAGE = 'An S3 storage requires its own access key ID and secret access key.'


@functools.lru_cache(maxsize=1)
def _get_user_agent_extra():
    try:
        version = importlib.metadata.version('label-studio')
    except importlib.metadata.PackageNotFoundError:
        version = 'dev'
    return f'label-studio/{version}'


def storage_needs_own_keys():
    # On a cloud instance the app's credentials (AWS_* env, instance role, IRSA) belong to the platform, not to the
    # user, so a user's storage must never run with them. Self-hosted operators own both, and may keep the keys in env
    # or use an instance role with blank storage fields.
    return getattr(settings, 'CLOUD_INSTANCE', False)


def custom_endpoint_needs_own_keys():
    return settings.SSRF_PROTECTION_ENABLED and storage_needs_own_keys()


def get_client_and_resource(
    aws_access_key_id=None, aws_secret_access_key=None, aws_session_token=None, region_name=None, s3_endpoint=None
):
    if not aws_access_key_id:
        if storage_needs_own_keys():
            raise StorageKeysRequiredError(OWN_KEYS_REQUIRED_MESSAGE)
        # A session token is issued for one key, so the app's env token goes only with the app's env key, never with
        # the storage's own key (that breaks auth and would send a platform credential to a custom endpoint).
        aws_access_key_id = get_env('AWS_ACCESS_KEY_ID')
        aws_secret_access_key = aws_secret_access_key or get_env('AWS_SECRET_ACCESS_KEY')
        aws_session_token = aws_session_token or get_env('AWS_SESSION_TOKEN')
    # Storage forms save a blank token as "": boto3 must get None, or presigned URLs carry an empty
    # X-Amz-Security-Token that S3 rejects (signed requests skip a falsy token; presigning only skips None).
    aws_session_token = aws_session_token or None
    logger.debug(
        'Create boto3 session: access key id set=%s, session token set=%s, custom endpoint=%s',
        bool(aws_access_key_id),
        bool(aws_session_token),
        bool(s3_endpoint),
    )
    session = boto3.Session(
        aws_access_key_id=aws_access_key_id,
        aws_secret_access_key=aws_secret_access_key,
        aws_session_token=aws_session_token,
    )
    return create_s3_client_and_resource(session, region_name, s3_endpoint)


class _SsrfGuardedAWSHTTPConnection(_SsrfGuardedConnectionMixin, AWSHTTPConnection):
    pass


class _SsrfGuardedAWSHTTPSConnection(_SsrfGuardedConnectionMixin, AWSHTTPSConnection):
    pass


class _SsrfGuardedAWSHTTPConnectionPool(AWSHTTPConnectionPool):
    ConnectionCls = _SsrfGuardedAWSHTTPConnection


class _SsrfGuardedAWSHTTPSConnectionPool(AWSHTTPSConnectionPool):
    ConnectionCls = _SsrfGuardedAWSHTTPSConnection


_SSRF_GUARDED_AWS_POOL_CLASSES = {
    'http': _SsrfGuardedAWSHTTPConnectionPool,
    'https': _SsrfGuardedAWSHTTPSConnectionPool,
}


def _guard_client_connections(client):
    # botocore resolves the endpoint host on every new connection, so a check at save time can be rebound
    http_session = client._endpoint.http_session
    http_session._pool_classes_by_scheme = _SSRF_GUARDED_AWS_POOL_CLASSES
    http_session._manager.pool_classes_by_scheme = _SSRF_GUARDED_AWS_POOL_CLASSES


def _s3_client_config(endpoint_url=None):
    """Build botocore Config for S3.

    Custom (S3-compatible) endpoints disable default flexible checksums: botocore 1.36+
    defaults to ``when_supported``, which sends aws-chunked CRC32 trailers on writes that
    many gateways (Supabase, MinIO, Wasabi, R2, …) reject or mishandle. AWS's own endpoint
    keeps the SDK defaults. Addressing style stays at botocore's default (``auto``), which
    already uses path-style for custom endpoints without breaking endpoints that require
    virtual-hosted style.
    """
    if endpoint_url:
        return boto3.session.Config(
            signature_version='s3v4',
            request_checksum_calculation='when_required',
            response_checksum_validation='when_required',
            user_agent_extra=_get_user_agent_extra(),
        )
    return boto3.session.Config(signature_version='s3v4', user_agent_extra=_get_user_agent_extra())


def create_s3_client_and_resource(session, region_name=None, s3_endpoint=None):
    """Create the S3 client and resource from a boto3 session.

    A user-supplied s3_endpoint is checked for SSRF on every connection; the operator's
    S3_ENDPOINT env fallback is trusted and may point to an internal host.
    """
    client_kwargs = {'region_name': region_name or get_env('S3_region') or 'us-east-1'}
    endpoint_url = s3_endpoint or get_env('S3_ENDPOINT')
    if endpoint_url:
        client_kwargs['endpoint_url'] = endpoint_url

    guard_connections = bool(s3_endpoint) and settings.SSRF_PROTECTION_ENABLED
    if guard_connections:
        # storages saved before the serializer check or with SSRF protection off were never validated
        validate_url_for_ssrf(s3_endpoint, block_local_urls=True)

    config = _s3_client_config(endpoint_url)
    client = session.client('s3', config=config, **client_kwargs)
    resource = session.resource('s3', config=config, **client_kwargs)
    if guard_connections:
        _guard_client_connections(client)
        _guard_client_connections(resource.meta.client)
    return client, resource


def resolve_s3_url(url, client, presign=True, expires_in=3600):
    r = urlparse(url, allow_fragments=False)
    bucket_name = r.netloc
    key = r.path.lstrip('/')

    # Return blob as base64 encoded string if presigned urls are disabled
    if not presign:
        object = client.get_object(Bucket=bucket_name, Key=key)
        content_type = object['ResponseMetadata']['HTTPHeaders']['content-type']
        object_b64 = 'data:' + content_type + ';base64,' + base64.b64encode(object['Body'].read()).decode('utf-8')
        return object_b64

    # Otherwise try to generate presigned url
    try:
        params = {'Bucket': bucket_name, 'Key': key}

        # Override response Content-Type based on file extension so that S3 returns
        # the correct MIME type even if the object was uploaded without one.
        # Without this, S3 may return binary/octet-stream which causes browsers
        # to download files instead of displaying them inline (e.g. images, audio, video).
        content_type, _ = mimetypes.guess_type(key)
        if content_type:
            params['ResponseContentType'] = content_type

        presigned_url = client.generate_presigned_url(ClientMethod='get_object', Params=params, ExpiresIn=expires_in)
    except ClientError as exc:
        logger.warning(f"Can't generate presigned URL. Reason: {exc}")
        return url
    else:
        logger.debug('Presigned URL {presigned_url} generated for {url}'.format(presigned_url=presigned_url, url=url))
        return presigned_url


class AWS(object):
    @classmethod
    def get_blob_metadata(
        cls,
        url: str,
        bucket_name: str,
        client=None,
        aws_access_key_id=None,
        aws_secret_access_key=None,
        aws_session_token=None,
        region_name=None,
        s3_endpoint=None,
    ):
        """
        Get blob metadata by url
        :param url: Object key
        :param bucket_name: AWS bucket name
        :param client: AWS client for batch processing
        :param account_key: Azure account key
        :return: Object metadata dict("name": "value")
        """
        if client is None:
            client, _ = get_client_and_resource(
                aws_access_key_id=aws_access_key_id,
                aws_secret_access_key=aws_secret_access_key,
                aws_session_token=aws_session_token,
                region_name=region_name,
                s3_endpoint=s3_endpoint,
            )
        object = client.get_object(Bucket=bucket_name, Key=url)
        metadata = dict(object)
        # remove unused fields
        metadata.pop('Body', None)
        metadata.pop('ResponseMetadata', None)
        return metadata

    @classmethod
    def validate_pattern(cls, storage, pattern, glob_pattern=True):
        """
        Validate pattern against S3 Storage
        :param storage: S3 Storage instance
        :param pattern: Pattern to validate
        :param glob_pattern: If True, pattern is a glob pattern, otherwise it is a regex pattern
        :return: Message if pattern is not valid, empty string otherwise
        """
        client, bucket = storage.get_client_and_bucket()
        if glob_pattern:
            pattern = fnmatch.translate(pattern)
        regex = re.compile(pattern)

        if storage.prefix:
            list_kwargs = {'Prefix': storage.prefix.rstrip('/') + '/'}
            if not storage.recursive_scan:
                list_kwargs['Delimiter'] = '/'
            bucket_iter = bucket.objects.filter(**list_kwargs)
        else:
            bucket_iter = bucket.objects

        bucket_iter = bucket_iter.page_size(settings.CLOUD_STORAGE_CHECK_FOR_RECORDS_PAGE_SIZE).all()

        for index, obj in enumerate(bucket_iter):
            key = obj.key
            # skip directories
            if key.endswith('/'):
                logger.debug(key + ' is skipped because it is a folder')
                continue
            if regex and regex.match(key):
                logger.debug(key + ' matches file pattern')
                return ''
        return 'No objects found matching the provided glob pattern'


class S3StorageError(Exception):
    pass


# see https://github.com/john-kurkowski/tldextract?tab=readme-ov-file#note-about-caching
# prevents network call on first use
extractor = TLDExtract(suffix_list_urls=())


def catch_and_reraise_from_none(func):
    """
    For S3 storages - if s3_endpoint is not on a known domain, catch exception and
    raise a new one with the previous context suppressed. See also: https://peps.python.org/pep-0409/
    """

    def wrapper(self, *args, **kwargs):
        try:
            return func(self, *args, **kwargs)
        except StorageKeysRequiredError:
            # our own refusal, raised before any request: it says nothing about the endpoint
            raise
        except Exception as e:
            if self.s3_endpoint and (
                domain := extractor.extract_urllib(urlparse(self.s3_endpoint)).registered_domain.lower()
            ) not in [trusted_domain.lower() for trusted_domain in settings.S3_TRUSTED_STORAGE_DOMAINS]:
                logger.error(f'Exception from unrecognized S3 domain: {e}', exc_info=True)
                raise S3StorageError(
                    f'Debugging info is not available for s3 endpoints on domain: {domain}. '
                    'Please contact your Label Studio devops team if you require detailed error reporting for this domain.'
                ) from None
            else:
                raise e

    return wrapper
