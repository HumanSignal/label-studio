"""Whether an organization still accepts API credentials of a given kind.

One definition shared by the places that turn a credential into ``request.user``:
``JWTAuthenticationMiddleware`` (JWT / PAT), ``TokenAuthenticationPhaseout`` (legacy
token), and the LSE portal-host token path (``lse_organizations.domains.binding``),
which must not accept a credential the organization itself would reject.
"""

JWT_FLAG = 'fflag__feature_develop__prompts__dia_1829_jwt_token_auth'


def jwt_access_allowed(user, organization, *, flag_enabled=None) -> bool:
    """A JWT access token / PAT may authenticate ``user`` against ``organization``.

    ``flag_enabled`` lets a caller that already evaluated the flag pass the result.
    """
    if flag_enabled is None:
        from core.feature_flags import flag_set

        flag_enabled = flag_set(JWT_FLAG, user=user)
    return bool(flag_enabled and organization is not None and organization.jwt.api_tokens_enabled)


def legacy_token_allowed(organization, *, flag_enabled=None) -> bool:
    """A legacy DRF token may authenticate against ``organization``.

    Legacy tokens stay valid while the JWT flag is off or there is no organization to
    consult (today's behavior). ``flag_enabled`` lets a caller that already evaluated the
    flag pass the result.
    """
    if flag_enabled is None:
        from core.feature_flags import flag_set

        flag_enabled = flag_set(JWT_FLAG)
    if not flag_enabled:
        return True
    return organization is None or bool(organization.jwt.legacy_api_tokens_enabled)
