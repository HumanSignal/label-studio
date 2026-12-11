"""LaunchDarkly SDK 9 integration: evaluation contexts and the uWSGI postfork hook."""

import importlib.util
import json
import sys
import types
from unittest.mock import MagicMock, patch

import pytest
from django.contrib.auth.models import AnonymousUser
from ldclient import LDClient
from ldclient.config import Config
from ldclient.integrations import Files

from label_studio.core.feature_flags import base
from label_studio.core.feature_flags.base import _register_uwsgi_postfork, flag_set_for_org_id
from label_studio.core.feature_flags.utils import get_user_repr


@pytest.mark.django_db
def test_user_context_keeps_attribute_names_used_by_flag_rules():
    """The attribute names must stay the ones LaunchDarkly targeting rules already use."""
    from organizations.tests.factories import OrganizationFactory
    from users.tests.factories import UserFactory

    owner = UserFactory()
    org = OrganizationFactory(created_by=owner)
    user = UserFactory(active_organization=org)

    context = get_user_repr(user)

    assert context.valid
    assert context.kind == 'user'
    assert context.key == user.email
    assert context.get('email') == user.email
    assert context.get('organization') == owner.email
    assert context.get('organization_id') == org.id


def test_anonymous_user_context_is_valid():
    context = get_user_repr(AnonymousUser())

    assert context.valid
    assert context.get('organization_id') is None


@pytest.fixture
def org_targeted_client(tmp_path):
    """A real SDK client whose only flag is on for organization_id 123 and off otherwise."""
    flag_key = 'fflag_test_org_targeting'
    flags = {
        'flags': {
            flag_key: {
                'key': flag_key,
                'on': True,
                'version': 1,
                'variations': [False, True],
                'fallthrough': {'variation': 0},
                'offVariation': 0,
                'rules': [
                    {
                        'id': 'rule-org',
                        'variation': 1,
                        'clauses': [
                            {
                                'contextKind': 'user',
                                'attribute': 'organization_id',
                                'op': 'in',
                                'values': [123],
                                'negate': False,
                            }
                        ],
                    }
                ],
            }
        }
    }
    path = tmp_path / 'flags.json'
    path.write_text(json.dumps(flags))
    client = LDClient(
        Config('sdk-key', update_processor_class=Files.new_data_source(paths=[str(path)]), send_events=False)
    )
    assert client.is_initialized()
    yield flag_key, client
    client.close()


def test_flag_set_for_org_id_matches_targeting_rule(org_targeted_client, monkeypatch, settings):
    """A targeting rule on organization_id must match through a real SDK client (a bad context returns the default)."""
    flag_key, client = org_targeted_client
    settings.FEATURE_FLAGS_DEFAULT_VALUE = False
    monkeypatch.delenv(flag_key, raising=False)
    monkeypatch.setattr(base, 'client', client)

    assert flag_set_for_org_id(flag_key, 123) is True
    assert flag_set_for_org_id(flag_key, 456) is False


def _fake_uwsgi(opt, worker_id=0):
    fake = types.ModuleType('uwsgi')
    fake.opt = opt
    fake.worker_id = lambda: worker_id
    return fake


def test_postfork_hook_registered_in_preforking_master():
    decorators = types.ModuleType('uwsgidecorators')
    decorators.postfork = MagicMock()
    fake_client = MagicMock()

    with (
        patch.dict(sys.modules, {'uwsgi': _fake_uwsgi({'master': True}), 'uwsgidecorators': decorators}),
        patch('ldclient.get', return_value=fake_client),
    ):
        _register_uwsgi_postfork()
        decorators.postfork.assert_called_once()
        hook = decorators.postfork.call_args.args[0]
        hook()

    fake_client.postfork.assert_called_once_with()


@pytest.mark.parametrize(
    'opt, worker_id',
    [
        ({'lazy-apps': True}, 0),
        ({'lazy-apps': b'true'}, 0),
        ({'lazy': True}, 0),
        ({}, 2),  # already running in a worker: the client was created after the fork
    ],
)
def test_postfork_hook_not_registered_when_app_loads_in_workers(opt, worker_id):
    decorators = types.ModuleType('uwsgidecorators')
    decorators.postfork = MagicMock()

    with patch.dict(sys.modules, {'uwsgi': _fake_uwsgi(opt, worker_id), 'uwsgidecorators': decorators}):
        _register_uwsgi_postfork()

    decorators.postfork.assert_not_called()


def test_second_import_reuses_the_configured_client():
    """The module is imported as both core.feature_flags.base and label_studio.core.feature_flags.base.

    The second import must not reconfigure LaunchDarkly (that closes the client the first copy holds) nor register
    a second postfork hook (that starts every client thread twice in each worker).
    """
    spec = importlib.util.spec_from_file_location('label_studio.core.feature_flags._base_second_copy', base.__file__)
    second_copy = importlib.util.module_from_spec(spec)
    decorators = types.ModuleType('uwsgidecorators')
    decorators.postfork = MagicMock()

    with (
        patch('ldclient.set_config') as set_config,
        patch.dict(sys.modules, {'uwsgi': _fake_uwsgi({'master': True}), 'uwsgidecorators': decorators}),
    ):
        spec.loader.exec_module(second_copy)

    set_config.assert_not_called()
    decorators.postfork.assert_not_called()
    assert second_copy.client is base.client


def test_postfork_hook_skipped_outside_uwsgi():
    with patch.dict(sys.modules, {'uwsgi': None}):
        _register_uwsgi_postfork()  # ImportError is swallowed
