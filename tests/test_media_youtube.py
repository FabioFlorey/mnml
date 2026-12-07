"""YouTube import routing and bounds. No network in unit tests."""
import json
import socket
import sys
import threading
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import pathlib
import tempfile
import unittest
from unittest.mock import patch
from apps.media import youtube, backend


class YouTubeImports(unittest.TestCase):
    def test_video_urls(self):
        key="jNQXAC9IVRw"
        for url in (f"https://www.youtube.com/watch?v={key}&list=abc",
                    f"https://youtu.be/{key}?t=4",
                    f"https://m.youtube.com/shorts/{key}",
                    f"https://music.youtube.com/watch?v={key}"):
            self.assertEqual(youtube.video_id(url),key)
        for url in ("https://youtube.com/playlist?list=abc",
                    "https://youtube.com/watch?v=--evil",
                    f"https://user:pass@youtube.com/watch?v={key}",
                    f"https://youtube.com:8080/watch?v={key}"):
            with self.assertRaises(ValueError):
                youtube.video_id(url)
        self.assertIsNone(youtube.video_id("https://youtube.com.example.org/video.mp4"))

    def test_metadata(self):
        key="jNQXAC9IVRw"
        def run(args, directory, seconds, output, limit=youtube.LIMIT, check_active=None):
            self.assertEqual(args[-1],"https://www.youtube.com/watch?v="+key)
            self.assertIn("--no-cookies-from-browser",args)
            self.assertIn("--no-playlist",args)
            output.write_text(json.dumps({"id":key,"duration":19,"title":"Test"}))
        with patch.object(youtube.shutil,"which",return_value="/fake/exe"),patch.object(youtube,"run",side_effect=run):
            self.assertEqual(youtube.info(key),{"id":key,"duration":19,"title":"Test"})

    def test_download_clip(self):
        key="jNQXAC9IVRw"
        def run(args, directory, seconds, output, limit=youtube.LIMIT, check_active=None):
            self.assertIn("*1.000-3.000",args)
            self.assertIn("--download-sections",args)
            self.assertIn("--force-keyframes-at-cuts",args)
            (pathlib.Path(directory)/"source.mp4").write_bytes(b"fixture")
        for kind,ext,op in [("audio",".wav","extract"),("video",".mp4","normalize")]:
            with patch.object(youtube.shutil,"which",return_value="/fake/exe"),patch.object(youtube,"run",side_effect=run),patch.object(backend,"edit",return_value=(b"clip",kind+"/test")) as edit:
                self.assertEqual(youtube.download(key,kind,1,3),(b"clip",kind+"/test","youtube-"+key+ext))
                self.assertEqual(edit.call_args.args[2],"kind="+kind+"&op="+op)
        for start,end in ((-1,2),(0,86401),(3,2),(0,float("inf"))):
            with self.assertRaises(ValueError):
                youtube.download(key,"video",start,end)

    def test_long_clip_allowed(self):
        def run(args, directory, seconds, output, limit=youtube.LIMIT, check_active=None):
            self.assertIn("*0.000-3600.000", args)
            self.assertGreater(seconds, 180)
            (pathlib.Path(directory)/"source.m4a").write_bytes(b"fixture")
        with patch.object(youtube.shutil,"which",return_value="/fake/exe"), \
             patch.object(youtube,"run",side_effect=run), \
             patch.object(backend,"edit",return_value=(b"clip","audio/wav")):
            self.assertEqual(youtube.download("jNQXAC9IVRw","audio",0,3600)[0], b"clip")

    def test_disconnect_cancels_worker_and_releases_lock(self):
        # Exercise the actual HTTP import route and a real disposable subprocess,
        # without contacting YouTube or using the live server/database.
        import server
        started = threading.Event()
        launch = youtube.run
        workdirs = []
        def observed(args, directory, seconds, output, **kwargs):
            workdirs.append(pathlib.Path(directory))
            started.set()
            return launch(args, directory, seconds, output, **kwargs)
        key = "jNQXAC9IVRw"
        with ThreadingHTTPServer(("127.0.0.1", 0), server.Handler) as http:
            host = "127.0.0.1:" + str(http.server_port)
            worker = threading.Thread(target=http.serve_forever, daemon=True)
            worker.start()
            try:
                with patch.object(server, "HOSTS", {host}), \
                     patch.object(youtube, "command", return_value=([sys.executable,"-c","import time; time.sleep(20)"],"fixture")), \
                     patch.object(youtube, "run", side_effect=observed):
                    body=json.dumps({"youtube":key,"kind":"video","start":0,"end":2}).encode()
                    with socket.create_connection(("127.0.0.1",http.server_port),timeout=3) as client:
                        headers=(f"POST /api/media/import HTTP/1.1\r\nHost: {host}\r\nOrigin: http://{host}\r\n"
                                 f"X-Local-Media: 1\r\nContent-Type: application/json\r\nContent-Length: {len(body)}\r\n\r\n")
                        client.sendall(headers.encode()+body)
                        self.assertTrue(started.wait(3))
                        self.assertTrue(youtube.LOCK.locked())
                        client.shutdown(socket.SHUT_RDWR)
                    self.assertTrue(youtube.LOCK.acquire(timeout=3),"cancelled request still owns lock")
                    youtube.LOCK.release()
                    self.assertTrue(all(not p.exists() for p in workdirs),"temporary download remains")
                # A subsequent metadata request can immediately acquire the lock.
                code="import json; print(json.dumps({'id':'"+key+"','title':'Fixture','duration':19}))"
                with patch.object(server,"HOSTS",{host}),patch.object(youtube,"command",return_value=([sys.executable,"-c",code],"fixture")):
                    conn=HTTPConnection("127.0.0.1",http.server_port,timeout=4)
                    try:
                        conn.request("POST","/api/media/import",json.dumps({"url":"https://youtu.be/"+key}),
                                     {"Origin":"http://"+host,"X-Local-Media":"1","Content-Type":"application/json"})
                        resp=conn.getresponse()
                        self.assertEqual(resp.status,200)
                        self.assertEqual(json.loads(resp.read())["id"],key)
                    finally:conn.close()
            finally:
                http.shutdown()
                worker.join(timeout=3)
