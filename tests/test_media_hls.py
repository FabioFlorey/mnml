"""HLS import with synthetic segments; never contact an external host."""
import pathlib
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from apps.media import backend, hls

BASE="https://example.invalid/video/index.m3u8"

class HlsTests(unittest.TestCase):
    def test_parser(self):
        plan=hls.parse(b"#EXTM3U\n#EXTINF:2.0,\nclip.ts\n#EXT-X-ENDLIST\n",BASE)
        self.assertEqual(plan["segments"],["https://example.invalid/video/clip.ts"])
        for value in [
            "#EXTM3U\n#EXTINF:1,\nclip.ts\n",
            "#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI=\"secret\"\n#EXTINF:1,\nclip.ts\n#EXT-X-ENDLIST\n",
            "#EXTM3U\n#EXTINF:1,\nfile:///private\n#EXT-X-ENDLIST\n",
            "#EXTM3U\n#EXTINF:1,\nhttp://example.invalid/clip.ts\n#EXT-X-ENDLIST\n",
            "#EXTM3U\n#EXT-X-BYTERANGE:4@0\n#EXTINF:1,\nclip.ts\n#EXT-X-ENDLIST\n",
            "#EXTM3U\n#EXTINF:nan,\nclip.ts\n#EXT-X-ENDLIST\n",
        ]:
            with self.subTest(value=value),self.assertRaises(ValueError):
                hls.parse(value.encode(),BASE)
        variants=hls.parse(b"#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000\nlow.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=4000000\nhigh.m3u8\n",BASE)
        self.assertEqual(variants["variants"][0],(2000000,"https://example.invalid/video/low.m3u8"))

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"),"FFmpeg unavailable")
    def test_import_synthetic(self):
        for fragmented in (False,True):
            with self.subTest(fragmented=fragmented), tempfile.TemporaryDirectory() as d:
                folder=pathlib.Path(d)
                cmd=["ffmpeg","-v","error","-f","lavfi","-i","color=c=blue:s=160x96:r=10:d=2",
                     "-f","lavfi","-i","sine=frequency=440:sample_rate=44100:duration=2",
                     "-c:v","libx264","-threads","1","-pix_fmt","yuv420p","-g","10","-sc_threshold","0",
                     "-c:a","aac","-f","hls","-hls_time","1","-hls_list_size","0"]
                if fragmented:cmd+=["-hls_segment_type","fmp4"]
                subprocess.run(cmd+["index.m3u8"],cwd=d,check=True,timeout=20)
                manifest=(folder/"index.m3u8").read_bytes()
                calls=[]
                def fetch(url,**kwargs):
                    calls.append(url)
                    name=url.rsplit("/",1)[1]
                    data=(folder/name).read_bytes()
                    mime="application/vnd.apple.mpegurl" if name.endswith(".m3u8") else "video/mp4" if fragmented else "video/mp2t"
                    self.assertIn(mime,kwargs["media_types"])
                    self.assertLessEqual(len(data),kwargs["max_bytes"])
                    if kwargs.get("check_active"):kwargs["check_active"]()
                    return data,url,{"content_type":mime}
                with patch.object(hls.downloader,"fetch",side_effect=fetch):
                    data,mime,name=backend.import_url(BASE,limit=4*1024*1024)
                    self.assertEqual(mime,"video/mp4")
                    self.assertEqual(name,"output.mp4")
                    out=folder/"test.mp4";out.write_bytes(data)
                    self.assertGreater(float(backend.probe(out)["format"]["duration"]),1.8)
                    self.assertEqual(calls[0],BASE)
                    self.assertGreaterEqual(len(calls),3)
                    with backend.import_url(BASE,limit=4*1024*1024,read_output=lambda p:p.open("rb"))[0] as stream:
                        self.assertFalse(pathlib.Path(stream.name).exists())
                        self.assertEqual(stream.read(),data)
                with patch.object(hls.downloader,"fetch",side_effect=AssertionError("Must not fetch")),self.assertRaisesRegex(ValueError,"cancelled"):
                    def cancelled():raise ValueError("cancelled")
                    hls.import_hls(manifest,BASE,4*1024*1024,cancelled)
