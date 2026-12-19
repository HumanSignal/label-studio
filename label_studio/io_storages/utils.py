"""This file and its contents are licensed under the Apache License 2.0. Please see the included NOTICE for copyright information and LICENSE for a copy of the license."""

import base64
import binascii
import io
import json
import logging
import re
from dataclasses import dataclass
from typing import Iterator, Optional, Union
from urllib.parse import parse_qs, unquote, urlsplit

import ijson
from core.utils.common import load_func
from django.conf import settings

logger = logging.getLogger(__name__)

# Put storage prefixes here
uri_regex = r"([\"'])(?P<uri>(?P<storage>{})://[^\1=]*)\1"

# Upload proxy spelling used when CLOUD_FILE_STORAGE_ENABLED stores a rooted proxy URL in task
# data (``StorageProxyMixin.url``). Automax re-exports this as ``UPLOAD_PROXY_ROUTE``.
UPLOAD_PROXY_FILEPATH_ROUTE = '/storage-data/uploaded/?filepath='

# Storage objects and uploads are served from the app origin, so a response the browser renders as a
# document would run its scripts with the viewer's session. Such responses get an empty sandbox (opaque
# origin, no scripts). The rule fails closed: only a Content-Type that is exactly one well-formed media
# type on the inline-safe list below is left as is; a list of types, an unparseable or missing value, and
# any other type are sandboxed. Media loaded by <img>/<audio>/<video>/fetch ignores the policy, and the
# PDF viewer, which does not render under sandbox, is on the list.
# Mirrored by the streamer (internal/storageproxy) and the $uploaded_file_csp map in the nginx configs.
INLINE_SAFE_MEDIA_TYPES = frozenset(
    ['application/pdf', 'application/json', 'application/octet-stream', 'text/plain', 'text/csv']
)
# Any subtype of these families is inline-safe, except one naming xml or svg (image/svg+xml).
INLINE_SAFE_MEDIA_FAMILIES = frozenset(['image', 'audio', 'video'])
DOCUMENT_SANDBOX_CSP = 'sandbox'

_MEDIA_TOKEN = r'[a-z0-9][a-z0-9!#&^_.+-]*'
# One media type with optional parameters. A comma anywhere means a list of types, which browsers
# resolve to the last valid one, so it never matches.
_SINGLE_MEDIA_TYPE_RE = re.compile(
    rf'(?P<type>{_MEDIA_TOKEN})/(?P<subtype>{_MEDIA_TOKEN})[ \t]*(?:;[^,]*)?', re.IGNORECASE
)


def is_sandboxed_document_type(content_type: Optional[str]) -> bool:
    """True when a response with this Content-Type must carry the document sandbox.

    False only for a single, well-formed, inline-safe media type (see INLINE_SAFE_MEDIA_TYPES).
    """
    match = _SINGLE_MEDIA_TYPE_RE.fullmatch((content_type or '').strip(' \t'))
    if not match:
        return True
    media_type, subtype = match['type'].lower(), match['subtype'].lower()
    if f'{media_type}/{subtype}' in INLINE_SAFE_MEDIA_TYPES:
        return False
    return not (media_type in INLINE_SAFE_MEDIA_FAMILIES and 'xml' not in subtype and 'svg' not in subtype)


def decode_resolve_fileuri(url: str) -> Optional[str]:
    """Decode the storage URI embedded in a resolve/proxy ``fileuri`` query param.

    Same approach as Automax's resolve-link helpers (``parse_qs`` + ``urlsafe_b64decode``)
    and the payload ``ResolveStorageUriAPIMixin`` expects after routing extracts ``fileuri``.
    Returns ``None`` when the URL has no ``fileuri`` or the value is not valid base64 text.
    """
    if not isinstance(url, str) or not url or 'fileuri=' not in url.lower():
        return None
    try:
        raw_list = parse_qs(urlsplit(url).query).get('fileuri')
    except ValueError:
        return None
    if not raw_list:
        return None
    raw = raw_list[0]
    try:
        padding = '=' * (-len(raw) % 4)
        return base64.urlsafe_b64decode(raw + padding).decode('utf-8')
    except (binascii.Error, ValueError, UnicodeDecodeError):
        return None


def unwrap_storage_media_path(value: str) -> str:
    """Normalize a task-data media reference to a path-like string for extension checks.

    Peels wrappers without fetching or presigning:

    - ``...?fileuri=<urlsafe-b64>`` resolve/proxy links (see ``decode_resolve_fileuri``)
    - ``/storage-data/uploaded/?filepath=...`` upload proxy URLs
    - ``http(s)://``, ``s3://``, ``gs://``, ``azure://`` URLs → path component
    - rooted absolute paths → path component

    Product resolve builders encode a storage URI (or path) in ``fileuri``, never another
    resolve link — peel at most one ``fileuri`` layer.
    """
    if not isinstance(value, str) or not value:
        return ''

    decoded = decode_resolve_fileuri(value)
    if decoded:
        value = decoded

    try:
        parts = urlsplit(value)
        filepath = parse_qs(parts.query).get('filepath')
        if filepath and filepath[0]:
            return unquote(filepath[0])
        if parts.scheme in ('http', 'https', 's3', 'gs', 'azure'):
            return unquote(parts.path or value)
        if parts.path and value.startswith('/'):
            return unquote(parts.path)
    except ValueError:
        pass

    return value


