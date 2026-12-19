"""custom_exception_handler logs client errors without their message: it often echoes request input (an address)."""

import logging

from core.utils.common import custom_exception_handler
from rest_framework.exceptions import PermissionDenied, ValidationError

ADDRESS = 'someone@example.com'


class InviteView:
    pass


def _handler_records(caplog, exc):
    with caplog.at_level(logging.ERROR, logger='core.utils.common'):
        response = custom_exception_handler(exc, {'view': InviteView()})
    return response, [r for r in caplog.records if r.name == 'core.utils.common']


def test_client_error_is_logged_without_its_message(caplog):
    response, records = _handler_records(caplog, ValidationError({'emails': [f'{ADDRESS} is already a member']}))

    assert response.status_code == 400
    # The client still gets the message
    assert ADDRESS in str(response.data['validation_errors'])
    [record] = records
    message = record.getMessage()
    assert ADDRESS not in message
    assert record.exc_info is None
    assert f'{response.data["id"]} ValidationError status=400 view=InviteView' == message


def test_permission_denied_is_logged_without_its_message(caplog):
    response, records = _handler_records(caplog, PermissionDenied(f'User {ADDRESS} has no access'))

    assert response.status_code == 403
    assert all(ADDRESS not in record.getMessage() for record in records)
    assert 'PermissionDenied status=403' in records[0].getMessage()


def test_server_error_keeps_message_and_traceback(caplog):
    try:
        raise RuntimeError('database exploded')
    except RuntimeError as exc:
        response, records = _handler_records(caplog, exc)

    assert response.status_code == 500
    assert 'database exploded' in records[0].getMessage()
    assert records[0].exc_info is not None
