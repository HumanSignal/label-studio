import logging

import ldclient
from django.conf import settings
from django.contrib.auth.models import AnonymousUser
from ldclient import Context
from ldclient.config import Config, HTTPConfig
from ldclient.feature_store import CacheConfig
from ldclient.integrations import Files, Redis

from label_studio.core.current_request import get_current_request
from label_studio.core.utils.common import load_func
from label_studio.core.utils.io import find_node
from label_studio.core.utils.params import get_all_env_with_prefix, get_bool_env

from .stale_feature_flags import STALE_FEATURE_FLAGS

logger = logging.getLogger(__name__)

get_user_repr = load_func(settings.FEATURE_FLAGS_GET_USER_REPR)
get_user_repr_from_organization = load_func(settings.FEATURE_FLAGS_GET_USER_REPR_FROM_ORGANIZATION)
get_user_repr_from_organization_id = load_func(settings.FEATURE_FLAGS_GET_USER_REPR_FROM_ORGANIZATION_ID)


def get_feature_file_path():
    package_name = 'label_studio' if settings.VERSION_EDITION == 'Community' else 'label_studio_enterprise'
    if settings.FEATURE_FLAGS_FILE.startswith('/'):
        return settings.FEATURE_FLAGS_FILE
    else:
        return find_node(package_name, settings.FEATURE_FLAGS_FILE, 'file')


def _configure_client():
    """Set the configuration of the shared LaunchDarkly client (``ldclient.get()``)."""
    if settings.FEATURE_FLAGS_FROM_FILE:
        # Feature flags from file
        if not settings.FEATURE_FLAGS_FILE:
            raise ValueError(
                'When "FEATURE_FLAGS_FROM_FILE" is set, you have to specify a valid path for feature flags file, e.g.'
                'FEATURE_FLAGS_FILE=my_flags.yml'
            )

        feature_flags_file = get_feature_file_path()

        logger.info(f'Read flags from file {feature_flags_file}')
        data_source = Files.new_data_source(paths=[feature_flags_file])
        config = Config(
            sdk_key=settings.FEATURE_FLAGS_API_KEY or 'whatever', update_processor_class=data_source, send_events=False
        )
        ldclient.set_config(config)
    elif settings.FEATURE_FLAGS_OFFLINE:
        # On-prem usage, without feature flags file
        ldclient.set_config(Config(settings.FEATURE_FLAGS_API_KEY or 'whatever', offline=True))
    else:
        # Production usage
        if hasattr(settings, 'REDIS_LOCATION'):
            logger.debug(f'Set LaunchDarkly config with Redis feature store at {settings.REDIS_LOCATION}')
            store_kwargs = {
                'url': settings.REDIS_LOCATION,
                'prefix': 'feature-flags',
                'caching': CacheConfig(expiration=30),
            }
            if settings.REDIS_LOCATION.startswith('rediss'):
                store_kwargs['redis_opts'] = settings.REDIS_SSL_SETTINGS
            store = Redis.new_feature_store(**store_kwargs)
            ldclient.set_config(
                Config(settings.FEATURE_FLAGS_API_KEY, feature_store=store, http=HTTPConfig(connect_timeout=5))
            )
        else:
            logger.debug('Set LaunchDarkly config without Redis...')
            ldclient.set_config(Config(settings.FEATURE_FLAGS_API_KEY, http=HTTPConfig(connect_timeout=5)))


def _register_uwsgi_postfork():
    """Reinitialize the LaunchDarkly client in each uWSGI worker.

    Without ``lazy-apps`` uWSGI loads the app in the master and forks the workers, and the client's background
    threads (flag updates, events) do not survive the fork. ``postfork()`` restarts them in every worker.
    """
    try:
        import uwsgi
    except ImportError:
        return

    def enabled(option):
        value = uwsgi.opt.get(option, False)
        if isinstance(value, bytes):
            value = value.decode()
        return bool(value) and str(value).lower() not in ('false', '0', 'no', 'off')

    if enabled('lazy-apps') or enabled('lazy') or uwsgi.worker_id() != 0:
        # The app is loaded in each worker after the fork, so the client is already fresh there.
        return
    try:
        import uwsgidecorators

        uwsgidecorators.postfork(lambda: ldclient.get().postfork())
    except Exception:
        logger.exception('Failed to register LaunchDarkly postfork hook; flags will not update in uWSGI workers')


