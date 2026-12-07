import io, math, shutil, struct, unittest, wave
from apps.media import backend

@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg unavailable")
class Waveform(unittest.TestCase):
    def fixture(self):
        f=io.BytesIO()
        with wave.open(f,"wb") as w:
            w.setparams((2,2,8000,0,"NONE","not compressed"))
            samples=[]
            for i in range(16000):
                amp=3000 if i<8000 else 24000
                v=round(amp*math.sin(2*math.pi*i/16))
                samples.extend((v,-v))
            w.writeframes(struct.pack("<"+"h"*len(samples),*samples))
        return f.getvalue()

    def test_signed_stereo_peaks_and_duration(self):
        raw=self.fixture()
        result=backend.waveform(io.BytesIO(raw),len(raw))
        self.assertEqual(result["rate"],8000)
        self.assertEqual(result["frames"],16000)
        self.assertEqual(len(result["bins"]),960)
        for i in range(480):
            expected=(3000 if i<240 else 24000)/32768
            self.assertAlmostEqual(result["bins"][2*i],-expected,places=4)
            self.assertAlmostEqual(result["bins"][2*i+1],expected,places=4)
        self.assertEqual(raw,self.fixture())

    def test_limits_and_cancel_release(self):
        raw=self.fixture()
        with self.assertRaises(ValueError):backend.waveform(io.BytesIO(raw),backend.WAVE_BYTES+1)
        def cancel():raise ValueError("cancelled")
        with self.assertRaisesRegex(ValueError,"cancelled"):backend.waveform(io.BytesIO(raw),len(raw),cancel)
        self.assertEqual(backend.waveform(io.BytesIO(raw),len(raw))["frames"],16000)
        with self.assertRaises(ValueError):backend.waveform(io.BytesIO(raw[:10]),len(raw))

    def test_short_clip(self):
        f=io.BytesIO()
        with wave.open(f,"wb") as w:
            w.setparams((1,2,8000,0,"NONE","not compressed"))
            w.writeframes(struct.pack("<80h",*([8192]*80)))
        raw=f.getvalue();result=backend.waveform(io.BytesIO(raw),len(raw))
        self.assertEqual(result["frames"],80)
        self.assertEqual(result["bins"],[0.0,.25]*480)
