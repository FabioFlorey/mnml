"""Synthetic fixtures only: exercise real local media processing."""
import io
import pathlib
import shutil
import struct
import subprocess
import tempfile
import unittest
import wave

from apps.media import backend


@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg unavailable")
class MediaEditTests(unittest.TestCase):
    def apply(self, data, query):
        return backend.edit(io.BytesIO(data), len(data), query)

    def test_audio_trim_and_reverse(self):
        original = io.BytesIO()
        samples = list(range(8000)) + list(range(-8000, 0))
        with wave.open(original, "wb") as w:
            w.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
            w.writeframes(struct.pack("<16000h", *samples))
        trimmed, mime = self.apply(original.getvalue(), "kind=audio&op=trim&start=0.25&end=1.25")
        self.assertEqual(mime, "audio/wav")
        reversed_audio, mime = self.apply(trimmed, "kind=audio&op=reverse")
        with wave.open(io.BytesIO(reversed_audio), "rb") as w:
            self.assertEqual(w.getnframes(), 8000)
            output = struct.unpack("<8000h", w.readframes(8000))
        self.assertEqual(output, tuple(reversed(samples[2000:10000])))

    def test_video_trim_rotate_and_mirror(self):
        with tempfile.TemporaryDirectory() as directory:
            p = pathlib.Path(directory) / "fixture.mp4"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                            "testsrc2=size=160x96:rate=10:duration=2",
                            "-c:v", "libx264", "-threads", "1", "-pix_fmt", "yuv420p", str(p)], check=True)
            data, mime = self.apply(p.read_bytes(), "kind=video&op=trim&start=0.5&end=1.5")
            self.assertEqual(mime, "video/mp4")
            data, _ = self.apply(data, "kind=video&op=right")
            data, _ = self.apply(data, "kind=video&op=flip-h")
            data, _ = self.apply(data, "kind=video&op=flip-v")
            p.write_bytes(data)
            info = backend.probe(p)
            video = next(s for s in info["streams"] if s["codec_type"] == "video")
            self.assertEqual((video["width"], video["height"]), (96, 160))
            self.assertAlmostEqual(float(info["format"]["duration"]), 1.0, delta=.15)
            data, _ = self.apply(data, "kind=video&op=angle&angle=45")
            p.write_bytes(data)
            video = next(s for s in backend.probe(p)["streams"] if s["codec_type"] == "video")
            self.assertGreater(video["width"], 96)
            self.assertGreater(video["height"], 160)

    def test_video_grade_preserves_audio_and_duration(self):
        with tempfile.TemporaryDirectory() as directory:
            p = pathlib.Path(directory) / "fixture.mp4"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                            "testsrc2=size=160x96:rate=10:duration=2",
                            "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=16000:duration=2",
                            "-c:v", "libx264", "-threads", "1", "-pix_fmt", "yuv420p",
                            "-c:a", "aac", "-shortest", str(p)], check=True)
            mapping = bytearray()
            for b in range(backend.GRADE_SIZE):
                for g in range(backend.GRADE_SIZE):
                    for r in range(backend.GRADE_SIZE):
                        gray = round((.2126*r + .7152*g + .0722*b)*255/(backend.GRADE_SIZE-1))
                        mapping.extend([gray]*3)
            data, mime = self.apply(bytes(mapping) + p.read_bytes(), "kind=video&op=grade&grain=0&vignette=0")
            self.assertEqual(mime, "video/mp4")
            p.write_bytes(data)
            info = backend.probe(p)
            video = next(s for s in info["streams"] if s["codec_type"] == "video")
            self.assertEqual((video["width"], video["height"]), (160, 96))
            self.assertTrue(any(s["codec_type"] == "audio" for s in info["streams"]))
            self.assertAlmostEqual(float(info["format"]["duration"]), 2, delta=.15)
            raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(p),
                                           "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"])
            self.assertTrue(all(max(raw[i:i+3])-min(raw[i:i+3]) <= 4 for i in range(0,len(raw),3)))
            data, _ = self.apply(bytes(mapping) + data, "kind=video&op=grade&grain=15&vignette=20")
            self.assertTrue(data)
            data, _ = self.apply(bytes(mapping) + data, "kind=video&op=grade&grain=0&vignette=-20")
            self.assertTrue(data)
            with self.assertRaises(ValueError):
                self.apply(b"short", "kind=video&op=grade&grain=0&vignette=0")

    def test_censor_replaces_every_channel(self):
        original = io.BytesIO()
        with wave.open(original, "wb") as w:
            w.setparams((2, 2, 8000, 0, "NONE", "not compressed"))
            w.writeframes(struct.pack("<32000h", *([1234, -2345] * 16000)))
        for op in ("mute", "beep"):
            data, mime = self.apply(original.getvalue(), f"kind=audio&op={op}&start=0.25&end=0.75")
            self.assertEqual(mime, "audio/wav")
            with wave.open(io.BytesIO(data), "rb") as w:
                self.assertEqual((w.getnchannels(), w.getframerate(), w.getnframes()), (2, 8000, 16000))
                samples = struct.unpack("<32000h", w.readframes(16000))
            self.assertEqual(samples[:4000], (1234, -2345) * 2000)
            self.assertEqual(samples[12000:], (1234, -2345) * 10000)
            inside = samples[4000:12000]
            if op == "mute":
                self.assertEqual(set(inside), {0})
            else:
                self.assertTrue(all(inside[i] == inside[i+1] for i in range(0,len(inside),2)))
                self.assertGreater(max(inside), 5000)
                self.assertLess(min(inside), -5000)

    def test_multiple_censor_regions(self):
        import json
        original = io.BytesIO()
        with wave.open(original, "wb") as w:
            w.setparams((2, 2, 8000, 0, "NONE", "not compressed"))
            w.writeframes(struct.pack("<48000h", *([1234, -2345] * 24000)))
        regions = [{"start": .25, "end": .75, "type": "beep"},
                   {"start": 1.0, "end": 1.25, "type": "mute"},
                   {"start": 2.0, "end": 2.5, "type": "beep"}]
        def payload(items):
            raw = json.dumps(items).encode()
            return len(raw).to_bytes(4, "big") + raw + original.getvalue()
        data, mime = self.apply(payload(regions), "kind=audio&op=censor")
        self.assertEqual(mime, "audio/wav")
        with wave.open(io.BytesIO(data), "rb") as w:
            self.assertEqual((w.getnchannels(), w.getframerate(), w.getnframes()), (2, 8000, 24000))
            samples = struct.unpack("<48000h", w.readframes(24000))
        self.assertEqual(samples[:4000], (1234, -2345)*2000)
        self.assertEqual(set(samples[16000:20000]), {0})
        self.assertEqual(samples[20000:32000], (1234, -2345)*6000)
        self.assertEqual(samples[40000:], (1234, -2345)*4000)
        for a,b in [(4000,12000),(32000,40000)]:
            tone = samples[a:b:2]
            self.assertGreater(max(tone), 5000)
            self.assertEqual(tone, samples[a+1:b:2])
            self.assertAlmostEqual(sum(x<=0<y for x,y in zip(tone,tone[1:])), 500, delta=2)
        for invalid in [[], [dict(regions[0], type="invalid")], [regions[0], dict(regions[1], start=.5)], [dict(regions[0], end=4)]]:
            with self.assertRaises(ValueError):
                self.apply(payload(invalid), "kind=audio&op=censor")

    def test_extract_unfinalized_webm_recording(self):
        with tempfile.TemporaryDirectory() as directory:
            p = pathlib.Path(directory) / "recording.webm"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                            "sine=frequency=440:sample_rate=48000:duration=1",
                            "-c:a", "libopus", "-live", "1", str(p)], check=True)
            data, mime = self.apply(p.read_bytes(), "kind=audio&op=extract")
            self.assertEqual(mime, "audio/wav")
            with wave.open(io.BytesIO(data), "rb") as w:
                self.assertAlmostEqual(w.getnframes()/w.getframerate(), 1, delta=.15)

    def test_audio_effects_preserve_duration(self):
        with tempfile.TemporaryDirectory() as directory:
            p = pathlib.Path(directory) / "fixture.wav"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                            "sine=frequency=440:sample_rate=16000:duration=2", str(p)], check=True)
            data = p.read_bytes()
            for op, amount in (("pitch", -6), ("pitch", 6), ("robot", 80), ("radio", 80),
                               ("echo", 55), ("gain", -6), ("fade-in", 1), ("fade-out", 1)):
                with self.subTest(op=op, amount=amount):
                    out, mime = self.apply(data, f"kind=audio&op={op}&amount={amount}")
                    self.assertEqual(mime, "audio/wav")
                    with wave.open(io.BytesIO(out), "rb") as w:
                        self.assertEqual(w.getframerate(), 16000)
                        self.assertAlmostEqual(w.getnframes()/w.getframerate(), 2, delta=.04)
                        self.assertNotEqual(w.readframes(w.getnframes()), data[44:])
            for query in ("kind=audio&op=beep&start=0&end=3",
                          "kind=audio&op=mute&start=1&end=0",
                          "kind=audio&op=pitch&amount=25",
                          "kind=audio&op=robot&amount=nan"):
                with self.assertRaises(ValueError):
                    self.apply(data, query)

    def test_extract_audio_from_video(self):
        with tempfile.TemporaryDirectory() as directory:
            p = pathlib.Path(directory) / "fixture.mp4"
            silent = pathlib.Path(directory) / "silent.mp4"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                            "testsrc2=size=160x96:rate=10:duration=3",
                            "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=16000:duration=1",
                            "-c:v", "libx264", "-threads", "1", "-pix_fmt", "yuv420p",
                            "-c:a", "aac", str(p)], check=True)
            data, mime = self.apply(p.read_bytes(), "kind=audio&op=extract")
            self.assertEqual(mime, "audio/wav")
            with wave.open(io.BytesIO(data), "rb") as w:
                self.assertEqual(w.getframerate(), 16000)
                self.assertAlmostEqual(w.getnframes()/w.getframerate(), 1, delta=.15)
                samples = struct.unpack(f"<{w.getnframes()}h", w.readframes(w.getnframes()))
                self.assertGreater(max(samples), 100)
            subprocess.run(["ffmpeg", "-v", "error", "-i", str(p),
                            "-an", "-c:v", "copy", str(silent)], check=True)
            with self.assertRaisesRegex(ValueError, "No audio track"):
                self.apply(silent.read_bytes(), "kind=audio&op=extract")
            with self.assertRaises(ValueError):
                backend.parse_edit("kind=video&op=extract")

    def test_audio_speed(self):
        source = io.BytesIO()
        import math
        samples = [round(12000 * math.sin(2 * math.pi * 440 * i / 16000)) for i in range(64000)]
        with wave.open(source, "wb") as w:
            w.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
            w.writeframes(struct.pack("<64000h", *samples))
        for rate in (.5, 1.5, 2):
            data, mime = self.apply(source.getvalue(), f"kind=audio&op=speed&amount={rate}")
            self.assertEqual(mime, "audio/wav")
            with wave.open(io.BytesIO(data), "rb") as w:
                self.assertEqual(w.getframerate(), 16000)
                self.assertAlmostEqual(w.getnframes()/16000, 4/rate, delta=.2)
                out = struct.unpack("<16000h", w.readframes(16000))
            crossings = sum(a <= 0 < b for a, b in zip(out, out[1:]))
            self.assertAlmostEqual(crossings, 440, delta=12)
        with self.assertRaises(ValueError):
            backend.parse_edit("kind=audio&op=speed&amount=0.1")

    def test_video_subtitles(self):
        import json
        with tempfile.TemporaryDirectory() as directory:
            p = pathlib.Path(directory) / "fixture.mp4"
            out = pathlib.Path(directory) / "captioned.mp4"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                            "color=c=black:s=320x240:r=20:d=3",
                            "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=16000:duration=3",
                            "-c:v", "libx264", "-threads", "1", "-pix_fmt", "yuv420p",
                            "-c:a", "aac", "-shortest", str(p)], check=True)
            def payload(cues):
                data = json.dumps(cues).encode("utf-8")
                return len(data).to_bytes(4, "big") + data + p.read_bytes()
            cue = {"start": .5, "end": 1.5, "text": "Test caption"}
            data, mime = self.apply(payload([cue]), "kind=video&op=subtitles")
            self.assertEqual(mime, "video/mp4")
            out.write_bytes(data)
            info = backend.probe(out)
            self.assertTrue(any(s["codec_type"] == "audio" for s in info["streams"]))
            self.assertAlmostEqual(float(info["format"]["duration"]), 3, delta=.15)
            for t, visible in ((.1, False), (1, True), (2, False)):
                raw = subprocess.check_output(["ffmpeg", "-v", "error", "-ss", str(t), "-i",
                                               str(out), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "pipe:1"])
                self.assertEqual(len(raw), 320*240)
                self.assertEqual(sum(v > 150 for v in raw) > 20, visible)
            for invalid in ([dict(cue, end=4)], [cue, dict(cue, start=1)], [dict(cue, text="")]):
                with self.assertRaises(ValueError):
                    self.apply(payload(invalid), "kind=video&op=subtitles")

    def test_automatic_subtitles(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as directory:
            p = pathlib.Path(directory) / "fixture.mp4"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                            "color=c=black:s=160x96:r=10:d=2",
                            "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=16000:duration=2",
                            "-c:v", "libx264", "-threads", "1", "-pix_fmt", "yuv420p",
                            "-c:a", "aac", "-shortest", str(p)], check=True)
            expected = b"1\n00:00:00,250 --> 00:00:01,500\nTest speech\n"
            real_run = backend.transcription.run
            def engine(args, timeout, cwd, cancel=None):
                if args[0] == backend.transcription.executable():
                    self.assertIn("-osrt", args)
                    self.assertIn("auto", args)
                    pathlib.Path(args[args.index("-of")+1]).with_suffix(".srt").write_bytes(expected)
                else:
                    real_run(args, timeout, cwd, cancel)
            with patch.object(backend.transcription, "executable", return_value="test-whisper-cli"), \
                 patch.object(backend.transcription, "available", return_value=True), \
                 patch.object(backend.transcription, "run", side_effect=engine):
                data, mime = self.apply(p.read_bytes(), "kind=video&op=transcribe")
            self.assertEqual(data, expected)
            self.assertEqual(mime, "text/plain; charset=utf-8")
            with patch.object(backend.transcription, "available", return_value=False):
                with self.assertRaisesRegex(ValueError, "Whisper model unavailable"):
                    self.apply(p.read_bytes(), "kind=video&op=transcribe")
            silent = pathlib.Path(directory) / "silent.mp4"
            subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-an",
                            "-c:v", "copy", str(silent)], check=True)
            with self.assertRaisesRegex(ValueError, "no audio track"):
                self.apply(silent.read_bytes(), "kind=video&op=transcribe")

    def test_invalid_arguments(self):
        for query in ("kind=audio&op=left", "kind=video&op=angle&angle=nan",
                      "kind=audio&op=trim&start=2&end=1", "kind=audio&op=reverse&path=x",
                      "kind=video&kind=audio&op=reverse"):
            with self.subTest(query=query), self.assertRaises(ValueError):
                backend.parse_edit(query)
