"""Shared fake ``ORGANIZATION_ORIGIN_RESOLVER`` / ``ORGANIZATION_ORIGIN_OR_RESOLVER`` target for
FIT-2966 tests, standing in for LSE's real per-org resolver (``lse_organizations.domains.origins``).

Deliberately NOT named ``test_*.py`` / ``*_tests.py`` (pytest's ``python_files`` collection
pattern) -- a resolver referenced by dotted path through ``django.utils.module_loading.import_string``
must be imported exactly once. A module that pytest ALSO collects as a test file gets imported a
second time under a separate module object (pytest's rootdir-relative collection import vs
``import_string``'s package-qualified import), which silently split this module's registry in
two: the test's mutations never became visible to the resolver ``import_string`` actually called.
See git history on this file for the debug session that found it.
"""

from django.conf import settings

ORG_ORIGINS: dict = {}


def register_org_origin(organization, origin):
    ORG_ORIGINS[organization.id] = origin


def clear():
    ORG_ORIGINS.clear()


def fake_org_resolver(organization=None):
    """Stands in for ``lse_organizations.domains.origins.resolve_org_origin``: registered org ->
    its fake origin, otherwise falls back to HOSTNAME (mirroring the real resolver's fallback).

    Also mirrors the real resolver's CurrentContext fallback (FIT-2919/FIT-2965): when no
    explicit organization is passed, consult ``CurrentContext.get_organization_id()`` -- this is
    what call sites with no model/request object in scope (e.g. ``core.storage.StorageProxyMixin``)
    rely on.
    """
    from core.current_request import CurrentContext

    org_id = getattr(organization, 'id', organization)
    if org_id is None:
        org_id = CurrentContext.get_organization_id()
    return ORG_ORIGINS.get(org_id, settings.HOSTNAME or '')


def fake_org_origin_or_resolver(organization, fallback):
    """Stands in for ``lse_organizations.domains.origins.org_origin_or``."""
    org_id = getattr(organization, 'id', organization)
    return ORG_ORIGINS.get(org_id, fallback)


RESOLVER_TARGET = 'io_storages.tests.fake_org_resolver.fake_org_resolver'
OR_RESOLVER_TARGET = 'io_storages.tests.fake_org_resolver.fake_org_origin_or_resolver'
