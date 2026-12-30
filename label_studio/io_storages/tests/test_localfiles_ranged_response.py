"""Tests for memory-efficient local-file range responses."""

from django.test import RequestFactory

from io_storages.localfiles.ranged import LocalFilesRangedFileReader, LocalFilesRangedFileResponse


def test_range_reader_initialization_does_not_read_whole_file(tmp_path):
    path = tmp_path / 'video.mp4'
    path.write_bytes(b'0123456789')

    with path.open('rb') as file_handle:
        reader = LocalFilesRangedFileReader(file_handle, path.stat().st_size)

        assert reader.size == 10
        assert file_handle.tell() == 0

        reader.start = 2
        reader.stop = 5
        assert b''.join(reader) == b'234'


def test_range_response_uses_requested_byte_range(tmp_path):
    path = tmp_path / 'video.mp4'
    path.write_bytes(b'0123456789')
    request = RequestFactory().get('/data/local-files/', HTTP_RANGE='bytes=2-5')

    with path.open('rb') as file_handle:
        response = LocalFilesRangedFileResponse(
            request, file_handle, path.stat().st_size, content_type='video/mp4'
        )

        assert response.status_code == 206
        assert response['Content-Range'] == 'bytes 2-5/10'
        assert response['Content-Length'] == '4'
        assert b''.join(response.streaming_content) == b'2345'