@dataclass
class BucketURI:
    bucket: str
    path: str
    scheme: str


# Objects written by the collection-submission upload path live under a fully
# server-derived reserved key layout. Import sync must never turn them into
# tasks (each uploaded file would become a phantom task), so key iteration
# skips them regardless of the connection's own prefix/regex settings.
# Reserved are the raw submissions and the legacy flat layout that preceded
# them — NOT the sibling `approved/` folder, which exists precisely to be
# imported: a downstream annotation project points its source storage there to
# consume accepted media, and reserving it would skip every object.
COLLECTION_SUBMISSION_KEY_REGEX = re.compile(
    r'(^|/)collection/org-\d+/project-\d+/(submissions/|task-\d+-[0-9a-f]{12}\.[a-z0-9]{1,8}$)'
)


def is_collection_submission_key(key: str) -> bool:
    return bool(COLLECTION_SUBMISSION_KEY_REGEX.search(key or ''))


def is_own_collection_key(key: str, organization_id, project_id) -> bool:
    """True only for keys under THIS project's own collection folder.

    Storage matching is bucket-wide, so a client-supplied URI that merely names
    an export bucket must not be enough to read from it: export targets are
    routinely shared across an organization. Resolution through an export
    connection is therefore narrowed to the project's own reserved folder.
    """
    if organization_id is None or project_id is None:
        return False
    pattern = rf'(^|/)collection/org-{int(organization_id)}/project-{int(project_id)}/'
    return bool(re.search(pattern, key or ''))


def key_is_under_prefix(key: Union[str, None], prefix: Union[str, None]) -> bool:
    """True when an object key sits under an import storage prefix.

    Uses the directory semantics listing uses (``prefix.rstrip('/') + '/'``), so
    ``team-a`` does not cover ``team-ab/``. Dot segments are refused: some HTTP
    clients normalize them, which could step out of the prefix. Control characters
    are refused too: ``urlparse`` (used by the fetch and presign paths) drops tabs
    and newlines, so ``.\t.`` would be fetched as ``..``.
    """
    normalized = str(prefix or '').rstrip('/')
    if not normalized:
        return True
    if not key:
        return False
    if any(ord(char) < 0x20 or ord(char) == 0x7F for char in key):
        return False
    if any(part in ('.', '..') for part in key.split('/')):
        return False
    return key.startswith(normalized + '/')


def get_uri_via_regex(data, prefixes=('s3', 'gs')) -> tuple[Union[str, None], Union[str, None]]:
    data = str(data).strip()
    middle_check = False

    # make the fastest startswith check first
    for prefix in prefixes:
        if data.startswith(prefix):
            return data, prefix

        # another fast middle-check before regex run
        if prefix + ':' in data:
            middle_check = True

    # no prefixes in data, exit
    if middle_check is False:
        return None, None

    # make complex regex check for data like <a href="s3://test/123.jpg">
    try:
        uri_regex_prepared = uri_regex.format('|'.join(prefixes))
        r_match = re.search(uri_regex_prepared, data)
    except Exception as exc:
        logger.error(f"Can't parse task.data to match URI. Reason: {exc}", exc_info=True)
        return None, None
    else:
        if r_match is None:
            logger.warning("Can't parse task.data to match URI. Reason: Match is not found.")
            return None, None
    return r_match.group('uri'), r_match.group('storage')


def get_all_uris_via_regex(data: str, prefixes: list[str]) -> list[tuple[str, str]]:
    """Return all (uri, storage_prefix) pairs found in data.

    Unlike get_uri_via_regex which returns only the first match,
    this uses re.finditer to find every URI matching the given prefixes.
    """
    prefixes = tuple(p for p in prefixes if p)
    if not prefixes:
        return []

    data = str(data).strip()

    # fast path: bare URI that IS the entire string value
    for prefix in prefixes:
        if data.startswith(prefix):
            return [(data, prefix)]

    if not any(prefix + ':' in data for prefix in prefixes):
        return []

    try:
        uri_regex_prepared = uri_regex.format('|'.join(prefixes))
        return [(m.group('uri'), m.group('storage')) for m in re.finditer(uri_regex_prepared, data)]
    except Exception as exc:
        logger.error(f"Can't parse task.data to match URIs. Reason: {exc}", exc_info=True)
        return []


def parse_bucket_uri(value: object, storage) -> Union[BucketURI, None]:
    if not value:
        return None

    uri, _ = get_uri_via_regex(value, prefixes=(storage.url_scheme,))
    if not uri:
        return None

    try:
        scheme, rest = uri.split('://', 1)
        bucket, path = rest.split('/', 1)
    except ValueError:
        return None

    return BucketURI(bucket=bucket, path=path, scheme=scheme)


