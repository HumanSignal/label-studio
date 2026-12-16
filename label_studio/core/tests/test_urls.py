import pytest
from django.urls import NoReverseMatch, reverse


@pytest.mark.django_db
@pytest.mark.parametrize('path', ['/api-auth/login/', '/api-auth/logout/'])
@pytest.mark.parametrize('method', ['get', 'post'])
def test_drf_browsable_api_auth_routes_are_not_mounted(client, path, method):
    """Sign-in goes through the app's own login views only; DRF's login and logout pages are not served."""
    response = getattr(client, method)(path, {'username': 'user@example.org', 'password': 'not-a-password'})
    assert response.status_code == 404


@pytest.mark.parametrize('name', ['rest_framework:login', 'rest_framework:logout'])
def test_drf_browsable_api_auth_url_names_are_not_registered(name):
    with pytest.raises(NoReverseMatch):
        reverse(name)
