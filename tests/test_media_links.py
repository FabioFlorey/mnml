"""URL imports: only direct public media, bounded downloads, no external requests."""
import io
import socket
import unittest
from unittest.mock import patch
from apps.media import backend as media
from shared import public_http as rss


class Response:
    def __init__(self, body=b"", status=200, **headers):
        self.body = io.BytesIO(body)
        self.status = status
        self.headers = {k.replace("_", "-").lower(): v for k, v in headers.items()}

    def getheader(self, name, default=None):
        return self.headers.get(name.lower(), default)

    def read1(self, size):
        return self.body.read(size)


class MediaLinks(unittest.TestCase):
    def public_dns(self, host, port, **kwargs):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", port))]

    def test_import_type_and_filename(self):
        for kind, extension in (("image/png", ".png"), ("video/mp4", ".mp4"), ("audio/mpeg", ".mp3")):
            with patch.object(rss.socket, "getaddrinfo", side_effect=self.public_dns), \
                 patch.object(rss.http.client, "HTTPSConnection") as conn:
                conn.return_value.getresponse.return_value = Response(b"media", Content_Type=kind, Content_Length="5")
                raw, mime, filename = media.import_url("https://example.com/my%20file")
                self.assertEqual((raw, mime, filename), (b"media", kind, "my-file"+extension))
                headers = conn.return_value.request.call_args.kwargs["headers"]
                self.assertNotIn("Cookie", headers)
                self.assertNotIn("Authorization", headers)
                self.assertEqual(headers["Accept-Encoding"], "identity")

    def test_direct_import_returns_open_disk_file(self):
        from contextlib import ExitStack
        raw=b"fixture"*65536
        with patch.object(rss.socket,"getaddrinfo",side_effect=self.public_dns),patch.object(rss.http.client,"HTTPSConnection") as conn:
            conn.return_value.getresponse.return_value=Response(raw,Content_Type="video/mp4",Content_Length=str(len(raw)))
            with ExitStack() as stack:
                stream,mime,name=media.import_url("https://example.org/clip.mp4",read_output=lambda p:stack.enter_context(p.open("rb")))
                self.assertEqual(mime,"video/mp4")
                self.assertEqual(name,"clip.mp4")
                self.assertFalse(stream.closed)
                self.assertEqual(stream.read(),raw)
                # The private job directory is already removed, but the
                # open descriptor remains valid until HTTP delivery ends.
                from pathlib import Path
                self.assertFalse(Path(stream.name).exists())
            self.assertTrue(stream.closed)

    def test_private_redirect_and_private_dns(self):
        for address in ("127.0.0.1", "192.168.1.1", "169.254.169.254", "224.0.0.1"):
            with patch.object(rss.socket, "getaddrinfo", return_value=[
                (socket.AF_INET, socket.SOCK_STREAM, 6, "", (address, 443))
            ]), patch.object(rss.http.client, "HTTPSConnection") as conn:
                with self.assertRaises(ValueError):
                    media.import_url("https://example.com/private")
                conn.assert_not_called()
        def dns(host, port, **kwargs):
            if host == "example.com":
                return self.public_dns(host, port, **kwargs)
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", port))]
        with patch.object(rss.socket, "getaddrinfo", side_effect=dns), \
             patch.object(rss.http.client, "HTTPSConnection") as conn:
            conn.return_value.getresponse.return_value = Response(status=302, Location="https://localhost/private")
            with self.assertRaises(ValueError):
                media.import_url("https://example.com/redirect")
            self.assertEqual(conn.call_count, 1)

    def test_reject_invalid_media(self):
        for response in (
            Response(b"<html>not media</html>", Content_Type="text/html"),
            Response(b"<svg/>", Content_Type="image/svg+xml"),
            Response(b"", Content_Type="audio/mpeg"),
            Response(b"short", Content_Type="video/mp4", Content_Length="10"),
            Response(b"", Content_Type="image/png", Content_Length=str(media.LIMIT+1)),
        ):
            with patch.object(rss.socket, "getaddrinfo", side_effect=self.public_dns), \
                 patch.object(rss.http.client, "HTTPSConnection") as conn:
                conn.return_value.getresponse.return_value = response
                with self.assertRaises(ValueError):
                    media.import_url("https://example.com/media")

    def test_streaming_limit_and_invalid_urls(self):
        with patch.object(rss.socket, "getaddrinfo", side_effect=self.public_dns), \
             patch.object(rss.http.client, "HTTPSConnection") as conn:
            conn.return_value.getresponse.return_value = Response(b"123456", Content_Type="image/png")
            with self.assertRaises(ValueError):
                rss.fetch("https://example.com/file", media_types=media.MEDIA_TYPES, max_bytes=5)
        for url in ("file:///etc/passwd", "https://user:pass@example.com/media", "https://example.com:1234/file"):
            with self.assertRaises(ValueError):
                media.import_url(url)

    def test_playlist_receipt_limit(self):
        from apps.media.hls import MAX_PLAYLIST
        for kind in ("application/vnd.apple.mpegurl","application/octet-stream"):
            response=Response(b"x"*(MAX_PLAYLIST+1),Content_Type=kind)
            with patch.object(rss.socket,"getaddrinfo",side_effect=self.public_dns),patch.object(rss.http.client,"HTTPSConnection") as conn:
                conn.return_value.getresponse.return_value=response
                with self.assertRaisesRegex(ValueError,"import size limit"):
                    media.import_url("https://example.com/index.m3u8")
        with patch.object(rss.socket,"getaddrinfo",side_effect=self.public_dns),patch.object(rss.http.client,"HTTPSConnection") as conn:
            response=Response(b"",Content_Type="application/vnd.apple.mpegurl",Content_Length=str(MAX_PLAYLIST+1))
            conn.return_value.getresponse.return_value=response
            with self.assertRaisesRegex(ValueError,"import size limit"):
                media.import_url("https://example.com/stream")
            self.assertEqual(response.body.tell(),0)

    def test_selected_import_limit(self):
        with patch.object(rss.socket, "getaddrinfo", side_effect=self.public_dns), \
             patch.object(rss.http.client, "HTTPSConnection") as conn:
            conn.return_value.getresponse.return_value = Response(b"media", Content_Type="image/png", Content_Length=str(64*1024*1024))
            with self.assertRaisesRegex(ValueError, "import size limit"):
                media.import_url("https://example.com/image",limit=32*1024*1024)
        with self.assertRaises(ValueError):
            media.import_url("https://example.com/image",limit=media.LIMIT+1)
