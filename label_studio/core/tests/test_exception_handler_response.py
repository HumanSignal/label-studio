"""What custom_exception_handler sends to the client for an unhandled exception.

The exception text can name internal resources (for example a cloud SDK error names the calling identity), so
the response carries only the error id and a generic message. The full error stays in the server logs.
"""

import logging

import pytest
from core.utils.common import custom_exception_handler
from label_studio_sdk._extensions.label_studio_tools.core.utils.exceptions import (
    LabelStudioXMLSyntaxErrorSentryIgnored,
)

INTERNAL_TEXT = 'arn:aws:iam::123456789012:role/internal-role is not authorized'


def _handle(exc):
    try:
        raise exc
    except Exception as raised:
        return custom_exception_handler(raised, {})


@pytest.fixture
def no_client_debug(settings):
    settings.DEBUG = False
    settings.DEBUG_MODAL_EXCEPTIONS = False


@pytest.mark.django_db
def test_unhandled_error_response_has_no_exception_text(client, no_client_debug, caplog):
    with caplog.at_level(logging.ERROR, logger='core.utils.common'):
        response = client.get('/trigger500/')

    assert response.status_code == 500
    body = response.json()
    assert 'test' not in body['detail']
    assert 'error ID' in body['detail']
    assert body['exc_info'] is None
    assert body['id']
    # The server log keeps the message under the same id, so support can find it
    [record] = [r for r in caplog.records if r.name == 'core.utils.common']
    assert record.getMessage() == f'{body["id"]} test'
    assert record.exc_info is not None


def test_unhandled_error_does_not_return_cloud_sdk_message(no_client_debug):
    response = _handle(RuntimeError(INTERNAL_TEXT))

    assert response.status_code == 500
    assert 'arn:' not in str(response.data)
    assert '123456789012' not in str(response.data)


def test_debug_keeps_exception_text_for_local_development(settings):
    settings.DEBUG = True
    settings.DEBUG_MODAL_EXCEPTIONS = False

    response = _handle(RuntimeError('database exploded'))

    assert response.status_code == 500
    assert response.data['detail'] == 'database exploded'
    assert response.data['exc_info'] is None


def test_debug_modal_exceptions_keeps_text_and_traceback(settings):
    settings.DEBUG = False
    settings.DEBUG_MODAL_EXCEPTIONS = True

    response = _handle(RuntimeError('database exploded'))

    assert response.data['detail'] == 'database exploded'
    assert 'RuntimeError: database exploded' in response.data['exc_info']


def test_invalid_label_config_message_still_returned(no_client_debug):
    response = _handle(LabelStudioXMLSyntaxErrorSentryIgnored('Label config is not valid'))

    assert response.status_code == 400
    assert response.data['detail'] == 'Label config is not valid'
