"""Generate only synthetic/public speech instrumentation assets."""
from pathlib import Path
import subprocess,sys,wave,shutil
root=Path(__file__).resolve().parents[2]
out=root/"android/build/generated/media-stress-fixtures"
out.mkdir(parents=True,exist_ok=True)
speech=root/"android/build/native/whisper-1.9.6/samples/jfk.wav"
with wave.open(str(speech),"rb") as f:
    assert (f.getframerate(),f.getnchannels(),f.getsampwidth())==(16000,1,2)
    (out/"speech.pcm").write_bytes(f.readframes(f.getnframes()))
sys.path.insert(0,str(root))
sys.path.insert(0,str(root/"tests"))
from test_media_raw import dng_fixture
(out/"fixture.dng").write_bytes(dng_fixture())
subprocess.run(["ffmpeg","-v","error","-y","-f","lavfi","-i","testsrc2=size=1280x720:rate=24:duration=60",
    "-f","lavfi","-i","sine=frequency=440:sample_rate=48000:duration=60","-c:v","libx264","-preset","ultrafast",
    "-threads","2","-crf","25","-pix_fmt","yuv420p","-c:a","aac","-shortest",str(out/"video.mp4")],check=True)
print("Generated 60-second 720p synthetic video, DNG, public speech PCM")
