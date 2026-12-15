"""This file and its contents are licensed under the Apache License 2.0. Please see the included NOTICE for copyright information and LICENSE for a copy of the license."""

import logging
import os

from botocore.exceptions import ClientError, ParamValidationError
from botocore.handlers import validate_bucket_name
from core.utils.io import validate_url_for_ssrf
from django.conf import settings
from io_storages.s3.models import S3ExportStorage, S3ImportStorage
from io_storages.s3.utils import (
    OWN_KEYS_REQUIRED_MESSAGE,
    S3StorageError,
    custom_endpoint_needs_own_keys,
    storage_needs_own_keys,
)
from io_storages.serializers import (
    ExportStorageSerializer,
    ImportStorageSerializer,
    StorageTypeField,
    get_stored_storage,
)
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

logger = logging.getLogger(__name__)


def _strip_optional_credential(value):
    """Trim pasted whitespace; blank becomes '' so forms and boto None-normalization stay consistent."""
    if value is None:
        return value
    return value.strip()


class S3StorageSerializerMixin:
    secure_fields = ['aws_access_key_id', 'aws_secret_access_key', 'aws_session_token']
    # storages that authenticate another way (IAM role) turn this off
    requires_own_keys = True

    def to_representation(self, instance):
        result = super().to_representation(instance)
        for attr in self.secure_fields:
            # tolerate subclasses that narrow Meta.fields/exclude
            result.pop(attr, None)
        return result

    def validate_s3_endpoint(self, value):
        # on the mixin: both import and export storages accept s3_endpoint
        if value and settings.SSRF_PROTECTION_ENABLED:
            validate_url_for_ssrf(value, block_local_urls=True)
        return value

    def validate_aws_access_key_id(self, value):
        return _strip_optional_credential(value)

    def validate_aws_secret_access_key(self, value):
        return _strip_optional_credential(value)

    def validate_aws_session_token(self, value):
        return _strip_optional_credential(value)

    def validate_bucket(self, value):
        if not value:
            return value
        try:
            validate_bucket_name({'Bucket': value})
        except ParamValidationError as exc:
            raise ValidationError(exc.kwargs['report']) from exc
        return value

    def _fill_stored_keys(self, data):
        # responses never return the keys, so a request that names a saved storage by `id` comes without them
        storage = get_stored_storage(self) if self.instance is None else None
        if storage is not None:
            for attr in self.secure_fields:
                data[attr] = data.get(attr) or getattr(storage, attr)

    def _check_own_keys(self, data):
        """Check the key the storage will be saved with: the one in `data`, or the stored one if an update omits it."""
        if not self.requires_own_keys or not storage_needs_own_keys():
            return
        if not data.get('aws_access_key_id', getattr(self.instance, 'aws_access_key_id', None)):
            raise ValidationError({'aws_access_key_id': [OWN_KEYS_REQUIRED_MESSAGE]})

    def validate(self, data):
        data = super().validate(data)
        self._fill_stored_keys(data)
        self._check_own_keys(data)
        if not data.get('bucket', None):
            return data

        storage = self.instance
        if storage:
            for key, value in data.items():
                setattr(storage, key, value)
        else:
            storage = self.Meta.model(**data)
        if storage.s3_endpoint and not storage.aws_access_key_id and custom_endpoint_needs_own_keys():
            raise ValidationError(
                {'aws_access_key_id': ['A custom S3 endpoint requires an access key ID and secret access key.']}
            )
        try:
            storage.validate_connection()
        except ParamValidationError:
            raise ValidationError('Wrong credentials for S3 {bucket_name}'.format(bucket_name=storage.bucket))
        except ClientError as e:
            error_code = (e.response.get('Error') or {}).get('Code')
            status_code = (e.response.get('ResponseMetadata') or {}).get('HTTPStatusCode')
            if error_code in ['SignatureDoesNotMatch', '403'] or status_code == 403:
                raise ValidationError(
                    'Cannot connect to S3 {bucket_name} with specified AWS credentials'.format(
                        bucket_name=storage.bucket
                    )
                )
            if error_code in ['NoSuchBucket', '404'] or status_code == 404:
                raise ValidationError('Cannot find bucket {bucket_name} in S3'.format(bucket_name=storage.bucket))
            if error_code:
                raise ValidationError(f'Cannot connect to S3 {storage.bucket}: {error_code}')
            raise ValidationError(f'Cannot connect to S3 {storage.bucket}')
        except S3StorageError as e:
            # Untrusted custom endpoints mask the underlying ClientError as S3StorageError. Surface it as a
            # validation failure (HTTP 400) instead of an unhandled 500 Runtime error modal (FIT-3941).
            raise ValidationError(str(e)) from e
        except TypeError as e:
            logger.info(f'It seems access keys are incorrect: {e}', exc_info=True)
            raise ValidationError('It seems access keys are incorrect')
        except KeyError:
            raise ValidationError(f'{storage.url_scheme}://{storage.bucket}/{storage.prefix} not found.')
        return data


class S3ImportStorageSerializer(S3StorageSerializerMixin, ImportStorageSerializer):
    type = StorageTypeField(default=os.path.basename(os.path.dirname(__file__)))
    presign = serializers.BooleanField(required=False, default=True)

    class Meta:
        model = S3ImportStorage
        fields = '__all__'


class S3ExportStorageSerializer(S3StorageSerializerMixin, ExportStorageSerializer):
    type = StorageTypeField(default=os.path.basename(os.path.dirname(__file__)))

    class Meta:
        model = S3ExportStorage
        fields = '__all__'
