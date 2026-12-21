"""Tests for FIT-2966: ML backend train/predict/setup payloads carry the org origin as
``hostname`` (routed through ``core.utils.org_urls.get_org_origin()``), instead of reading
``settings.HOSTNAME`` directly. LSO itself has no per-org domain concept, so with no resolver
configured (the LSO default), behavior is byte-for-byte identical to before this ticket --
including the ``http://localhost:<INTERNAL_PORT>`` fallback when HOSTNAME is empty.
"""

from unittest.mock import patch

import pytest
from io_storages.tests import fake_org_resolver
from ml.api_connector import MLApi
from projects.tests.factories import ProjectFactory
from rest_framework.authtoken.models import Token

RESOLVER_TARGET = fake_org_resolver.RESOLVER_TARGET


@pytest.fixture(autouse=True)
def _clear_fake_org_origins():
    fake_org_resolver.clear()
    yield
    fake_org_resolver.clear()


@pytest.fixture
def ml_api():
    return MLApi(url='http://ml-backend:9090')


@pytest.mark.django_db
class TestPredictPayloadHostname:
    def test_flag_off_matches_hostname(self, settings, ml_api):
        settings.HOSTNAME = 'http://localhost:8080'
        project = ProjectFactory()

        request = ml_api._prep_prediction_req(tasks=[], project=project)

        assert request['params']['hostname'] == 'http://localhost:8080'

    def test_flag_off_empty_hostname_falls_back_to_internal_port(self, settings, ml_api):
        settings.HOSTNAME = ''
        settings.INTERNAL_PORT = '8080'
        project = ProjectFactory()

        request = ml_api._prep_prediction_req(tasks=[], project=project)

        assert request['params']['hostname'] == 'http://localhost:8080'

    def test_delegates_to_org_resolver(self, settings, ml_api):
        settings.HOSTNAME = 'http://localhost:8080'
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        project = ProjectFactory()
        fake_org_resolver.register_org_origin(project.organization, 'https://acme.example.com')

        request = ml_api._prep_prediction_req(tasks=[], project=project)

        assert request['params']['hostname'] == 'https://acme.example.com'


@pytest.mark.django_db
class TestTrainPayloadHostname:
    """The webhook-based training branch (behind a separate flag, defaulted True in test
    settings) doesn't build this payload at all -- force the plain training-request branch."""

    def test_flag_off_matches_hostname(self, settings, ml_api):
        settings.HOSTNAME = 'http://localhost:8080'
        project = ProjectFactory()

        with (
            patch('ml.api_connector.flag_set', return_value=False),
            patch.object(ml_api, '_request', return_value=None) as mock_request,
        ):
            ml_api.train(project)

        _, request = mock_request.call_args[0][:2]
        assert request['hostname'] == 'http://localhost:8080'

    def test_delegates_to_org_resolver(self, settings, ml_api):
        settings.HOSTNAME = 'http://localhost:8080'
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        project = ProjectFactory()
        fake_org_resolver.register_org_origin(project.organization, 'https://acme.example.com')

        with (
            patch('ml.api_connector.flag_set', return_value=False),
            patch.object(ml_api, '_request', return_value=None) as mock_request,
        ):
            ml_api.train(project)

        _, request = mock_request.call_args[0][:2]
        assert request['hostname'] == 'https://acme.example.com'


@pytest.mark.django_db
class TestSetupPayloadHostname:
    def test_flag_off_matches_hostname(self, settings, ml_api):
        settings.HOSTNAME = 'http://localhost:8080'
        project = ProjectFactory()
        Token.objects.get_or_create(user=project.created_by)

        with patch.object(ml_api, '_request', return_value=None) as mock_request:
            ml_api.setup(project)

        _, kwargs = mock_request.call_args
        assert kwargs['request']['hostname'] == 'http://localhost:8080'

    def test_delegates_to_org_resolver(self, settings, ml_api):
        settings.HOSTNAME = 'http://localhost:8080'
        settings.ORGANIZATION_ORIGIN_RESOLVER = RESOLVER_TARGET
        project = ProjectFactory()
        Token.objects.get_or_create(user=project.created_by)
        fake_org_resolver.register_org_origin(project.organization, 'https://acme.example.com')

        with patch.object(ml_api, '_request', return_value=None) as mock_request:
            ml_api.setup(project)

        _, kwargs = mock_request.call_args
        assert kwargs['request']['hostname'] == 'https://acme.example.com'
