"""Credentials stay out of container and app logs at every log level."""

import logging
import os
import pathlib
import re
import subprocess

import pytest
from core.feature_flags import base as feature_flags

DEPLOY_DIR = pathlib.Path(__file__).resolve().parents[2] / 'deploy'
XTRACE = re.compile(r'^[^#]*\bset\s+(?:-\w+\s+)*(?:-\w*x|\$\{DEBUG:\+-x\}|-o\s+xtrace)', re.MULTILINE)
SECRET = 'marker-pw'


def test_deploy_scripts_do_not_trace_commands():
    scripts = list(DEPLOY_DIR.rglob('*.sh'))
    assert DEPLOY_DIR / 'docker-entrypoint.sh' in scripts

    assert [str(script) for script in scripts if XTRACE.search(script.read_text())] == []


@pytest.mark.parametrize('debug', ['true', 'false'])
def test_entrypoint_does_not_print_injected_variables(tmp_path, debug):
    env_file = tmp_path / 'inject.env'
    env_file.write_text(f'export POSTGRE_PASSWORD={SECRET}\n')

    result = subprocess.run(
        ['bash', str(DEPLOY_DIR / 'docker-entrypoint.sh'), 'sh', '-c', 'echo "length ${#POSTGRE_PASSWORD}"'],
        env={**os.environ, 'OPT_DIR': str(tmp_path), 'DEBUG': debug, 'ENV_INJECT_SOURCES': str(env_file)},
        capture_output=True,
        text=True,
        timeout=30,
    )

    assert f'length {len(SECRET)}' in result.stdout, result.stderr
    assert SECRET not in result.stdout + result.stderr


def test_feature_flag_client_setup_does_not_log_redis_password(settings, monkeypatch, caplog):
    settings.FEATURE_FLAGS_FROM_FILE = False
    settings.FEATURE_FLAGS_OFFLINE = False
    settings.FEATURE_FLAGS_API_KEY = 'sdk-key'
    settings.REDIS_LOCATION = f'redis://user:{SECRET}@redis-host:6379'
    store_urls = []
    monkeypatch.setattr(feature_flags.Redis, 'new_feature_store', lambda **kwargs: store_urls.append(kwargs['url']))
    monkeypatch.setattr(feature_flags.ldclient, 'set_config', lambda config: None)

    with caplog.at_level(logging.DEBUG, logger=feature_flags.logger.name):
        feature_flags._configure_client()

    assert store_urls == [settings.REDIS_LOCATION]
    assert 'Redis feature store' in caplog.text
    assert SECRET not in caplog.text


@pytest.mark.django_db
def test_new_user_token_is_not_logged(business_client, caplog):
    with caplog.at_level(logging.DEBUG):
        response = business_client.post('/api/current-user/reset-token/')

    assert response.status_code == 201
    assert 'New token for user' in caplog.text
    assert response.json()['token'] not in caplog.text


@pytest.mark.django_db
def test_new_invite_token_is_not_logged(business_client, caplog):
    with caplog.at_level(logging.DEBUG):
        response = business_client.post('/api/invite/reset-token')

    assert response.status_code == 201
    assert 'New token for organization' in caplog.text
    assert response.json()['token'] not in caplog.text


@pytest.mark.django_db
def test_import_url_is_not_logged(business_client, configured_project, settings, caplog):
    settings.VERSION_EDITION = 'Enterprise'  # the import runs as a job, whose setup logs the import source
    # Import URLs can be pre-signed. This one is too long, so the request stops before downloading it
    url = f'https://example.com/tasks.json?signature={SECRET}' + 'a' * 2048
    with caplog.at_level(logging.DEBUG):
        response = business_client.post(
            f'/api/projects/{configured_project.id}/import',
            data=f'url={url}',
            content_type='application/x-www-form-urlencoded',
        )

    assert response.status_code == 400
    assert 'Import from url' in caplog.text
    assert SECRET not in caplog.text
