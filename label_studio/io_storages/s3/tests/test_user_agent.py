"""Tests for the S3 client user agent.

Verifies get_client_and_resource attaches a label-studio user agent to both the
client and resource while preserving signature_version and a custom endpoint_url
(the path used for Amazon S3 and any S3-compatible object store such as
Backblaze B2, Cloudflare R2, or MinIO).
"""

import unittest

from io_storages.s3.utils import _get_user_agent_extra, _s3_client_config, get_client_and_resource

# Explicit dummy credentials keep boto3 from probing IMDS/ECS for real ones.
CREDENTIALS = {'aws_access_key_id': 'test-key-id', 'aws_secret_access_key': 'test-secret'}


class TestS3ClientUserAgent(unittest.TestCase):
    def test_user_agent_extra_format(self):
        ua = _get_user_agent_extra()
        assert ua.startswith('label-studio/')

    def test_s3_client_config_carries_user_agent_for_every_branch(self):
        expected = _get_user_agent_extra()
        for endpoint_url in (None, 'https://your-s3-endpoint.example.com'):
            config = _s3_client_config(endpoint_url)
            assert config.user_agent_extra == expected
            assert config.signature_version == 's3v4'

    def test_s3_client_config_keeps_custom_endpoint_checksum_settings(self):
        config = _s3_client_config('https://your-s3-endpoint.example.com')
        assert config.request_checksum_calculation == 'when_required'
        assert config.response_checksum_validation == 'when_required'

    def test_client_and_resource_carry_user_agent(self):
        client, resource = get_client_and_resource(**CREDENTIALS)
        expected = _get_user_agent_extra()
        assert expected in (client.meta.config.user_agent_extra or '')
        assert expected in (resource.meta.client.meta.config.user_agent_extra or '')

    def test_signature_version_preserved(self):
        client, _ = get_client_and_resource(**CREDENTIALS)
        assert client.meta.config.signature_version == 's3v4'

    def test_custom_endpoint_preserved(self):
        endpoint = 'https://your-s3-endpoint.example.com'
        client, resource = get_client_and_resource(s3_endpoint=endpoint, **CREDENTIALS)
        assert client.meta.endpoint_url == endpoint
        assert resource.meta.client.meta.endpoint_url == endpoint
        assert _get_user_agent_extra() in (client.meta.config.user_agent_extra or '')