# This module is imported under two names (``core.feature_flags.base`` and ``label_studio.core.feature_flags.base``),
# so its body runs twice. Configure the shared client and register the postfork hook once per process: a second
# ``set_config`` would close the client the first copy holds, and a second hook would start every client thread twice.
_CONFIGURED_MARKER = '_label_studio_feature_flags_configured'
if not getattr(ldclient, _CONFIGURED_MARKER, False):
    _configure_client()
    _register_uwsgi_postfork()
    setattr(ldclient, _CONFIGURED_MARKER, True)
client = ldclient.get()


def _evaluate_flag(feature_flag, context, override_system_default=None):
    if feature_flag in STALE_FEATURE_FLAGS:
        return STALE_FEATURE_FLAGS[feature_flag]

    env_value = get_bool_env(feature_flag, default=None)
    if env_value is not None:
        return env_value
    if override_system_default is not None:
        system_default = override_system_default
    else:
        system_default = settings.FEATURE_FLAGS_DEFAULT_VALUE
    return client.variation(feature_flag, context, system_default)


def flag_set(feature_flag, user=None, override_system_default=None, organization=None, organization_attributes=None):
    """Evaluate a feature flag for a user or organization context.

    ``organization_attributes`` adds top-level attributes to the organization context (e.g. ``early_adopter``) for
    callers whose flag rules need them and who already pay for reading them. Plain organization evaluations stay
    free of any extra lookup.
    """
    if feature_flag in STALE_FEATURE_FLAGS:
        return STALE_FEATURE_FLAGS[feature_flag]

    if user is None:
        user = AnonymousUser
    elif user == 'auto':
        user = AnonymousUser
        request = get_current_request()
        if request and getattr(request, 'user', None) and request.user.is_authenticated:
            user = request.user

    if organization is None:
        context = get_user_repr(user)
    else:
        context = get_user_repr_from_organization(organization)
        if organization_attributes:
            builder = Context.builder_from_context(context)
            for name, value in organization_attributes.items():
                builder.set(name, value)
            context = builder.build()

    return _evaluate_flag(feature_flag, context, override_system_default)


def flag_set_for_org_id(feature_flag, organization_id, override_system_default=None):
    """Evaluate an organization-targeted flag without loading an organization owner.

    Target rollout rules at the ``organization_id`` attribute; see ``get_user_repr_from_organization_id``.
    """
    if feature_flag in STALE_FEATURE_FLAGS:
        return STALE_FEATURE_FLAGS[feature_flag]

    context = get_user_repr_from_organization_id(organization_id)
    return _evaluate_flag(feature_flag, context, override_system_default)


def all_flags(user):
    """Return the output of this method in API response, to bootstrap client-side flags.
    More on https://docs.launchdarkly.com/sdk/features/bootstrapping#javascript
    stale_feature_flags will override any client configuration
    """
    context = get_user_repr(user)
    logger.debug(f'Resolve all flags state for user {context}')
    state = client.all_flags_state(context)
    flags = state.to_json_dict()

    env_ff = get_all_env_with_prefix('ff_', is_bool=True)
    env_fflag = get_all_env_with_prefix('fflag_', is_bool=True)
    env_fflag2 = get_all_env_with_prefix('fflag-', is_bool=True)
    env_fflag3 = get_all_env_with_prefix('feat_', is_bool=True)
    env_ff.update(env_fflag)
    env_ff.update(env_fflag2)
    env_ff.update(env_fflag3)

    for env_flag_name, env_flag_on in env_ff.items():
        flags[env_flag_name] = env_flag_on

    for feature_flag, value in STALE_FEATURE_FLAGS.items():
        flags[feature_flag] = value

    return flags
