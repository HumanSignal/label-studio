"""
HTTP views dedicated to LocalFiles storage download operations.
"""

import logging
import mimetypes
import os
from pathlib import Path
from typing import Optional
from urllib.parse import unquote_to_bytes

from django.conf import settings
from django.core.handlers.wsgi import get_bytes_from_wsgi
from django.db.models import CharField, F, Value
from django.http import HttpRequest, HttpResponse, HttpResponseForbidden, HttpResponseNotFound, HttpResponseNotModified
from drf_spectacular.utils import extend_schema
from io_storages.localfiles.functions import build_local_files_path, is_within_storage
from io_storages.localfiles.models import LocalFilesImportStorage
from ranged_fileresponse import RangedFileResponse
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated

logger = logging.getLogger(__name__)


"""
Utility helpers for LocalFiles storage operations.
"""


def _if_none_match_satisfied(header_value: Optional[str], etag: str) -> bool:
    """Return True if the client's cached representation matches the current file."""
    if not header_value:
        return False
    etag_candidates = [candidate.strip() for candidate in header_value.split(',') if candidate.strip()]
    return '*' in etag_candidates or etag in etag_candidates


def build_localfile_response(
    request: HttpRequest,
    full_path: str,
    if_none_match_header: Optional[str],
) -> HttpResponse:
    """
    Stream the requested file and attach a weak ETag so browsers can cache it.

    We also honor `If-None-Match` headers to short-circuit the response with 304
    when the client's cached representation is still valid.
    """
    try:
        file_handle = open(full_path, mode='rb')
    except OSError as exc:
        logger.error('Error opening file %s: %s', full_path, exc)
        return HttpResponseNotFound(f'Error opening file {full_path}')

    # Weak ETag keeps the implementation simple while still invalidating on file edits.
    stat_result = os.fstat(file_handle.fileno())
    mtime_ns = getattr(stat_result, 'st_mtime_ns', int(stat_result.st_mtime * 1_000_000_000))
    etag = f'W/"{mtime_ns:x}-{stat_result.st_size:x}"'

    # Check if the client's cached representation matches the current file
    if _if_none_match_satisfied(if_none_match_header, etag):
        file_handle.close()
        not_modified = HttpResponseNotModified()
        not_modified['ETag'] = etag
        return not_modified

    # Detect mime type and encoding
    content_type, _ = mimetypes.guess_type(str(full_path))
    content_type = content_type or 'application/octet-stream'

    response = RangedFileResponse(request, file_handle, content_type=content_type)
    response['ETag'] = etag  # Enables client-side caching for unchanged files.
    return response


def _storage_grants_access(storage: LocalFilesImportStorage, user, full_path_dir: str) -> bool:
    if not is_within_storage(full_path_dir, storage.path):
        return False
    try:
        return storage.project.has_permission(user)
    except PermissionDenied:
        # Done or paused LSE projects refuse by raising; another project on the same root may still grant access.
        return False


"""
Main view for serving files residing under LocalFilesImportStorage roots with ETag support
"""


def _requested_path(request: HttpRequest) -> Optional[str]:
    """Return the file path of a /data/local-files/ request.

    Task URLs are written by hand without encoding, as in ``/data/local-files/?d=my-data/AT&T.txt``, so a file name
    can hold ``&`` or ``+``. ``d`` is the only parameter of this view, so when the query string starts with it,
    everything after ``d=`` is the path. A percent-encoded path, as Local Storage builds it, is decoded as before.
    """
    query_string = get_bytes_from_wsgi(request.META, 'QUERY_STRING', '')
    if query_string.startswith(b'd='):
        try:
            return unquote_to_bytes(query_string[2:]).decode('utf-8')
        except UnicodeDecodeError:
            pass
    return request.GET.get('d')


@extend_schema(exclude=True)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def localfiles_data(request):
    """Serve files residing under LocalFilesImportStorage roots with ETag support."""
    path = _requested_path(request)
    if settings.LOCAL_FILES_SERVING_ENABLED is False:
        return HttpResponseForbidden(
            "Serving local files can be dangerous, so it's disabled by default. "
            'You can enable it with LOCAL_FILES_SERVING_ENABLED environment variable, '
            'please check docs: https://labelstud.io/guide/storage.html#Local-storage'
        )

    if path and request.user.is_authenticated:
        full_path = Path(build_local_files_path(path))
        user_has_permissions = False

        # Storage paths are normalized on save/migration, so prefix matches using the
        # directory that contains the requested file stay consistent across OSes.
        full_path_dir = os.path.normpath(os.path.dirname(str(full_path)))
        localfiles_storage = LocalFilesImportStorage.objects.annotate(
            _full_path=Value(full_path_dir, output_field=CharField())
        ).filter(_full_path__startswith=F('path'))
        if localfiles_storage.exists():
            user_has_permissions = any(
                _storage_grants_access(storage, request.user, full_path_dir) for storage in localfiles_storage
            )

        # Check user permissions for this file and if it exists
        if user_has_permissions and os.path.exists(full_path):
            # Detect mime type and encoding
            return build_localfile_response(
                request=request,
                full_path=str(full_path),
                if_none_match_header=request.META.get('HTTP_IF_NONE_MATCH'),
            )
        else:
            return HttpResponseNotFound()

    return HttpResponseForbidden()
