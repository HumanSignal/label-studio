"""``require_step_up`` gets the organization the request writes to, except for credentials of the account."""

import ast
from pathlib import Path

import users

SKIPPED_DIRS = {'tests', 'lse_tests', 'migrations', 'node_modules', 'web'}

# These hand out a credential that works in all organizations of the user
ACCOUNT_WIDE = {
    'users/api.py:UserGetTokenAPI',
    'users/api.py:UserResetTokenAPI',
    'jwt_auth/views.py:LSAPITokenView',
}


def step_ups_without_organization(root):
    """``<path>:<class or function>`` of each ``require_step_up(request)`` call under ``root``."""
    found, files = set(), 0
    for path in root.rglob('*.py'):
        relative = path.relative_to(root)
        if any(part in SKIPPED_DIRS or part.startswith('test_') for part in relative.parts):
            continue
        source = path.read_text()
        if 'require_step_up(' not in source:
            continue
        files += 1
        for node in ast.parse(source).body:
            for call in ast.walk(node):
                if (
                    isinstance(call, ast.Call)
                    and isinstance(call.func, ast.Name)
                    and call.func.id == 'require_step_up'
                    and len(call.args) + len(call.keywords) < 2
                ):
                    found.add(f'{relative}:{node.name}')
    assert files, f'No step-up call found under {root}: the scan reads the wrong folder'
    return found


def test_step_ups_name_the_organization_they_act_on():
    root = Path(users.__file__).parent.parent
    assert step_ups_without_organization(root) == ACCOUNT_WIDE, (
        'Pass the organization the request writes to: require_step_up(request, organization)'
    )
