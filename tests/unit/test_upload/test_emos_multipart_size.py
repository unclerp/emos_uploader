import json
from unittest.mock import Mock

import pytest

from src.video_organizer.core.retry_policy import UploadFailure
from src.video_organizer.upload.emos_uploader import MIB, RobustEmosVideoUploader


EMOS_RANGE = {"min": 5 * MIB, "max": 5 * 1024 * MIB}


@pytest.mark.parametrize(
    ("size", "expected_mib"),
    [
        (2 * 1024 * MIB, 50),
        (65 * 1024 * MIB, 100),
        (800 * 100 * MIB, 100),
        (800 * 100 * MIB + 1, 150),
        (150 * 1024 * MIB, 200),
    ],
)
def test_automatic_parts_in_50_mib_steps(tmp_path, size, expected_mib):
    uploader = RobustEmosVideoUploader("test", cache_dir=tmp_path, auto_chunk_size=True)

    assert uploader._multipart_size(size, EMOS_RANGE) == expected_mib * MIB


def test_storage_limits_and_fixed_size(tmp_path):
    uploader = RobustEmosVideoUploader(
        "test", cache_dir=tmp_path, chunk_size_mb=50, auto_chunk_size=True,
    )

    assert uploader._multipart_size(MIB, {"min": 70 * MIB, "max": 140 * MIB}) == 100 * MIB
    assert uploader._multipart_size(MIB, str(73 * MIB)) == 73 * MIB
    with pytest.raises(UploadFailure, match="800"):
        uploader._multipart_size(800 * 100 * MIB + 1, {"min": 5 * MIB, "max": 140 * MIB})

    uploader.auto_chunk_size = False
    assert uploader._multipart_size(MIB, {"min": 70 * MIB, "max": 140 * MIB}) == 70 * MIB
    with pytest.raises(UploadFailure, match="800"):
        uploader._multipart_size(800 * 50 * MIB + 1, EMOS_RANGE)


def test_resolved_geometry_is_used_for_credentials_slicing_and_resume(tmp_path):
    file = tmp_path / "video.mkv"
    file.write_bytes(b"abcdefgh")
    data = {"type": "multipart", "file_id": "first", "data": {"multipart_size": 3}}
    presigns = [{"number": i, "upload_url": f"https://storage.example/{i}"} for i in (1, 2, 3)]
    uploader = RobustEmosVideoUploader("test", cache_dir=tmp_path, max_workers=1)
    uploader.session = Mock()
    uploader.session.post.return_value = Mock(status_code=200, json=Mock(return_value=presigns))
    uploader.session.put.return_value = Mock(status_code=200, headers={"ETag": "sent"})
    uploader._complete_multipart = Mock(return_value=False)

    assert not uploader.step3_chunk_upload(file, data, cache_key="video")
    assert json.loads(uploader.session.post.call_args.kwargs["data"]) == {"number": 3}
    assert [
        (call.kwargs["headers"]["Content-Length"], call.kwargs["data"])
        for call in uploader.session.put.call_args_list
    ] == [("3", b"abc"), ("3", b"def"), ("2", b"gh")]

    cache_file = uploader._get_cache_file_path("video")
    cache = json.loads(cache_file.read_text())
    assert cache["part_size"] == 3

    # 模拟只完成第一片的断点，切换配置后仍按旧的大小续传。
    cache["uploaded_chunks"] = [0]
    cache["uploaded_etags"] = cache["uploaded_etags"][:1]
    cache_file.write_text(json.dumps(cache))
    uploader.chunk_size_mb = 300
    uploader.auto_chunk_size = True
    uploader.session.reset_mock()
    uploader._complete_multipart.return_value = True
    assert uploader.step3_chunk_upload(file, data, cache_key="video", resume_from_cache=True)
    uploader.session.post.assert_not_called()
    assert [call.kwargs["data"] for call in uploader.session.put.call_args_list] == [b"def", b"gh"]


def test_legacy_multipart_cache_requires_new_upload_credentials(tmp_path):
    file = tmp_path / "video.mkv"
    file.write_bytes(b"abcdefgh")
    data = {"type": "multipart", "file_id": "old", "data": {"multipart_size": 3}}
    uploader = RobustEmosVideoUploader("test", cache_dir=tmp_path)
    uploader._save_upload_cache("video", data, [0], file)
    uploader.session = Mock()

    assert not uploader.step3_chunk_upload(file, data, cache_key="video", resume_from_cache=True)
    uploader.session.post.assert_not_called()
    uploader.session.put.assert_not_called()
