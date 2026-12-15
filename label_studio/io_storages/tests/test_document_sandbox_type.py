"""Which response content types get the document sandbox.

The rule fails closed: a response is left unsandboxed only when its whole Content-Type is a single,
well-formed media type on the inline-safe list. Anything else, including a list of types, a type the
browser renders as a document, or a value that does not parse, is sandboxed. The same cases are
checked against the streamer (Go) and the nginx $uploaded_file_csp map.
"""

import pytest
from io_storages.utils import is_sandboxed_document_type


@pytest.mark.parametrize(
    'content_type',
    [
        'image/png',
        'image/jpeg',
        'IMAGE/JPEG',
        'image/webp',
        'image/vnd.microsoft.icon',
        'audio/mpeg',
        'audio/wav',
        'video/mp4',
        'video/webm',
        'application/pdf',
        'application/json',
        'application/octet-stream',
        'text/plain',
        'text/plain; charset=utf-8',
        'Text/Plain;Charset=UTF-8',
        'text/csv',
        ' image/png ',
        'image/png ; name=a',
    ],
)
def test_inline_safe_type_is_not_sandboxed(content_type):
    assert is_sandboxed_document_type(content_type) is False


@pytest.mark.parametrize(
    'content_type',
    [
        # Types a browser renders as a document
        'text/html',
        'TEXT/HTML; charset=UTF-8',
        '  text/html  ',
        'image/svg+xml',
        'IMAGE/SVG+XML',
        'application/xhtml+xml',
        'application/xml',
        'text/xml',
        'text/xsl',
        'application/xslt+xml',
        'application/atom+xml',
        'application/rss+xml',
        'image/svg',
        # A list of types: the browser uses the last valid one
        'text/plain, text/html',
        'text/plain; charset=utf-8, text/html',
        'text/plain; a=1, image/svg+xml',
        'text/html,',
        'text/html, invalid',
        'image/png,image/png',
        'image/png; a="x,y"',
        # Missing, empty or unparseable: the browser may sniff the body
        None,
        '',
        '   ',
        'image',
        'image/',
        '/png',
        'image /png',
        'image/ png',
        'image/png/x',
        '*/*',
        'unknown/unknown',
        '\x0cimage/png',
        # Not on the inline-safe list
        'text/markdown',
        'application/javascript',
        'text/javascript',
        'application/x-unknown',
        'binary/octet-stream',
    ],
)
def test_other_types_are_sandboxed(content_type):
    assert is_sandboxed_document_type(content_type) is True
