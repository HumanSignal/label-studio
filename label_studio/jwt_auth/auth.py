import logging

from drf_spectacular.extensions import OpenApiAuthenticationExtension
from jwt_auth.enablement import JWT_FLAG, legacy_token_allowed
from rest_framework.authentication import TokenAuthentication
from rest_framework.exceptions import AuthenticationFailed

logger = logging.getLogger(__name__)


def _bind_identity_to_host(request, user, auth_kind):
    """No-op unless the LSE host-organization-domains app is installed (FIT-2969) --
    LSO must not hard-depend on LSE. Returns an HttpResponse to reject, or None."""
    try:
        from lse_organizations.domains.binding import bind_identity_to_host
    except ImportError:
        return None
    return bind_identity_to_host(request, user, auth_kind)


class TokenAuthenticationPhaseout(TokenAuthentication):
    """TokenAuthentication with features to help phase out legacy token auth

    Logs usage and triggers a 401 if legacy token auth is not enabled for the organization."""

    def authenticate(self, request):
        """Authenticate the request and log if successful."""
        from core.current_request import CurrentContext
        from core.feature_flags import flag_set

        auth_result = super().authenticate(request)

        # Update CurrentContext with authenticated user
        if auth_result is not None:
            user, _ = auth_result
            CurrentContext.set_user(user)

            # FIT-2969: reject (never remap) a legacy token whose user doesn't belong to
            # the request's host organization. bind_identity_to_host already logged the
            # specific reason; DRF authenticate() can only raise, not return a response,
            # so the detail here is intentionally the generic constant (the response body
            # a client actually sees, on any auth_kind, is always this same string --
            # see lse_organizations.domains.binding.IDENTITY_NOT_IN_HOST_ORGANIZATION).
            rejection = _bind_identity_to_host(request, user, 'legacy_token')
            if rejection is not None:
                raise AuthenticationFailed('identity_not_in_host_organization')

        JWT_ACCESS_TOKEN_ENABLED = flag_set(JWT_FLAG)
        if JWT_ACCESS_TOKEN_ENABLED and (auth_result is not None):
            user, _ = auth_result
            org = self._get_organization(user)
            org_id = org.id if org else None

            # raise 401 if legacy API token auth disabled (i.e. this token is no longer valid)
            if not legacy_token_allowed(org, flag_enabled=JWT_ACCESS_TOKEN_ENABLED):
                raise AuthenticationFailed(
                    'Authentication token no longer valid: legacy token authentication has been disabled for this organization'
                )

            logger.info(
                'Legacy token authentication used',
                extra={'user_id': user.id, 'organization_id': org_id, 'endpoint': request.path},
            )
        return auth_result

    def _get_organization(self, user):
        """Organization whose legacy token setting decides whether the token is accepted."""
        return user.active_organization


class JWTAuthScheme(OpenApiAuthenticationExtension):
    target_class = 'jwt_auth.auth.TokenAuthenticationPhaseout'
    name = 'Token'

    def get_security_definition(self, auto_schema):
        return {
            'type': 'apiKey',
            'name': 'Authorization',
            'in': 'header',
            'description': 'The token (or API key) must be passed as a request header. '
            'You can find your user token on the User Account page in Label Studio. Example: '
            '<br><pre><code class="language-bash">'
            'curl https://label-studio-host/api/projects -H "Authorization: Token [your-token]"'
            '</code></pre>',
            'x-fern-header': {
                'name': 'api_key',
                'env': 'LABEL_STUDIO_API_KEY',
                'prefix': 'Token ',
            },
        }
