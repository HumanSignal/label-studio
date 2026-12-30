"""Step-up authentication: a cookie session needs a fresh proof of identity to obtain a credential."""

import time

import pytest
from django.conf import settings
from django.contrib.auth.hashers import UNUSABLE_PASSWORD_PREFIX
from django.contrib.sessions.backends.signed_cookies import SessionStore
from django.test import Client, override_settings
from django.urls import reverse
from jwt_auth.models import LSAPIToken
from organizations.tests.factories import OrganizationFactory
from rest_framework.authtoken.models import Token
from users.step_up import ACCOUNT, SESSION_KEY
from users.tests.factories import UserFactory

PASSWORD = 'step-up-password'

GATED_REQUESTS = [
    ('get', '/api/current-user/token', None),
    ('post', '/api/current-user/reset-token/', {}),
    ('post', '/api/jwt/settings', {'api_tokens_enabled': True, 'legacy_api_tokens_enabled': True}),
    ('post', '/api/token/', {}),
]


@pytest.fixture
def owner():
    user = UserFactory()
    user.set_password(PASSWORD)
    user.save()
    organization = OrganizationFactory(created_by=user)
    user.active_organization = organization
    user.save(update_fields=['active_organization'])
    return user


def _session(user, verified_seconds_ago=None):
    client = Client()
    client.force_login(user)
    session = client.session
    # Set by users.functions.login on a real sign-in; SessionTimeoutMiddleware signs out sessions without it
    session['last_login'] = time.time()
    if verified_seconds_ago is not None:
        session[SESSION_KEY] = {ACCOUNT: int(time.time()) - verified_seconds_ago}
    session.save()
    client.cookies[settings.SESSION_COOKIE_NAME] = session.session_key
    return client


def _send(client, method, url, data, **headers):
    if data is None:
        return getattr(client, method)(url, **headers)
    return getattr(client, method)(url, data, content_type='application/json', **headers)


@pytest.mark.django_db
@pytest.mark.parametrize('method,url,data', GATED_REQUESTS)
def test_stale_session_gets_a_password_challenge(owner, method, url, data):
    response = _send(_session(owner, verified_seconds_ago=3600), method, url, data)

    assert response.status_code == 403
    body = response.json()
    assert body['detail'] == 'Confirm your identity to continue.'
    assert body['display_context']['step_up'] == {
        'method': 'password',
        'reauthenticate_url': '/user/reauthenticate/',
    }


@pytest.mark.django_db
@pytest.mark.parametrize('method,url,data', GATED_REQUESTS)
def test_recent_sign_in_unlocks_the_action(owner, method, url, data):
    response = _send(_session(owner), method, url, data)

    assert response.status_code in (200, 201), response.content


@pytest.mark.django_db
# Explicit ids: a clock value in the test name differs between xdist workers and aborts the run.
@pytest.mark.parametrize(
    'stored',
    [int(time.time()), {ACCOUNT: 'now'}, {ACCOUNT: int(time.time()) + 3600}, []],
    ids=['plain-timestamp', 'not-a-number', 'future', 'list'],
)
def test_unreadable_confirmation_asks_again(owner, stored):
    """Sessions from before confirmations had a source hold a plain timestamp."""
    client = _session(owner)
    session = client.session
    session[SESSION_KEY] = stored
    session.save()
    client.cookies[settings.SESSION_COOKIE_NAME] = session.session_key

    assert client.get('/api/current-user/token').status_code == 403


@pytest.mark.django_db
def test_confirmation_by_another_source_does_not_count(owner):
    client = _session(owner)
    session = client.session
    session[SESSION_KEY] = {str(owner.active_organization_id): int(time.time())}
    session.save()
    client.cookies[settings.SESSION_COOKIE_NAME] = session.session_key

    assert client.get('/api/current-user/token').status_code == 403


@pytest.mark.django_db
def test_password_confirmation_unlocks_the_session(owner):
    client = _session(owner, verified_seconds_ago=3600)

    wrong = client.post('/api/current-user/step-up', {'current_password': 'nope'}, content_type='application/json')
    assert wrong.status_code == 400
    assert wrong.json()['validation_errors'] == {'current_password': ['Incorrect password']}
    assert client.get('/api/current-user/token').status_code == 403

    right = client.post('/api/current-user/step-up', {'current_password': PASSWORD}, content_type='application/json')
    assert right.status_code == 204
    response = client.get('/api/current-user/token')
    assert response.status_code == 200
    assert response.json()['token'] == Token.objects.get(user=owner).key


@pytest.mark.django_db
def test_token_authenticated_requests_are_not_challenged(owner):
    jwt = owner.active_organization.jwt
    jwt.legacy_api_tokens_enabled = True
    jwt.save()
    client = Client()
    auth = {'HTTP_AUTHORIZATION': f'Token {Token.objects.get(user=owner).key}'}

    assert client.get('/api/current-user/token', **auth).status_code == 200
    response = client.post(
        '/api/jwt/settings',
        {'api_tokens_enabled': True, 'legacy_api_tokens_enabled': True},
        content_type='application/json',
        **auth,
    )
    assert response.status_code == 200


