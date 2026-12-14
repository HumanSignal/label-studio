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

    return origin or ''


def build_org_url(path: str, organization=None) -> str:
    """Join ``get_org_origin(organization)`` with ``path`` (``path`` should start with ``'/'``)."""
    return f'{get_org_origin(organization)}{path}'
