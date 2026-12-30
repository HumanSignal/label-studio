import unittest
from unittest.mock import MagicMock, patch

from io_storages.s3.utils import get_client_and_resource, resolve_s3_url

ACCESS_KEY_ID = 'AKIAEXAMPLEINVENTED0'
SECRET_ACCESS_KEY = 'sEcRinventedSecretAccessKeyForTests000'
SESSION_TOKEN = 'invented-session-token-for-tests'
SIGNATURE = 'X-Amz-Signature=inventedsignature'


class TestS3UtilsDebugLogging(unittest.TestCase):
    """Debug logging in io_storages.s3.utils must not carry credentials or presigned URLs."""

    @patch('io_storages.s3.utils.create_s3_client_and_resource', return_value=(None, None))
    @patch('io_storages.s3.utils.boto3.Session')
    def test_session_credentials_are_not_logged(self, _session, _create):
        with self.assertLogs('io_storages.s3.utils', level='DEBUG') as logs:
            get_client_and_resource(ACCESS_KEY_ID, SECRET_ACCESS_KEY, SESSION_TOKEN)

        output = '\n'.join(logs.output)
        assert ACCESS_KEY_ID not in output
        assert SECRET_ACCESS_KEY[:4] not in output
        assert SESSION_TOKEN not in output
        assert 'session token set=True' in output

    def test_presigned_url_is_not_logged(self):
        client = MagicMock()
        client.generate_presigned_url.return_value = (
            f'https://bucket.s3.example.invalid/path/image.jpg?X-Amz-Security-Token={SESSION_TOKEN}&{SIGNATURE}'
        )

        with self.assertLogs('io_storages.s3.utils', level='DEBUG') as logs:
            resolve_s3_url('s3://bucket/path/image.jpg', client, presign=True)

        output = '\n'.join(logs.output)
        assert SESSION_TOKEN not in output
        assert SIGNATURE not in output
        assert 's3://bucket/path/image.jpg' in output
