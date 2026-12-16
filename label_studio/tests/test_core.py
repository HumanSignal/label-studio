"""This file and its contents are licensed under the Apache License 2.0. Please see the included NOTICE for copyright information and LICENSE for a copy of the license."""

import socket
import threading
import types
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import MagicMock, patch
from urllib.parse import urlsplit

import pytest
from core.utils.common import int_from_request
from core.utils.exceptions import LabelStudioAPIException, SsrfBlockedUrlError
from core.utils.io import (
    SsrfSafeHTTPAdapter,
    resolve_host_for_ssrf,
    ssrf_safe_request,
    ssrf_safe_session,
    validate_upload_url,
)
from core.utils.params import bool_from_request
from django.test import override_settings
from rest_framework.exceptions import ValidationError


@pytest.mark.parametrize(
    'param, result',
    [
        ('True', True),
        ('Yes', True),
        ('1', True),
        ('False', False),
        ('no', False),
        ('0', False),
        ('test', None),
        (None, False),
    ],
)
@pytest.mark.django_db
def test_core_bool_from_request(param, result):
    params = {'test': param} if param is not None else {}

    # incorrect param should call exception
    if result is None:
        error = False
        try:
            bool_from_request(params, 'test', 0)
        except:  # noqa: E722
            error = True

        assert error

    # everything ok
    else:
        assert bool_from_request(params, 'test', 0) == result


@pytest.mark.parametrize('param, result', [('', None), ('0', 0), ('1', 1), ('10', 10), ('test', None), (None, None)])
@pytest.mark.django_db
def test_core_int_from_request(param, result):
    params = {'test': param}

    # incorrect param should call exception
    if result is None:
        error = False
        try:
            int_from_request(params, 'test', 0)
        except ValidationError:
            error = True

        assert error

    # everything ok
    else:
        assert int_from_request(params, 'test', 0) == result


@pytest.mark.django_db
def test_user_info(business_client):
    from label_studio.server import _create_user, _get_user_info

    user_data = _get_user_info(business_client.admin.email)
    assert 'token' in user_data

    user_data = _get_user_info(None)
    assert user_data is None

    class DummyArgs:
        username = 'tester@x.com'
        password = 'passwdx'
        user_token = 'token12345'

    args = DummyArgs()
    _create_user(args, {})
    user_data = _get_user_info('tester@x.com')
    assert user_data['token'] == 'token12345'

    args.user_token, args.username = '123', 'tester2@x.com'
    user = _create_user(args, {})
    assert user is not None


@pytest.mark.parametrize(
    'command_line, result',
    [
        (['label-studio', 'user', '--username', 'test@test.com', '--password', 'qNpC-opxvYm.ttg4'], None),
    ],
)
@pytest.mark.django_db
def test_main(mocker, command_line, result):
    from server import main

    mocker.patch('sys.argv', command_line)
    output = main()

    assert output == result


def test_string_is_url():
    from label_studio.core.utils.common import string_is_url

    assert string_is_url('http://test.com') is True
    assert string_is_url('https://test.com') is True
    assert string_is_url('xyz') is False


def test_get_client_ip():
    from label_studio.core.utils.common import get_client_ip

    ip = get_client_ip(types.SimpleNamespace(META={'HTTP_X_FORWARDED_FOR': '127.0.0.1'}))
    assert ip == '127.0.0.1'

    ip = get_client_ip(types.SimpleNamespace(META={'REMOTE_ADDR': '127.0.0.2'}))
    assert ip == '127.0.0.2'


def test_timestamp_now():
    from label_studio.core.utils.common import timestamp_now

    t = timestamp_now()
    assert t is not None


def test_start_browser():
    from label_studio.core.utils.common import start_browser

    assert start_browser('http://localhost:8080', True) is None
    assert start_browser('http://localhost:8080', False) is None


