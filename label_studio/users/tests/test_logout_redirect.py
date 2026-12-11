"""FIT-2965: the logout redirect uses the org-domain helper instead of raw settings.HOSTNAME.

LSO has no per-org domain concept of its own (ORGANIZATION_ORIGIN_RESOLVER is unset here), so
core.utils.org_urls.get_org_origin() always resolves to exactly settings.HOSTNAME regardless of
`organization` -- this locks in that the LSO logout redirect is unchanged by the refactor.
"""

import pytest
from django.conf import settings as django_settings
from django.test import Client
from django.urls import reverse
from organizations.tests.factories import OrganizationFactory

_PASSWORD = 'testpassword'


def _logged_in_client(password=_PASSWORD):
    """Log in through the real view (not Client.login()): SESSION_ENGINE is signed_cookies
    here, so the 'last_login' key InactivitySessionTimeoutMiddleWare requires (set by
    users.functions.common.login()) must be stamped within the same request/response the
    signed session cookie is issued in -- writing to client.session afterwards doesn't
    persist anywhere for this backend.
    """
    org = OrganizationFactory()
    user = org.created_by
    user.set_password(password)
    user.save()

    client = Client()
    response = client.post(reverse('user-login'), {'email': user.email, 'password': password, 'persist_session': True})
    assert response.status_code == 302, f'test setup: login must succeed, got {response.status_code}'
    return client


def _logout(client):
    """Logout requires POST with a CSRF token (PLT-2474); a GET only renders the confirmation page."""
    client.get(reverse('logout'))
    token = client.cookies[django_settings.CSRF_COOKIE_NAME].value
    return client.post(reverse('logout'), HTTP_X_CSRFTOKEN=token)


@pytest.mark.django_db
class TestLogoutRedirect:
    def test_redirects_to_hostname_with_trailing_slash(self, settings):
        settings.LOGOUT_REDIRECT_URL = None
        settings.HOSTNAME = 'https://onprem.example.com'

        client = _logged_in_client()
        response = _logout(client)

        assert response.status_code == 302
        assert response.url == 'https://onprem.example.com/'

    def test_redirects_to_root_when_hostname_unset(self, settings):
        settings.LOGOUT_REDIRECT_URL = None
        settings.HOSTNAME = ''

        client = _logged_in_client()
        response = _logout(client)

        assert response.status_code == 302
        assert response.url == '/'

    def test_logout_redirect_url_setting_takes_priority(self, settings):
        settings.LOGOUT_REDIRECT_URL = '/custom-logout-landing/'
        settings.HOSTNAME = 'https://onprem.example.com'

        client = _logged_in_client()
        response = _logout(client)

        assert response.status_code == 302
        assert response.url == '/custom-logout-landing/'
