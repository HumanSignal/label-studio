"""Absolute URL construction from the organization's primary domain (FIT-2965).

Replaces three previously-inconsistent origin sources used by emails and the
event bus:
  - ``settings.HOSTNAME`` -- empty on SaaS.
  - ``request.get_host()`` / ``request.build_absolute_uri()`` -- trusts an
    attacker-controlled ``Host`` header while ``ALLOWED_HOSTS = '*'``.
  - the event bus's own ``url_origin`` field, computed ad hoc per call site.

``get_org_origin()`` / ``build_org_url()`` are the single choke point going
forward. LSO itself has no notion of per-org domains (that's an LSE-only
concept -- see ``lse_organizations/domains``), so the default resolver here
just returns ``settings.HOSTNAME`` regardless of ``organization``. LSE
overrides ``settings.ORGANIZATION_ORIGIN_RESOLVER`` with a resolver that
consults ``OrganizationDomain`` / ``host_enforcement_enabled(org)`` (FIT-2961)
-- see ``lse_organizations/domains/origins.py``.
"""

import logging

from core.current_request import CurrentContext
from django.conf import settings
from django.utils.module_loading import import_string

logger = logging.getLogger(__name__)


def _default_resolver(organization=None) -> str:
    """LSO default resolver: HOSTNAME, ignoring ``organization`` (no per-org domains in OSS)."""
    return settings.HOSTNAME or ''


def get_org_origin(organization=None) -> str:
    """Return the origin (``scheme://host``, no trailing slash) to use for ``organization``'s links.

    Delegates to ``settings.ORGANIZATION_ORIGIN_RESOLVER`` (a dotted path to a
    callable of the form ``resolver(organization=None) -> str``). LSO leaves
    this setting unset and always gets ``settings.HOSTNAME``; LSE points it at
    ``lse_organizations.domains.origins.resolve_org_origin``, which returns the
    org's primary domain when host enforcement is enabled for it and falls
    back to ``settings.HOSTNAME`` otherwise.

    ``organization`` may be ``None`` (e.g. no org could be resolved) -- the
    resolver is expected to fall back gracefully in that case too.
    """
    resolver_path = getattr(settings, 'ORGANIZATION_ORIGIN_RESOLVER', None)
    if not resolver_path:
        return _default_resolver(organization)

    # Memoize per request for an explicit organization: a task list page resolves the origin once
    # per uploaded file, and the LSE resolver runs an uncached membership query when host
    # enforcement is on. Outside a request (jobs, commands, tests) request_cache() is None.
    # Without an organization the answer depends on CurrentContext, which can change mid-request.
    memo = CurrentContext.request_cache('org_origin') if organization is not None else None
    memo_key = getattr(organization, 'id', None) or getattr(organization, 'pk', None) or organization
    if memo is not None and memo_key in memo:
        return memo[memo_key]

    try:
        resolver = import_string(resolver_path)
    except ImportError:
        logger.exception(
            'ORGANIZATION_ORIGIN_RESOLVER=%r could not be imported; falling back to HOSTNAME', resolver_path
        )
        return _default_resolver(organization)

    try:
        origin = resolver(organization)
    except Exception:
        logger.exception('ORGANIZATION_ORIGIN_RESOLVER=%r raised; falling back to HOSTNAME', resolver_path)
        return _default_resolver(organization)

    origin = origin or ''
    if memo is not None:
        memo[memo_key] = origin
    return origin


def join_origin_and_path(origin: str, path: str) -> str:
    """Join an origin and a path without doubling a subpath prefix.

    On-prem installs set ``FORCE_SCRIPT_NAME`` (for example ``/ls``) and include
    that prefix in ``settings.HOSTNAME``. Paths from ``reverse()`` include it
    too. Concatenating both yields ``/ls/ls/...`` while the flag is off and the
    origin is still ``HOSTNAME``. When the origin already ends with the script
    name, drop that prefix from ``path``.
    """
    origin = (origin or '').rstrip('/')
    if not path:
        return origin
    if not path.startswith('/'):
        path = f'/{path}'
    script_name = (getattr(settings, 'FORCE_SCRIPT_NAME', '') or '').rstrip('/')
    if script_name and origin.endswith(script_name) and (path == script_name or path.startswith(f'{script_name}/')):
        path = path[len(script_name) :] or ''
    return f'{origin}{path}'


def build_org_url(path: str, organization=None) -> str:
    """Join ``get_org_origin(organization)`` with ``path`` (``path`` should start with ``'/'``)."""
    return join_origin_and_path(get_org_origin(organization), path)


def get_org_origin_or(organization, fallback: str) -> str:
    """Like ``get_org_origin()``, but returns ``fallback`` instead of ``settings.HOSTNAME`` when
    the resolver falls back (flag off, no org, on-prem legacy mode, ...) -- FIT-2966.

    For call sites migrating off a request-derived origin (e.g.
    ``request.build_absolute_uri('/')``, as in ``data_export``) where the flag-off acceptance
    criterion requires reproducing that exact prior value byte-for-byte, rather than
    ``settings.HOSTNAME`` (which may differ, e.g. empty on SaaS while the request's Host is not).

    Delegates to ``settings.ORGANIZATION_ORIGIN_OR_RESOLVER`` (a dotted path to a callable of the
    form ``resolver(organization, fallback) -> str``). LSO leaves this unset and always returns
    ``fallback`` -- LSO has no per-org domain concept, so the request-derived origin already is
    today's behavior. LSE points this at ``lse_organizations.domains.origins.org_origin_or``.
    """
    resolver_path = getattr(settings, 'ORGANIZATION_ORIGIN_OR_RESOLVER', None)
    if not resolver_path:
        return fallback

    try:
        resolver = import_string(resolver_path)
    except ImportError:
        logger.exception(
            'ORGANIZATION_ORIGIN_OR_RESOLVER=%r could not be imported; falling back to %r',
            resolver_path,
            fallback,
        )
        return fallback

    try:
        return resolver(organization, fallback)
    except Exception:
        logger.exception('ORGANIZATION_ORIGIN_OR_RESOLVER=%r raised; falling back to %r', resolver_path, fallback)
        return fallback


def build_org_url_or(path: str, organization, fallback_origin: str) -> str:
    """Join ``get_org_origin_or(organization, fallback_origin)`` with ``path``."""
    return join_origin_and_path(get_org_origin_or(organization, fallback_origin), path)