@pytest.mark.django_db
def test_stale_session_rotates_only_a_token_the_user_holds(owner):
    """Rotation is not a step-up action: the full token in the body is already the user's credential."""
    client = _session(owner, verified_seconds_ago=3600)
    own_token = LSAPIToken.for_user(owner).get_full_jwt()
    other_token = LSAPIToken.for_user(UserFactory()).get_full_jwt()

    assert _send(client, 'post', '/api/token/rotate/', {'refresh': other_token}).status_code == 400
    assert _send(client, 'post', '/api/token/rotate/', {'refresh': own_token}).status_code == 200


@pytest.mark.django_db
def test_token_clients_cannot_open_a_step_up_window(owner):
    jwt = owner.active_organization.jwt
    jwt.legacy_api_tokens_enabled = True
    jwt.save()
    response = Client().post(
        '/api/current-user/step-up',
        {'current_password': PASSWORD},
        content_type='application/json',
        HTTP_AUTHORIZATION=f'Token {Token.objects.get(user=owner).key}',
    )

    assert response.status_code == 400
    cookie = response.cookies.get(settings.SESSION_COOKIE_NAME)
    assert cookie is None or SESSION_KEY not in SessionStore(session_key=cookie.value).load()


@pytest.mark.django_db
@pytest.mark.parametrize('stored', [UNUSABLE_PASSWORD_PREFIX, ''])
def test_user_without_password_must_sign_in_again(owner, stored):
    owner.password = stored
    owner.save()
    client = _session(owner, verified_seconds_ago=3600)

    response = client.get('/api/current-user/token')
    assert response.status_code == 403
    assert response.json()['display_context']['step_up']['method'] == 'reauthenticate'

    confirm = client.post('/api/current-user/step-up', {'current_password': ''}, content_type='application/json')
    assert confirm.status_code == 403


def _csrf_token(client):
    return client.cookies[settings.CSRF_COOKIE_NAME].value


@pytest.mark.django_db
@pytest.mark.parametrize(
    'headers',
    [
        {'HTTP_REFERER': 'https://other-site.example/page', 'HTTP_SEC_FETCH_SITE': 'cross-site'},
        {'HTTP_ACCEPT': '*/*'},
    ],
)
def test_reauthenticate_get_keeps_the_session(owner, headers):
    client = _session(owner)

    response = client.get('/user/reauthenticate/', {'next': '/projects/'}, **headers)

    assert response.status_code == 200
    content = response.content.decode()
    assert 'id="reauthenticate-confirm"' in content
    assert 'csrfmiddlewaretoken' in content
    assert 'value="/projects/"' in content
    assert client.get('/api/current-user/whoami').status_code == 200


@pytest.mark.django_db
def test_reauthenticate_form_action_is_not_prefixed_with_hostname(owner):
    """{% url %} already includes the script prefix (FORCE_SCRIPT_NAME); prepending HOSTNAME doubled it on
    installations served from a path prefix, so the form posted to an unrouted path."""
    client = _session(owner)
    with override_settings(HOSTNAME='http://testserver/studio'):
        response = client.get('/user/reauthenticate/')
    content = response.content.decode()
    assert f'action="{reverse("user-reauthenticate")}"' in content
    assert 'action="http://testserver/studio' not in content


@pytest.mark.django_db
@pytest.mark.parametrize(
    'next_url,expected',
    [
        ('/projects/?page=2', '/user/login/?next=/projects/%3Fpage%3D2'),
        ('https://evil.example/', '/user/login/?next=/'),
        ('', '/user/login/?next=/'),
    ],
)
def test_reauthenticate_post_signs_out_and_keeps_a_safe_next(owner, next_url, expected):
    client = _session(owner)
    client.get('/user/reauthenticate/')

    response = client.post('/user/reauthenticate/', {'next': next_url, 'csrfmiddlewaretoken': _csrf_token(client)})

    assert response.status_code == 302
    assert response['Location'] == expected
    assert client.get('/api/current-user/whoami').status_code == 401


@pytest.mark.django_db
def test_reauthenticate_post_without_csrf_token_keeps_the_session(owner):
    client = _session(owner)
    client.get('/user/reauthenticate/')
    assert settings.CSRF_COOKIE_NAME in client.cookies

    response = client.post('/user/reauthenticate/', {'next': '/projects/'})

    assert response.status_code == 403
    assert client.get('/api/current-user/whoami').status_code == 200


@pytest.mark.django_db
def test_reauthenticate_rejects_other_methods(owner):
    client = _session(owner)
    client.get('/user/reauthenticate/')

    response = client.put('/user/reauthenticate/', HTTP_X_CSRFTOKEN=_csrf_token(client))

    assert response.status_code == 405
    assert client.get('/api/current-user/whoami').status_code == 200


@pytest.mark.django_db
def test_account_page_does_not_render_the_api_token(owner):
    response = _session(owner).get('/user/account/')

    assert response.status_code == 200
    assert Token.objects.get(user=owner).key not in response.content.decode()


def _always_sign_in_again(user):
    return 'reauthenticate'


@pytest.mark.django_db
def test_challenge_follows_the_method_setting(owner, settings):
    settings.STEP_UP_METHOD = f'{__name__}._always_sign_in_again'
    client = _session(owner, verified_seconds_ago=3600)
    response = client.get('/api/current-user/token')
    assert response.status_code == 403
    assert response.json()['display_context']['step_up']['method'] == 'reauthenticate'
