"""Local-file range responses without buffering the whole file to find its size."""

from django.http.response import FileResponse
from ranged_fileresponse import RangedFileReader, RangedFileResponse


class LocalFilesRangedFileReader(RangedFileReader):
    """Range reader whose size comes from fstat rather than ``read()``."""

    def __init__(self, file_like, size):
        self.f = file_like
        self.size = size
        self.block_size = RangedFileReader.block_size
        self.start = 0
        self.stop = float('inf')


class LocalFilesRangedFileResponse(RangedFileResponse):
    """Ranged response using the caller's already-known file size."""

    def __init__(self, request, file_like, size, *args, **kwargs):
        self.ranged_file = LocalFilesRangedFileReader(file_like, size)
        FileResponse.__init__(self, self.ranged_file, *args, **kwargs)

        if 'HTTP_RANGE' in request.META:
            self.add_range_headers(request.META['HTTP_RANGE'])