def storage_can_resolve_bucket_url(storage, url) -> bool:
    if not storage.can_resolve_scheme(url):
        return False

    uri = parse_bucket_uri(url, storage)
    if not uri:
        return False

    storage_bucket: str | None = getattr(storage, 'bucket', None) or getattr(storage, 'container', None)
    if storage_bucket != uri.bucket:
        return False

    return True


def parse_range(range_header):
    """
    Parse HTTP Range header and extract start and end values.

    Args:
        range_header (str): Range header in format 'bytes=start-end'

    Returns:
        tuple: (start, end) where start is an integer and end is either an integer or empty string
    """
    start, end = 0, ''
    if not range_header:
        return None, None

    try:
        values = range_header.split('=')[1].split('-')
        start = int(values[0])
        if len(values) > 1:
            end = values[1]
            if end != '':
                end = int(end)
    except (IndexError, ValueError) as e:
        # Return default values if parsing fails
        logger.warning(f'Invalid range header: {range_header}: {e}')
        start = 0
        end = ''

    return start, end


@dataclass
class StorageObject:
    task_data: dict
    key: str
    row_index: int | None = None
    row_group: int | None = None

    @classmethod
    def bulk_create(
        cls, task_datas: list[dict], key, row_indexes: list[int] | None = None, row_groups: list[int] | None = None
    ) -> list['StorageObject']:
        if row_indexes is None:
            row_indexes = [None] * len(task_datas)
        if row_groups is None:
            row_groups = [None] * len(task_datas)
        return [
            cls(key=key, row_index=row_idx, row_group=row_group, task_data=task_data)
            for row_idx, row_group, task_data in zip(row_indexes, row_groups, task_datas)
        ]


def load_tasks_json_lso(blob: bytes, key: str) -> Iterator[StorageObject]:
    """
    Parse blob containing task JSON(s) using memory-efficient streaming and yield StorageObjects.

    This function uses ijson for streaming JSON array parsing to avoid loading the entire
    file into memory at once, which is critical for large files (>100k rows, >200MB).

    Supported formats:
        - Single JSON object: {"data": {...}}
        - JSON array: [{"data": {...}}, {"data": {...}}, ...]
        - JSONL (newline-delimited JSON): {"data": {...}}\n{"data": {...}}\n...

    Args:
        blob (bytes): The blob bytes to parse.
        key (str): The key of the blob. Used for error messages.

    Yields:
        StorageObject: link params for each task.
    """

    def _error_wrapper(exc: Optional[Exception] = None):
        raise ValueError(
            (
                f"Can't import JSON-formatted tasks from {key}. If you're trying to import binary objects, "
                f'perhaps you forgot to enable "Tasks" import method?'
            )
        ) from exc

    # Peek at the first non-whitespace character to determine format
    first_char = None
    for byte in blob:
        char = chr(byte)
        if not char.isspace():
            first_char = char
            break

    if first_char is None:
        _error_wrapper(ValueError('Empty or whitespace-only content'))

    if first_char == '[':
        # JSON array - use ijson for memory-efficient streaming
        try:
            row_index = 0
            with io.BytesIO(blob) as f:
                # ijson.items parses the array incrementally, yielding one item at a time
                # use_float=True ensures numbers are parsed as float (not Decimal), which is JSON-serializable
                for task_data in ijson.items(f, 'item', use_float=True):
                    yield StorageObject(key=key, task_data=task_data, row_index=row_index)
                    row_index += 1
            # Check if we got any items - if not, it's an empty array which is valid
            return
        except ijson.JSONError as e:
            _error_wrapper(e)
        except Exception as e:
            _error_wrapper(e)

    elif first_char == '{':
        # Could be single JSON object or JSONL
        try:
            value = json.loads(blob)
            # Successfully parsed as single JSON object
            yield StorageObject(key=key, task_data=value)
            return
        except json.decoder.JSONDecodeError:
            # Failed to parse as single object, try JSONL
            pass

        # Try JSONL format (newline-delimited JSON)
        try:
            row_index = 0
            with io.BytesIO(blob) as f:
                for line in f:
                    line = line.strip()
                    if line:  # Skip empty lines
                        task_data = json.loads(line)
                        yield StorageObject(key=key, task_data=task_data, row_index=row_index)
                        row_index += 1
            return
        except Exception as e:
            _error_wrapper(e)

    else:
        _error_wrapper(ValueError(f'Unexpected character at start of JSON: {first_char}'))


def load_tasks_json(blob: bytes, key: str) -> Iterator[StorageObject]:
    """
    Load tasks from a JSON/JSONL blob using the configured loader.

    Uses load_tasks_json_lso in open-source and an LSE-specific implementation in enterprise.

    Args:
        blob (bytes): The blob bytes to parse.
        key (str): The key of the blob. Used for error messages.

    Yields:
        StorageObject: link params for each task.
    """
    load_tasks_json_func = load_func(settings.STORAGE_LOAD_TASKS_JSON)
    return load_tasks_json_func(blob, key)
