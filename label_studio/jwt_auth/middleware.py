import logging

from django.contrib.auth import get_user_model
from django.http import JsonResponse
from jwt_auth.enablement import jwt_access_allowed
from rest_framework import status

logger = logging.getLogger(__name__)

User = get_user_model()


def _bind_identity_to_host(request, user, auth_kind):
    """No-op unless the LSE host-organization-domains app is installed (FIT-2969) --
    LSO must not hard-depend on LSE. Returns an HttpResponse to reject, or None."""
    try:
        from lse_organizations.domains.binding import bind_identity_to_host
    except ImportError:
        return None
    return bind_identity_to_host(request, user, auth_kind)


class JWTAuthenticationMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    @staticmethod
    def _has_bearer_jwt_token(request):
        """Check if the Authorization header carries a Bearer token with JWT structure."""
        from jwt_auth.token_format import is_jwt_formatted

        header = request.META.get('HTTP_AUTHORIZATION', '')
        parts = header.split()
        if len(parts) != 2 or parts[0].lower() != 'bearer':
            return False
        return is_jwt_formatted(parts[1])

    def __call__(self, request):
        from core.feature_flags import flag_set
        from rest_framework_simplejwt.authentication import JWTAuthentication
        from rest_framework_simplejwt.exceptions import AuthenticationFailed, InvalidToken, TokenError

        # Default: no embed project scope
        request.embed_project_id = None

        if not self._has_bearer_jwt_token(request):
            return self.get_response(request)

        try:
            user_and_token = JWTAuthentication().authenticate(request)
            if user_and_token:
                user = User.objects.get(pk=user_and_token[0].pk)

                # FIT-2969: bind before reading org JWT settings. A successful bind
                # stamps active_organization to the host org; api_tokens_enabled (and
                # PAT TTL, which reads the same attribute later) must come from that
                # org, not whatever active_organization was stored in the database.
                # A mismatch rejects the request instead of authenticating it.
                rejection = _bind_identity_to_host(request, user, 'jwt')
                if rejection is not None:
                    return rejection

                JWT_ACCESS_TOKEN_ENABLED = flag_set(
                    'fflag__feature_develop__prompts__dia_1829_jwt_token_auth', user=user
                )
                if JWT_ACCESS_TOKEN_ENABLED and user.active_organization is None:
                    logger.info('JWT authentication failed: user has no active organization')
                    return JsonResponse({'detail': 'User not found'}, status=status.HTTP_401_UNAUTHORIZED)
                if jwt_access_allowed(user, user.active_organization, flag_enabled=JWT_ACCESS_TOKEN_ENABLED):
                    request.user = user
                    request.is_jwt = True

                    # Extract embed project scope from token claims
                    validated_token = user_and_token[1]
                    embed_project_id = validated_token.get('embed_project_id')
                    if embed_project_id is not None:
                        request.embed_project_id = int(embed_project_id)
        except User.DoesNotExist:
            logger.info('JWT authentication failed: User no longer exists')
            return JsonResponse({'detail': 'User not found'}, status=status.HTTP_401_UNAUTHORIZED)
        except (AuthenticationFailed, InvalidToken, TokenError) as e:
            logger.info('JWT authentication failed: %s', e)
        return self.get_response(request)
