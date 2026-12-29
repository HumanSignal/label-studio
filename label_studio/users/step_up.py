"""Step-up authentication for actions that turn a browser session into a credential or a privilege.

A cookie session alone does not show that the person at the keyboard asked for the action: a
script running in the page sends the same cookie. So a request on a cookie session to one of these
endpoints must come within ``STEP_UP_MAX_AGE_SECONDS`` of a fresh proof of identity recorded in the
session, either a sign-in (password, SSO, LDAP) or a password confirmation at
``POST /api/current-user/step-up``. Each proof is stored with its source: ``ACCOUNT`` when Label Studio
checked it, or the id of the organization whose identity provider did. ``STEP_UP_CHALLENGE`` decides which
sources count for the organization the request acts on. Without one that counts, the request gets a 403
``step_up_required`` whose ``display_context.step_up`` tells the client how to prove identity:

* ``password``: confirm the password at ``POST /api/current-user/step-up``, then retry the request;
* ``reauthenticate``: sign in again at ``reauthenticate_url`` (SSO users, who have no password to confirm).
  An SSO sign-in counts only when the login view verified that the IdP checked credentials again
  (``mark_federated_login``); for SAML that is a ForceAuthn response to this session's request.

Requests authenticated with an API token are not affected: the caller already holds a credential.

Covered endpoints call ``require_step_up(request, organization)`` with the organization they write to, or
``require_step_up(request)`` when they hand out a credential of the account, which works in all its organizations.
The guard test ``users/tests/test_step_up_organization_argument.py`` fails when the organization is left out.
"""

import time

from core.utils.common import load_func
from django.conf import settings
from django.urls import reverse
from rest_framework import serializers, status
from rest_framework.authentication import SessionAuthentication
from rest_framework.exceptions import APIException

# {source: unix time}
SESSION_KEY = 'step_up_confirmations'

# Source of a proof that Label Studio checked itself, as opposed to an organization's identity provider
ACCOUNT = 'account'

METHOD_PASSWORD = 'password'
METHOD_REAUTHENTICATE = 'reauthenticate'


class StepUpRequired(APIException):
    status_code = status.HTTP_403_FORBIDDEN
    default_detail = 'Confirm your identity to continue.'
    default_code = 'step_up_required'

    def __init__(self, challenge):
        super().__init__()
        # custom_exception_handler forwards display_context to the response body
        self.display_context = {'step_up': challenge}


def is_cookie_session(request):
    """True when DRF authenticated the request from the Django session cookie, not from a token."""
    # JWTAuthenticationMiddleware sets request.user, which SessionAuthentication then reports as its own
    if getattr(getattr(request, '_request', request), 'is_jwt', False):
        return False
    return isinstance(getattr(request, 'successful_authenticator', None), SessionAuthentication)


def record_step_up(request, source):
    """``source``: ``ACCOUNT``, or the id of the organization whose identity provider checked the credentials."""
    confirmations = {key: at for key, at in _confirmations(request).items() if _is_recent(at)}
    request.session[SESSION_KEY] = {**confirmations, str(source): int(time.time())}


def mark_federated_login(request):
    """Call before ``login()`` for a sign-in in which Label Studio checked no credentials.

    An identity provider vouched for the user (SSO), or they are already signed in. The IdP may reuse its own
    session, so the sign-in only counts as a step-up when the login view has verified that the user re-entered
    credentials there, and then calls ``record_step_up``.
    """
    request.step_up_federated_login = True


def record_step_up_on_login(sender, request, user, **kwargs):
    """``user_logged_in`` receiver: a sign-in with credentials is a fresh proof of identity."""
    if request is None or not hasattr(request, 'session'):
        return
    if getattr(request, 'step_up_federated_login', False):
        return
    record_step_up(request, ACCOUNT)


def _confirmations(request):
    confirmations = request.session.get(SESSION_KEY)
    return confirmations if isinstance(confirmations, dict) else {}


def _is_recent(verified_at):
    return isinstance(verified_at, int) and 0 <= time.time() - verified_at <= settings.STEP_UP_MAX_AGE_SECONDS


def recent_sources(request):
    """Who vouched for the user in this session within ``STEP_UP_MAX_AGE_SECONDS``."""
    return {source for source, at in _confirmations(request).items() if _is_recent(at)}


def has_password(user):
    """Whether ``user`` has a password to confirm. Django reports an empty stored password as usable."""
    return bool(user.password) and user.has_usable_password()


def step_up_method(user):
    """``METHOD_PASSWORD`` if a password confirmation can count for ``user``. Overridden by ``STEP_UP_METHOD``."""
    return METHOD_PASSWORD if has_password(user) else METHOD_REAUTHENTICATE


def check_password(user, password):
    """Whether ``password`` is ``user``'s password. Overridden by ``STEP_UP_CHECK_PASSWORD``."""
    return bool(password) and user.check_password(password)


def step_up_challenge(request, organization, sources):
    """What the user still has to confirm to act on ``organization``, or None when ``sources`` are enough.

    ``organization`` is None for a credential of the account. Overridden by ``STEP_UP_CHALLENGE``.
    """
    if ACCOUNT in sources:
        return None
    return account_challenge(request.user)


def account_challenge(user):
    """Ask for the password, or for a new sign-in when it cannot count (``STEP_UP_METHOD``)."""
    method = load_func(settings.STEP_UP_METHOD)(user)
    return {'method': method, 'reauthenticate_url': reverse('user-reauthenticate')}


def require_step_up(request, organization=None):
    """Raise ``StepUpRequired`` unless the request is token-authenticated or the user recently confirmed their
    identity in a way that counts for ``organization``.

    ``organization``: the one the request acts on. None for a credential that works in all the user's organizations.
    """
    if not is_cookie_session(request):
        return
    challenge = load_func(settings.STEP_UP_CHALLENGE)(request, organization, recent_sources(request))
    if challenge:
        raise StepUpRequired(challenge)


def verify_password(request, password):
    """Record a step-up for the session after checking the caller's password."""
    if not is_cookie_session(request):
        raise serializers.ValidationError('Step-up applies to browser sessions; API token requests are not challenged')
    if load_func(settings.STEP_UP_METHOD)(request.user) != METHOD_PASSWORD:
        challenge = load_func(settings.STEP_UP_CHALLENGE)(request, request.user.active_organization, set())
        raise StepUpRequired(challenge)
    if not load_func(settings.STEP_UP_CHECK_PASSWORD)(request.user, password):
        raise serializers.ValidationError({'current_password': ['Incorrect password']})
    record_step_up(request, ACCOUNT)
