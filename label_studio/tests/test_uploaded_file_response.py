import pytest


@pytest.mark.django_db
@pytest.mark.parametrize(
    'path',
    [
        '/data/upload/1/does-not-exist.png',
        '/data/upload/..%2f..%2fetc%2fpasswd',
        '/data/upload/%2e%2e/%2e%2e/etc/passwd',
    ],
)
def test_unknown_uploaded_file_returns_404(setup_project_dialog, path):
    response = setup_project_dialog.get(path)
    assert response.status_code == 404
