"""Guard: log calls never carry personal data.

A log line names a user by ``user.id``. It never formats the user object itself (``str(user)`` is the email) or the
user's email, name or username. LSE also has ``htx.log_privacy.email_log_key`` for an address that has no user yet.

The scan is static: it reads every ``<logger>.<level>(...)`` call, and every ``print(...)`` and
``.stdout.write(...)`` / ``.stderr.write(...)`` (management command output lands in the same logs), and flags
arguments that are a user object, a personal-data attribute (``.email``, ``.first_name``, ...), a variable whose name
contains ``email``, or a client IP address (log ``htx.log_privacy.ip_log_key(ip)`` in LSE).
"""

import ast
import pathlib

LOG_METHODS = {'debug', 'info', 'warning', 'warn', 'error', 'exception', 'critical', 'log'}
PII_ATTRIBUTES = {'email', 'normalized_email', 'username', 'first_name', 'last_name', 'full_name', 'phone'}
USER_OBJECT_NAMES = {'user', 'owner', 'recipient', 'scheduled_by', 'created_by'}
# Variables with "email" in the name that hold no address
NON_PII_EMAIL_NAME_SUFFIXES = ('_domain', '_type', '_types', '_count', '_key', '_id', '_ids', '_enabled', '_sent')
# Calls whose arguments may hold an address: they log something derived from it
SAFE_WRAPPERS = {'email_log_key', 'ip_log_key', 'len', 'bool'}
IP_NAMES = {'ip', 'client_ip', 'remote_addr', 'ip_address', 'x_forwarded_for'}
IP_META_KEYS = {'REMOTE_ADDR', 'HTTP_X_FORWARDED_FOR', 'HTTP_X_REAL_IP'}
IP_GETTERS = {'get_client_ip'}
OUTPUT_WRITERS = ('stdout.write', 'stderr.write')


def _is_user_object(node):
    if isinstance(node, ast.Name):
        return node.id in USER_OBJECT_NAMES or node.id.endswith('_user')
    if isinstance(node, ast.Attribute):
        return node.attr in USER_OBJECT_NAMES or node.attr.endswith('_user')
    return False


def _call_name(node):
    func = node.func
    return func.id if isinstance(func, ast.Name) else func.attr if isinstance(func, ast.Attribute) else None


def _pii_in(node, formatted=True):
    """The source of the first personal-data expression in a log argument, or None.

    ``formatted``: ``node`` is rendered into the message as is (a top-level argument, an f-string value, or a value in
    ``extra={...}``, which the JSON formatter renders), so a user object there is rendered with ``str()``.
    """
    if isinstance(node, ast.Call) and _call_name(node) in SAFE_WRAPPERS:
        return None
    if isinstance(node, ast.Call) and _call_name(node) in IP_GETTERS:
        return ast.unparse(node)
    if isinstance(node, ast.Constant) and node.value in IP_META_KEYS:
        return node.value
    if formatted and _is_user_object(node):
        return ast.unparse(node)
    if isinstance(node, ast.Attribute) and node.attr in PII_ATTRIBUTES:
        return ast.unparse(node)
    if isinstance(node, ast.Name):
        name = node.id.lower()
        if 'email' in name and not name.endswith(NON_PII_EMAIL_NAME_SUFFIXES):
            return node.id
        if name in IP_NAMES:
            return node.id
        return None
    if isinstance(node, ast.FormattedValue):
        return _pii_in(node.value, formatted=True)
    for child in ast.iter_child_nodes(node):
        found = _pii_in(child, formatted=isinstance(node, (ast.Tuple, ast.List, ast.Dict)) and formatted)
        if found:
            return found
    return None


def _is_log_call(node):
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == 'print':
        return True
    if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)):
        return False
    if ast.unparse(node.func).endswith(OUTPUT_WRITERS):
        return True
    if node.func.attr not in LOG_METHODS:
        return False
    receiver = ast.unparse(node.func.value).lower()
    return 'log' in receiver


def find_pii_log_calls(root, skip_dirs=('tests', 'migrations'), allowed=frozenset()):
    """``path:line: <expression>`` for each log call under ``root`` that formats personal data.

    ``allowed``: ``'path: expression'`` pairs that hold no personal data (e.g. a service account address).
    """
    root = pathlib.Path(root)
    found = []
    for path in sorted(root.rglob('*.py')):
        relative = path.relative_to(root)
        if any(part in skip_dirs for part in relative.parts[:-1]) or path.name.startswith('test_'):
            continue
        tree = ast.parse(path.read_text(encoding='utf-8'))
        for node in ast.walk(tree):
            if not _is_log_call(node):
                continue
            for argument in node.args + [keyword.value for keyword in node.keywords if keyword.arg != 'exc_info']:
                expression = _pii_in(argument)
                if expression and f'{relative.as_posix()}: {expression}' not in allowed:
                    found.append(f'{relative.as_posix()}:{node.lineno}: {expression}')
                    break
    return found


def test_scanner_flags_personal_data_and_allows_ids(tmp_path):
    source = """
import logging
logger = logging.getLogger(__name__)
logger.info(f'login {user.email}')
logger.info('login %s', user)
logger.info(f'login {request.user}')
logger.warning('bad address %s', email)
logger.info('owner %s', org.created_by.first_name)
logger.info('login %s', user.id)
logger.info('login %s', email_log_key(email))
logger.info('%d addresses', len(emails))
logger.info('skipping domain %s', email_domain)
logger.info(f'{user.id} {project.title}')
logger.warning('throttled ip=%s', get_client_ip(request))
logger.info('login from %s', request.META.get('REMOTE_ADDR'))
logger.info('login ip_key=%s', ip_log_key(ip))
self.stdout.write(f'  not found: {email}')
print('created', user)
self.stdout.write(f'  user={user.pk}')
logger.info('done', extra={'user': user})
logger.info('done', extra={'user_id': user.id})
"""
    (tmp_path / 'module.py').write_text(source)
    found = [line.split(': ', 1)[1] for line in find_pii_log_calls(tmp_path)]
    assert found == [
        'user.email',
        'user',
        'request.user',
        'email',
        'org.created_by.first_name',
        'get_client_ip(request)',
        'REMOTE_ADDR',
        'email',
        'user',
        'user',
    ]


def test_no_personal_data_in_lso_log_calls():
    root = pathlib.Path(__file__).resolve().parents[2]
    found = find_pii_log_calls(root)
    assert not found, 'Log calls format personal data; log user.id instead:\n' + '\n'.join(found)
