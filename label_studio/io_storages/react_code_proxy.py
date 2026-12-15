import logging
import mimetypes
import posixpath
import uuid
from datetime import timedelta
from urllib.parse import unquote

import jwt
from django.conf import settings
from django.contrib.auth import get_user_model
from django.http import HttpResponse
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from projects.models import Project
from ranged_fileresponse import RangedFileResponse
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from users.functions import can_read_avatar

from label_studio.io_storages.proxy_api import ResolveStorageUriAPIMixin

logger = logging.getLogger(__name__)

REACT_CODE_TOKEN_AUDIENCE = 'react-code-resolve'
REACT_CODE_TOKEN_TTL_DEFAULT = 3600
REACT_CODE_TOKEN_TTL_MIN = 60
REACT_CODE_TOKEN_TTL_MAX = 86400

# Media types a browser renders as a document that can run scripts. This endpoint serves from the
# application origin, so such a response gets an empty sandbox (opaque origin, no scripts), the
# same policy the upload download endpoint applies. Any `+xml` type is included too.
DOCUMENT_CONTENT_TYPES = frozenset(
    ['text/html', 'application/xhtml+xml', 'image/svg+xml', 'text/xml', 'application/xml']
)
DOCUMENT_SANDBOX_CSP = 'sandbox'


class ReactCodeTokenSerializer(serializers.Serializer):
    project_id = serializers.IntegerField(required=True)
    ttl = serializers.IntegerField(
        required=False,
        default=REACT_CODE_TOKEN_TTL_DEFAULT,
        min_value=REACT_CODE_TOKEN_TTL_MIN,
        max_value=REACT_CODE_TOKEN_TTL_MAX,
    )


def generate_react_code_token(user, project_id: int, ttl: int = REACT_CODE_TOKEN_TTL_DEFAULT) -> tuple[str, int]:
    """Generate a scoped JWT for ReactCode iframe storage URL resolution."""
    ttl = max(REACT_CODE_TOKEN_TTL_MIN, min(ttl, REACT_CODE_TOKEN_TTL_MAX))
    now = timezone.now()
    exp = now + timedelta(seconds=ttl)
    payload = {
        'sub': str(user.id),
        'prj': project_id,
        'org': getattr(user, 'active_organization_id', None),
        'exp': int(exp.timestamp()),
        'iat': int(now.timestamp()),
        'jti': uuid.uuid4().hex,
        'aud': REACT_CODE_TOKEN_AUDIENCE,
    }
    token = jwt.encode(payload, settings.SECRET_KEY, algorithm='HS256')
    return token, ttl


def decode_react_code_token(token: str) -> dict:
    """Decode and validate a ReactCode JWT. Raises jwt.PyJWTError on failure."""
    return jwt.decode(
        token,
        settings.SECRET_KEY,
        algorithms=['HS256'],
        audience=REACT_CODE_TOKEN_AUDIENCE,
    )


def _decode_fileuri(raw: str) -> str:
    """Decode a base64url or percent-encoded fileuri, returning the original string."""
    import base64

    try:
        return base64.urlsafe_b64decode(raw.encode()).decode()
    except Exception:
        return unquote(raw)


def _is_document_type(content_type) -> bool:
    media_type = (content_type or '').split(';', 1)[0].strip().lower()
    return media_type in DOCUMENT_CONTENT_TYPES or media_type.endswith('+xml')


def _sandbox_document(response: HttpResponse) -> HttpResponse:
    """Serve markup with an opaque origin so its scripts cannot act with the viewer's session."""
    if _is_document_type(response.get('Content-Type')):
        response['Content-Security-Policy'] = DOCUMENT_SANDBOX_CSP
    return response


def _add_cors_headers(response: HttpResponse) -> HttpResponse:
    response['Access-Control-Allow-Origin'] = '*'
    response['Access-Control-Allow-Methods'] = 'GET, OPTIONS'
    response['Access-Control-Allow-Headers'] = 'Range'
    response['Access-Control-Expose-Headers'] = 'Content-Range, Content-Length, Accept-Ranges, Content-Type, Location'
    return response