@pytest.mark.parametrize(
    'url, block_local_urls, raises_exc',
    [
        ('http://0.0.0.0', True, SsrfBlockedUrlError),
        ('http://0.0.0.0', False, None),
        ('https://0.0.0.0', True, SsrfBlockedUrlError),
        ('https://0.0.0.0', False, None),
        # Non-http[s] schemes
        ('ftp://example.org', True, SsrfBlockedUrlError),
        ('ftp://example.org', False, SsrfBlockedUrlError),
        ('FILE:///etc/passwd', True, SsrfBlockedUrlError),
        ('file:///etc/passwd', False, SsrfBlockedUrlError),
        # Start and end of 127.0.0.0/8
        ('https://127.0.0.0', True, SsrfBlockedUrlError),
        ('https://127.255.255.255', True, SsrfBlockedUrlError),
        # Start and end of 10.0.0.0/8
        ('http://10.0.0.0', True, SsrfBlockedUrlError),
        ('https://10.255.255.255', True, SsrfBlockedUrlError),
        # Start and end of 172.16.0.0/12
        ('https://172.16.0.0', True, SsrfBlockedUrlError),
        ('https://172.31.255.255', True, SsrfBlockedUrlError),
        # Start and end of 192.168.0.0/16
        ('https://192.168.0.0', True, SsrfBlockedUrlError),
        ('https://192.168.255.255', True, SsrfBlockedUrlError),
        # Valid external IPs
        ('https://4.4.4.4', True, None),
        ('https://8.8.8.8', True, None),
        ('http://8.8.8.8', False, None),
        # Valid external websites
        ('https://example.org', True, None),
        ('http://example.org', False, None),
        # Space prepended to otherwise valid external IP
        (' http://8.8.8.8', False, SsrfBlockedUrlError),
        # Host that doesn't resolve
        ('http://example', False, LabelStudioAPIException),
        ('http://example', True, LabelStudioAPIException),
        # localhost
        ('http://localhost', True, SsrfBlockedUrlError),
        ('http://localhost', False, None),
    ],
)
@pytest.mark.django_db
def test_core_validate_upload_url(url, block_local_urls, raises_exc):
    if raises_exc is None:
        assert validate_upload_url(url, block_local_urls=block_local_urls) is None
        return

    with pytest.raises(raises_exc):
        validate_upload_url(url, block_local_urls=block_local_urls)


def test_core_validate_upload_url_calls_validate_url_for_ssrf():
    with patch('core.utils.io.validate_url_for_ssrf') as mock_validate:
        validate_upload_url('https://example.org', block_local_urls=False)

    mock_validate.assert_called_once_with('https://example.org', block_local_urls=False)


def test_ssrf_safe_request_validates_and_forwards_request():
    fake_response = MagicMock()

    with (
        patch('core.utils.io.validate_url_for_ssrf') as mock_validate_url,
        patch('core.utils.io.requests.Session.request', return_value=fake_response) as mock_request,
    ):
        response = ssrf_safe_request(
            'POST',
            'https://example.org/webhook',
            block_local_urls=True,
            json={'action': 'PROJECT_UPDATED'},
            timeout=1.0,
        )

    assert response is fake_response
    mock_validate_url.assert_called_once_with('https://example.org/webhook', block_local_urls=True)
    mock_request.assert_called_once_with(
        'POST',
        'https://example.org/webhook',
        json={'action': 'PROJECT_UPDATED'},
        timeout=1.0,
    )


def test_ssrf_safe_session_mounts_the_guarded_adapter():
    session = ssrf_safe_session()

    assert isinstance(session.get_adapter('http://example.org'), SsrfSafeHTTPAdapter)
    assert isinstance(session.get_adapter('https://example.org'), SsrfSafeHTTPAdapter)


def test_ssrf_safe_session_exempts_only_the_trusted_origin():
    session = ssrf_safe_session(trusted_origin='http://10.0.0.5:8080/')

    assert not isinstance(session.get_adapter('http://10.0.0.5:8080/data/upload/1/a.png'), SsrfSafeHTTPAdapter)
    assert isinstance(session.get_adapter('http://10.0.0.5:8081/a.png'), SsrfSafeHTTPAdapter)
    assert isinstance(session.get_adapter('https://10.0.0.5:8080/a.png'), SsrfSafeHTTPAdapter)
    assert isinstance(session.get_adapter('http://10.0.0.5:8080.evil.com/a.png'), SsrfSafeHTTPAdapter)


