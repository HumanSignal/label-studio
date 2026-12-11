"""SAS URLs for Azure blobs whose names contain URL-special characters (UTC-1766)."""

from unittest.mock import patch
from urllib.parse import unquote, urlparse

import pytest
from io_storages.azure_blob.models import AzureBlobImportStorage
from io_storages.azure_blob.utils import parse_azure_uri

BLOB_NAMES = [
    'testfile.pdf',
    'test%20file.pdf',
    'test file.pdf',
    'dir/a%2Fb.pdf',
    'hash#1.pdf',
    'q?x.pdf',
    'ünïcode.pdf',
    'pct%25.pdf',
]


@pytest.mark.parametrize('blob_name', BLOB_NAMES)
def test_parse_azure_uri_keeps_the_whole_blob_name(blob_name):
    assert parse_azure_uri(f'azure-blob://cont/{blob_name}') == ('cont', blob_name)


@pytest.mark.parametrize('blob_name', BLOB_NAMES)
@patch('io_storages.azure_blob.models.generate_blob_sas', return_value='sv=x&sig=y')
def test_generate_http_url_signs_raw_name_and_encodes_path(mock_sas, blob_name):
    """Azure decodes the request path before checking the SAS, so the URL path must decode to the signed name.

    Before the fix, `test%20file.pdf` went into the path as-is: Azure read it as `test file.pdf` and returned 403.
    """
    storage = AzureBlobImportStorage(account_name='acc', account_key='key', container='cont')

    url = storage.generate_http_url(f'azure-blob://cont/{blob_name}')

    assert mock_sas.call_args.kwargs['blob_name'] == blob_name
    assert mock_sas.call_args.kwargs['container_name'] == 'cont'
    parsed = urlparse(url)
    assert parsed.netloc == 'acc.blob.core.windows.net'
    assert unquote(parsed.path) == f'/cont/{blob_name}'
    assert parsed.query == 'sv=x&sig=y'
    assert parsed.fragment == ''


@patch('io_storages.azure_blob.models.generate_blob_sas', return_value='sas')
def test_generate_http_url_double_encodes_literal_percent_sequence(_mock_sas):
    storage = AzureBlobImportStorage(account_name='acc', account_key='key', container='cont')

    url = storage.generate_http_url('azure-blob://cont/test%20file.pdf')

    assert url == 'https://acc.blob.core.windows.net/cont/test%2520file.pdf?sas'
