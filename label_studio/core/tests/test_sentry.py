"""Verify init_sentry() disables outbound trace header propagation (FIT-3941, FIT-3282).

Since sentry-sdk 2.69, Boto3Integration signs sentry-trace/baggage into AWS SigV4
(SignedHeaders) and StdlibIntegration appends them on the wire for any URL matching
trace_propagation_targets (which defaults to ['.*']). Pinning trace_propagation_targets=[]
prevents SigV4 breakage on S3-compatible gateways and avoids leaking internal trace context.
"""

import pytest
import sentry_sdk
from core.utils.sentry import init_sentry
from django.test import override_settings
from sentry_sdk.tracing_utils import should_propagate_trace


@override_settings(
    SENTRY_DSN='https://public@o0.ingest.sentry.io/0',
    SENTRY_RATE=0.1,
    SENTRY_ENVIRONMENT='test',
    SENTRY_REDIS_ENABLED=False,
)
@pytest.mark.parametrize(
    'url',
    [
        'https://my-bucket.s3.amazonaws.com/task.json',
        'https://iwbqsvavpjrxmctzjfzt.storage.supabase.co/storage/v1/s3/ls-test',
        'https://external.example.com/webhook',
    ],
)
def test_init_sentry_disables_outbound_trace_propagation(monkeypatch, url):
    """init_sentry() pins trace_propagation_targets=[] so no outbound request gets Sentry headers."""
    recorded = {}
    monkeypatch.setattr(sentry_sdk, 'init', lambda **kw: recorded.update(kw))
    monkeypatch.setattr(sentry_sdk.scope, 'add_global_event_processor', lambda fn: None)

    init_sentry('label-studio', '1.0.0')

    assert 'trace_propagation_targets' in recorded
    assert recorded['trace_propagation_targets'] == []
    client = sentry_sdk.Client(
        dsn=None,
        default_integrations=False,
        auto_enabling_integrations=False,
        trace_propagation_targets=recorded['trace_propagation_targets'],
    )
    assert should_propagate_trace(client, url) is False