@extend_schema(exclude=True)
class ReactCodeTokenView(APIView):
    """Generate a scoped JWT for ReactCode iframe storage URL resolution.

    The token is tied to the authenticated user and a specific project.
    The iframe can then use this token in place of session cookies to resolve
    storage URIs via ReactCodeResolveView.
    """

    http_method_names = ['post']
    permission_classes = (IsAuthenticated,)

    def post(self, request, *args, **kwargs):
        serializer = ReactCodeTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        project_id = serializer.validated_data['project_id']
        try:
            project = Project.objects.get(pk=project_id)
        except Project.DoesNotExist:
            return Response({'detail': 'Project not found.'}, status=status.HTTP_404_NOT_FOUND)

        if not project.has_permission(request.user):
            return Response(status=status.HTTP_403_FORBIDDEN)

        ttl = serializer.validated_data['ttl']
        token, expires_in = generate_react_code_token(request.user, project_id, ttl=ttl)
        return Response({'token': token, 'expires_in': expires_in})


@extend_schema(exclude=True)
class ReactCodeResolveView(ResolveStorageUriAPIMixin, APIView):
    """Token-authenticated proxy for storage URIs, used by ReactCode iframes.

    Authentication is performed via the JWT embedded in the URL path
    instead of session cookies, since the sandboxed iframe has an opaque
    origin and cannot send cookies.
    """

    http_method_names = ['get', 'options']
    permission_classes = ()
    authentication_classes = ()
    throttle_classes = ()

    def options(self, request, *args, **kwargs):
        response = HttpResponse(status=200)
        return _add_cors_headers(response)

    def get(self, request, *args, **kwargs):
        # Every branch below (local uploads, avatars, storage resolve) returns bytes from the
        # application origin, so a document type is sandboxed whichever branch served it.
        return _sandbox_document(self._get(request, *args, **kwargs))

    def _get(self, request, *args, **kwargs):
        token = kwargs.get('token')
        fileuri = request.GET.get('fileuri')

        if not token or not fileuri:
            return _add_cors_headers(Response(status=status.HTTP_400_BAD_REQUEST))

        try:
            payload = decode_react_code_token(token)
        except jwt.ExpiredSignatureError:
            return _add_cors_headers(Response({'detail': 'Token has expired.'}, status=status.HTTP_401_UNAUTHORIZED))
        except jwt.PyJWTError as exc:
            logger.debug(f'ReactCode token validation failed: {exc}')
            return _add_cors_headers(Response({'detail': 'Invalid token.'}, status=status.HTTP_401_UNAUTHORIZED))

        user_id = payload.get('sub')
        project_id = payload.get('prj')

        if not user_id or not project_id:
            return _add_cors_headers(
                Response({'detail': 'Invalid token claims.'}, status=status.HTTP_401_UNAUTHORIZED)
            )

        User = get_user_model()
        try:
            user = User.objects.get(pk=user_id, is_active=True)
        except User.DoesNotExist:
            return _add_cors_headers(Response(status=status.HTTP_401_UNAUTHORIZED))

        try:
            project = Project.objects.get(pk=project_id)
        except Project.DoesNotExist:
            return _add_cors_headers(Response(status=status.HTTP_404_NOT_FOUND))

        request.user = user

        # Authorize BEFORE serving anything. The token is minted for one (user, project)
        # pair, but permission can be revoked while the token is still valid, so the
        # bearer's current access to that project has to be re-checked on every request.
        # This must guard every branch below — the local-upload branch used to run first
        # and served bytes without ever reaching this check.
        if not project.has_permission(user):
            return _add_cors_headers(Response(status=status.HTTP_403_FORBIDDEN))

        decoded_fileuri = _decode_fileuri(fileuri)
        if decoded_fileuri.startswith('/data/upload/'):
            return self._serve_local_upload(request, decoded_fileuri, project)
        # FIT-2832: History / tab avatars in the sandboxed shell need avatars without
        # session cookies. Canonical form is /data/avatars/... (also produced from
        # /storage-data/uploaded/?filepath=avatars/... by the FE URL rewrite).
        avatar_prefix = f'/data/{settings.AVATAR_PATH}/'
        if decoded_fileuri.startswith(avatar_prefix):
            return self._serve_avatar(request, decoded_fileuri, user)

        # Delegate to the standard resolve path (presigned redirect or proxy depending on
        # storage.presign). The sandbox iframe fetches this endpoint via a parent-window
        # bridge (fetch-bridge postMessage) that can follow the presigned redirect freely,
        # so cloud-storage content never passes through the LS server.
        response = self.resolve(request, decoded_fileuri, project)
        return _add_cors_headers(response)

    def _serve_avatar(self, request, url_path: str, requester) -> HttpResponse:
        """Serve a user avatar for sandboxed iframes (FIT-2832).

        Same rule as DownloadStorageData's avatar branch (`can_read_avatar`).
        Avatars are not project-scoped.
        """
        parts = url_path.lstrip('/').split('/')
        # /data/avatars/<filename...>
        if len(parts) < 3 or parts[0] != 'data' or parts[1] != settings.AVATAR_PATH:
            return _add_cors_headers(HttpResponse(status=400))

        storage_path = posixpath.join(*parts[1:])  # avatars/<filename>
        normalized = posixpath.normpath(storage_path)
        if (
            normalized.startswith('..')
            or normalized.startswith('/')
            or not normalized.startswith(f'{settings.AVATAR_PATH}/')
        ):
            return _add_cors_headers(HttpResponse(status=400))

        User = get_user_model()
        try:
            owner = User.objects.filter(avatar=normalized).first()
        except Exception as exc:
            logger.error(f'Error looking up avatar owner for {url_path}: {exc}')
            return _add_cors_headers(HttpResponse(status=500))

        if owner is None or not can_read_avatar(requester, owner):
            return _add_cors_headers(HttpResponse(status=403))

        try:
            content_type, _ = mimetypes.guess_type(owner.avatar.name)
            response = RangedFileResponse(
                request,
                owner.avatar.open(mode='rb'),
                content_type=content_type or 'application/octet-stream',
            )
            response['Accept-Ranges'] = 'bytes'
            return _add_cors_headers(response)
        except Exception as exc:
            logger.error(f'Error serving avatar {url_path}: {exc}')
            return _add_cors_headers(HttpResponse(status=500))

    def _serve_local_upload(self, request, url_path: str, project) -> HttpResponse:
        """Proxy a locally-uploaded file so sandboxed iframes can load it without session cookies.

        Uses RangedFileResponse so HTML5 video/audio can seek (HTTP Range / 206). Without
        Range support, project Quick View frame navigation breaks after uploads are
        rewritten through this proxy (FIT-2776); Interface Preview keeps public URLs.
        """
        # url_path: /data/upload/{project_id}/{filename}  →  storage path: upload/{project_id}/{filename}
        parts = url_path.lstrip('/').split('/')
        if len(parts) < 4 or parts[0] != 'data' or parts[1] != 'upload':
            return _add_cors_headers(HttpResponse(status=400))

        storage_path = posixpath.join(*parts[1:])  # upload/{project_id}/{filename}
        normalized = posixpath.normpath(storage_path)
        if normalized.startswith('..') or normalized.startswith('/'):
            return _add_cors_headers(HttpResponse(status=400))

        try:
            from data_import.models import FileUpload

            # Scope to the exact project the token was minted for. Filtering by
            # organization instead would let a token for project A read an upload that
            # belongs to project B in the same organization — a tenancy leak, since
            # organization membership does not imply access to every project in it.
            upload = FileUpload.objects.get(file=normalized, project=project)
        except FileUpload.DoesNotExist:
            return _add_cors_headers(HttpResponse(status=404))
        except Exception as exc:
            logger.error(f'Error looking up FileUpload for {url_path}: {exc}')
            return _add_cors_headers(HttpResponse(status=500))

        try:
            content_type, _ = mimetypes.guess_type(upload.file.name)
            # Do not wrap open() in `with` — RangedFileResponse streams the handle.
            response = RangedFileResponse(
                request,
                upload.file.open(mode='rb'),
                content_type=content_type or 'application/octet-stream',
            )
            # Advertise Range even on full-body 200 so browsers enable seeking
            # (django-ranged-fileresponse only sets this when HTTP_RANGE is present).
            response['Accept-Ranges'] = 'bytes'
            return _add_cors_headers(response)
        except Exception as exc:
            logger.error(f'Error serving local upload {url_path}: {exc}')
            return _add_cors_headers(HttpResponse(status=500))
