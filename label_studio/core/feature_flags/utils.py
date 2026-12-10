from django.core.exceptions import ObjectDoesNotExist
from ldclient import Context


def _user_context(key, organization, organization_id, email=None):
    """A LaunchDarkly ``user`` context with the attributes flag rules target."""
    builder = Context.builder(key).kind('user')
    if email is not None:
        builder.set('email', email)
    builder.set('organization', organization)
    builder.set('organization_id', organization_id)
    return builder.build()


def _organization_owner_email(organization):
    """Email of the organization's owner, or None when it has no owner.

    created_by is SET_NULL, so an orphaned organization has no owner. The owner can also be deleted
    after the organization was loaded (the row still holds the old created_by_id), which raises
    DoesNotExist on access.
    """
    if organization.created_by_id is None:
        return None
    try:
        return organization.created_by.email
    except ObjectDoesNotExist:
        return None


def get_user_repr(user):
    """LaunchDarkly context for a user: keyed by email, with their active organization."""
    if user.is_anonymous:
        return _user_context(str(user), None, None)
    organization = user.active_organization
    if organization is None:
        return _user_context(user.email, None, None, email=user.email)
    return _user_context(user.email, _organization_owner_email(organization), organization.id, email=user.email)


def get_user_repr_from_organization(organization):
    """LaunchDarkly context for an organization, keyed by its owner's email.

    An organization without an owner is keyed ``organization:<id>``, as in ``get_user_repr_from_organization_id``.
    """
    if organization is None:
        return _user_context('none', None, None)

    email = _organization_owner_email(organization)
    return _user_context(email or f'organization:{organization.id}', email, organization.id)


def get_user_repr_from_organization_id(organization_id):
    """Build an organization-targeting context without loading its owner.

    Unlike ``get_user_repr_from_organization``, the key is synthetic (``organization:<id>``) and the
    ``organization`` attribute (owner email) is ``None``: LaunchDarkly rules for flags evaluated through
    ``flag_set_for_org_id`` must target the ``organization_id`` attribute, not ``organization``. Each organization
    evaluated this way appears as one new LaunchDarkly context.
    """
    return _user_context(f'organization:{organization_id}', None, organization_id)