class _SsrfTestHandler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def do_GET(self):
        # A proxied request carries the absolute URL
        path = urlsplit(self.path).path
        if path == '/redirect-to-banned':
            self.send_response(302)
            self.send_header('Location', f'http://{_BANNED_IP}/ok')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        if path == '/redirect-to-banned-domain':
            self.send_response(302)
            self.send_header('Location', 'http://grafana.banned.example/ok')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return

        if path == '/redirect-to-allowlisted':
            self.send_response(302)
            self.send_header('Location', 'http://easyocr-ml-backend.appx.humansignal.com/ok')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return

        body = b'{"ok": true}'
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


# Loopback must stay reachable here, so ban a subnet the test server never uses.
_BANNED_IP = '10.11.12.13'
_ssrf_test_subnets = override_settings(USE_DEFAULT_BANNED_SUBNETS=False, USER_ADDITIONAL_BANNED_SUBNETS=['10.0.0.0/8'])


@pytest.fixture
def ssrf_test_server():
    server = ThreadingHTTPServer(('127.0.0.1', 0), _SsrfTestHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f'http://127.0.0.1:{server.server_address[1]}'
    server.shutdown()
    server.server_close()


@_ssrf_test_subnets
def test_ssrf_safe_request_allows_permitted_host(ssrf_test_server):
    response = ssrf_safe_request('GET', f'{ssrf_test_server}/ok', block_local_urls=True)

    assert response.status_code == 200
    assert response.json() == {'ok': True}


@_ssrf_test_subnets
def test_ssrf_safe_request_blocks_redirect_to_banned_address(ssrf_test_server):
    with pytest.raises(SsrfBlockedUrlError):
        ssrf_safe_request('GET', f'{ssrf_test_server}/redirect-to-banned', block_local_urls=True, timeout=1)


@_ssrf_test_subnets
def test_ssrf_safe_request_blocks_dns_rebinding(ssrf_test_server):
    rebound = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', (_BANNED_IP, 80))]

    with patch('core.utils.io.socket.getaddrinfo', return_value=rebound):
        with pytest.raises(SsrfBlockedUrlError):
            ssrf_safe_request('GET', f'{ssrf_test_server}/ok', block_local_urls=True, timeout=1)


@_ssrf_test_subnets
def test_ssrf_safe_request_blocks_when_any_record_is_banned(ssrf_test_server):
    port = int(ssrf_test_server.rsplit(':', 1)[1])
    records = [
        (socket.AF_INET, socket.SOCK_STREAM, 6, '', ('127.0.0.1', port)),
        (socket.AF_INET, socket.SOCK_STREAM, 6, '', (_BANNED_IP, port)),
    ]

    with patch('core.utils.io.socket.getaddrinfo', return_value=records):
        with pytest.raises(SsrfBlockedUrlError):
            ssrf_safe_request('GET', f'{ssrf_test_server}/ok', block_local_urls=True, timeout=1)


def test_ssrf_safe_session_blocks_banned_address_without_streaming():
    with ssrf_safe_session() as session:
        with pytest.raises(SsrfBlockedUrlError):
            session.get(f'http://{_BANNED_IP}/ok', stream=False, timeout=1)


_SSRF_BLOCKED_DETAIL = 'URL resolves to a reserved network address'
_PUBLIC_IP = '93.184.216.34'
_banned_domains = override_settings(USER_ADDITIONAL_BANNED_DOMAINS=['banned.example'])


def test_validate_ip_does_not_disclose_the_banned_subnet():
    with pytest.raises(SsrfBlockedUrlError) as blocked:
        validate_upload_url('https://10.0.0.1', block_local_urls=True)

    assert str(blocked.value.detail) == _SSRF_BLOCKED_DETAIL


@_banned_domains
@pytest.mark.parametrize(
    'url',
    [
        'https://banned.example/hook',
        'https://API.Banned.Example./hook',
        'http://a.b.banned.example:8443/x',
        'https://user:password@banned.example/',  # trufflehog:ignore
    ],
)
def test_validate_url_blocks_banned_domains_before_resolving(url):
    with patch('core.utils.io.socket.gethostbyname', side_effect=AssertionError('Unexpected DNS lookup')):
        with pytest.raises(SsrfBlockedUrlError) as blocked:
            validate_upload_url(url, block_local_urls=True)

    assert str(blocked.value.detail) == _SSRF_BLOCKED_DETAIL


@_banned_domains
@pytest.mark.parametrize('url', ['https://banned.example.evil.org/', 'https://notbanned.example/'])
def test_validate_url_allows_hosts_outside_banned_domains(url):
    with patch('core.utils.io.socket.gethostbyname', return_value=_PUBLIC_IP):
        assert validate_upload_url(url, block_local_urls=True) is None


@_banned_domains
def test_validate_url_skips_banned_domains_without_ssrf_protection():
    with patch('core.utils.io.socket.gethostbyname', return_value=_PUBLIC_IP):
        assert validate_upload_url('https://banned.example/', block_local_urls=False) is None


@_banned_domains
@pytest.mark.parametrize('host', ['banned.example', 'Grafana.Banned.Example.', 'grafana。banned。example'])
def test_resolve_host_blocks_banned_domains_before_resolving(host):
    with patch('core.utils.io.socket.getaddrinfo', side_effect=AssertionError('Unexpected DNS lookup')):
        with pytest.raises(SsrfBlockedUrlError):
            resolve_host_for_ssrf(host, 443)


@_banned_domains
def test_ssrf_safe_session_blocks_banned_domain_on_connect():
    with patch('core.utils.io.socket.getaddrinfo', side_effect=AssertionError('Unexpected DNS lookup')):
        with ssrf_safe_session() as session:
            with pytest.raises(SsrfBlockedUrlError):
                session.get('https://grafana.banned.example/login', timeout=1)


@_ssrf_test_subnets
@_banned_domains
def test_ssrf_safe_request_blocks_redirect_to_banned_domain(ssrf_test_server):
    with pytest.raises(SsrfBlockedUrlError):
        ssrf_safe_request('GET', f'{ssrf_test_server}/redirect-to-banned-domain', block_local_urls=True, timeout=1)


@_banned_domains
def test_ssrf_safe_request_blocks_redirect_to_banned_domain_through_proxy(ssrf_test_server):
    # The test server is the proxy: without the check it would answer 200 for the banned host
    with patch('core.utils.io.socket.gethostbyname', return_value=_PUBLIC_IP):
        with pytest.raises(SsrfBlockedUrlError):
            ssrf_safe_request(
                'GET',
                'http://allowed.example/redirect-to-banned-domain',
                block_local_urls=True,
                proxies={'http': ssrf_test_server},
                timeout=1,
            )


@override_settings(USER_ADDITIONAL_BANNED_DOMAINS=[' Bücher.Example. '])
@pytest.mark.parametrize('url', ['https://bücher.example/resource', 'https://www.xn--bcher-kva.example/'])
def test_validate_url_blocks_unicode_banned_domain_entry(url):
    with patch('core.utils.io.socket.gethostbyname', side_effect=AssertionError('Unexpected DNS lookup')):
        with pytest.raises(SsrfBlockedUrlError):
            validate_upload_url(url, block_local_urls=True)


_ML_BACKEND_ALLOWLIST = override_settings(
    USER_ADDITIONAL_BANNED_DOMAINS=['humansignal.com'],
    USER_ADDITIONAL_ALLOWED_DOMAINS=['*-ml-backend.appx.humansignal.com'],
)


@_ML_BACKEND_ALLOWLIST
@pytest.mark.parametrize(
    'url',
    [
        'https://easyocr-ml-backend.appx.humansignal.com/predict',
        'https://SKLEARN-TEXT-CLASSIFIER-ML-BACKEND.Appx.HumanSignal.Com./predict',
    ],
)
def test_validate_url_allows_allowlisted_domain_pattern(url):
    with patch('core.utils.io.socket.gethostbyname', return_value=_PUBLIC_IP):
        assert validate_upload_url(url, block_local_urls=True) is None


@_ML_BACKEND_ALLOWLIST
@pytest.mark.parametrize(
    'url',
    [
        'https://ml-backend.appx.humansignal.com/predict',
        'https://a.easyocr-ml-backend.appx.humansignal.com/predict',
        'https://easyocr-ml-backend.humansignal.com/predict',
    ],
)
def test_validate_url_blocks_hosts_outside_allowlist_pattern(url):
    with patch('core.utils.io.socket.gethostbyname', return_value=_PUBLIC_IP):
        with pytest.raises(SsrfBlockedUrlError):
            validate_upload_url(url, block_local_urls=True)


@override_settings(
    USER_ADDITIONAL_BANNED_DOMAINS=['humansignal.com'],
    USER_ADDITIONAL_ALLOWED_DOMAINS=['*-ml-backend.appx.humansignal.com'],
)
def test_resolve_host_blocks_hosts_outside_allowlist_pattern():
    with patch('core.utils.io.socket.getaddrinfo', side_effect=AssertionError('Unexpected DNS lookup')):
        with pytest.raises(SsrfBlockedUrlError):
            resolve_host_for_ssrf('ml-backend.appx.humansignal.com', 443)


@override_settings(
    USE_DEFAULT_BANNED_SUBNETS=False,
    USER_ADDITIONAL_BANNED_SUBNETS=[f'{_BANNED_IP}/32'],
    USER_ADDITIONAL_BANNED_DOMAINS=['humansignal.com'],
    USER_ADDITIONAL_ALLOWED_DOMAINS=['*-ml-backend.appx.humansignal.com'],
)
def test_validate_url_allows_additional_banned_subnet_for_allowlisted_host():
    with patch('core.utils.io.socket.gethostbyname', return_value=_BANNED_IP):
        assert validate_upload_url('https://easyocr-ml-backend.appx.humansignal.com/', block_local_urls=True) is None


@override_settings(
    USE_DEFAULT_BANNED_SUBNETS=False,
    USER_ADDITIONAL_BANNED_SUBNETS=[f'{_BANNED_IP}/32'],
    USER_ADDITIONAL_BANNED_DOMAINS=['humansignal.com'],
    USER_ADDITIONAL_ALLOWED_DOMAINS=['*-ml-backend.appx.humansignal.com'],
)
def test_validate_url_blocks_additional_banned_subnet_for_other_hosts():
    with patch('core.utils.io.socket.gethostbyname', return_value=_BANNED_IP):
        with pytest.raises(SsrfBlockedUrlError):
            validate_upload_url('https://appx.humansignal.com/', block_local_urls=True)


@override_settings(
    USE_DEFAULT_BANNED_SUBNETS=False,
    USER_ADDITIONAL_BANNED_SUBNETS=[f'{_BANNED_IP}/32'],
    USER_ADDITIONAL_ALLOWED_DOMAINS=['*-ml-backend.appx.humansignal.com'],
)
def test_resolve_host_allows_additional_banned_subnet_for_allowlisted_host():
    records = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', (_BANNED_IP, 443))]

    with patch('core.utils.io.socket.getaddrinfo', return_value=records):
        assert resolve_host_for_ssrf('easyocr-ml-backend.appx.humansignal.com', 443) == _BANNED_IP


@override_settings(
    USER_ADDITIONAL_BANNED_DOMAINS=['humansignal.com'],
    USER_ADDITIONAL_ALLOWED_DOMAINS=['*-ml-backend.appx.humansignal.com'],
)
def test_validate_url_blocks_default_subnet_for_allowlisted_host():
    with patch('core.utils.io.socket.gethostbyname', return_value='127.0.0.1'):
        with pytest.raises(SsrfBlockedUrlError):
            validate_upload_url('https://easyocr-ml-backend.appx.humansignal.com/', block_local_urls=True)


@_ML_BACKEND_ALLOWLIST
@pytest.mark.parametrize(
    'host_header',
    [
        'main.appx.humansignal.com',
        'other-ml-backend.appx.humansignal.com',
        'localhost:8080',
        '',
        'easyocr-ml-backend.appx.humansignal.com:invalid',
        'other.example@easyocr-ml-backend.appx.humansignal.com',
        'easyocr-ml-backend.appx.humansignal.com/path',
    ],
)
def test_ssrf_safe_request_blocks_allowlisted_host_with_mismatched_host_header(ssrf_test_server, host_header):
    with (
        patch('core.utils.io.socket.gethostbyname', return_value=_PUBLIC_IP),
        patch.object(_SsrfTestHandler, 'do_GET', autospec=True, side_effect=_SsrfTestHandler.do_GET) as handle_request,
    ):
        with pytest.raises(SsrfBlockedUrlError) as blocked:
            ssrf_safe_request(
                'GET',
                'http://easyocr-ml-backend.appx.humansignal.com/ok',
                headers={'hOsT': host_header},
                block_local_urls=True,
                proxies={'http': ssrf_test_server},
                timeout=1,
            )

    assert str(blocked.value.detail) == _SSRF_BLOCKED_DETAIL
    handle_request.assert_not_called()


@_ML_BACKEND_ALLOWLIST
def test_ssrf_safe_request_checks_host_header_on_redirect_to_allowlisted_host(ssrf_test_server):
    with (
        patch('core.utils.io.socket.gethostbyname', return_value=_PUBLIC_IP),
        patch.object(_SsrfTestHandler, 'do_GET', autospec=True, side_effect=_SsrfTestHandler.do_GET) as handle_request,
    ):
        with pytest.raises(SsrfBlockedUrlError):
            ssrf_safe_request(
                'GET',
                'http://allowed.example/redirect-to-allowlisted',
                headers={'Host': 'allowed.example'},
                block_local_urls=True,
                proxies={'http': ssrf_test_server},
                timeout=1,
            )

    handle_request.assert_called_once()


@_ML_BACKEND_ALLOWLIST
@pytest.mark.parametrize(
    'host_header',
    [
        None,
        'easyocr-ml-backend.appx.humansignal.com',
        'EASYOCR-ML-BACKEND.APPX.HUMANSIGNAL.COM.:80',
    ],
)
def test_ssrf_safe_request_allows_allowlisted_host_with_matching_host_header(ssrf_test_server, host_header):
    with patch('core.utils.io.socket.gethostbyname', return_value=_PUBLIC_IP):
        response = ssrf_safe_request(
            'GET',
            'http://easyocr-ml-backend.appx.humansignal.com/ok',
            headers={} if host_header is None else {'Host': host_header},
            block_local_urls=True,
            proxies={'http': ssrf_test_server},
            timeout=1,
        )

    assert response.status_code == 200


@_ssrf_test_subnets
def test_ssrf_safe_request_keeps_custom_host_for_non_allowlisted_url(ssrf_test_server):
    response = ssrf_safe_request(
        'GET', f'{ssrf_test_server}/ok', headers={'Host': 'other.example'}, block_local_urls=True, timeout=1
    )

    assert response.status_code == 200


@override_settings(
    USE_DEFAULT_BANNED_SUBNETS=False,
    USER_ADDITIONAL_BANNED_SUBNETS=['127.0.0.0/8'],
    USER_ADDITIONAL_ALLOWED_DOMAINS=['127.0.0.1'],
)
def test_ssrf_safe_request_allows_allowlisted_host_on_additional_banned_subnet(ssrf_test_server):
    response = ssrf_safe_request('GET', f'{ssrf_test_server}/ok', block_local_urls=True)

    assert response.status_code == 200
