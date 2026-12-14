"""Use the actual Pixel's bundled FFmpeg and Whisper with public/synthetic audio.

Run as the repository owner with one authorized adb device. No user recordings,
notes database, microphone, or installed app files are accessed.
"""
import os
import pathlib
import subprocess as sp
import tempfile
import time
from unittest.mock import patch
from contextlib import closing
import sys
ROOT=pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
from apps.planner import transcription as t

def main():
    """Verify bounded streaming transcription of short and long recordings on a device."""
    remote=sp.check_output(["adb","shell","mktemp","-d","/data/local/tmp/pea-lesson.XXXXXX"],text=True).strip()
    assert remote.startswith("/data/local/tmp/pea-lesson.")
    try:
        lib=ROOT/"android/native-libs/arm64-v8a"
        models=ROOT/"android/native-models"
        for p in [lib/"libpea_whisper.so",lib/"libpea_ffmpeg.so",*lib.glob("libav*_pea.so"),*lib.glob("libsw*_pea.so"),models/"small-q8_0.bin",models/"vad.bin"]:
            sp.run(["adb","push",str(p),remote+"/"+p.name],check=True,stdout=sp.DEVNULL)
        sp.run(["adb","shell","chmod","700",remote+"/libpea_ffmpeg.so",remote+"/libpea_whisper.so"],check=True)
        ffmpeg=remote+"/libpea_ffmpeg.so"
        exe=remote+"/libpea_whisper.so"
        model=remote+"/small-q8_0.bin"
        vad=remote+"/vad.bin"
        sample=ROOT/"android/build/native/whisper-1.9.6/samples/jfk.wav"
        def command(args):
            return ["adb","shell","-T",ffmpeg,*map(str,args[1:])]
        def start_worker(exe,model,vad,batch=False):
            args=["adb","shell","-T",exe,"--pea-live",model,vad]
            if batch:args.append("--batch")
            proc=sp.Popen(args,stdin=sp.PIPE,stdout=sp.PIPE,stderr=sp.DEVNULL,bufsize=0)
            os.set_blocking(proc.stdin.fileno(),False)
            os.set_blocking(proc.stdout.fileno(),False)
            return proc
        with tempfile.TemporaryDirectory() as d:
            for seconds in (6,660):
                source=pathlib.Path(d)/f"lesson-{seconds}.webm"
                if seconds==6:
                    args=["-i",str(sample),"-t","6"]
                else:
                    # 11 minutes, with intelligible speech after 10 minutes.
                    args=["-f","lavfi","-i","anullsrc=r=16000:cl=mono:d=649","-i",str(sample),
                          "-filter_complex","[0:a][1:a]concat=n=2:v=0:a=1[a]","-map","[a]","-t","660"]
                sp.run(["ffmpeg","-v","error",*args,"-c:a","libopus","-b:a","64k",str(source)],check=True)
                name=remote+"/"+source.name
                sp.run(["adb","push",str(source),name],check=True,stdout=sp.DEVNULL)
                begin=time.monotonic();frames=0
                def counted():
                    nonlocal frames
                    with closing(t.decoded_frames(name,lambda:None)) as pcm:
                        for chunk in pcm:
                            frames+=len(chunk)//2
                            yield chunk
                with patch.object(t.native,"command",side_effect=command),patch.object(t,"start_worker",side_effect=start_worker):
                    with closing(counted()) as stream:
                        transcript=t.transcribe_frames(stream,exe,model,vad,lambda:None)
                elapsed=time.monotonic()-begin
                print(f"{frames/16000:.2f}s of audio in {elapsed:.2f}s: {transcript!r}",flush=True)
                assert abs(frames/16000-seconds)<1.0,frames
                assert "american" in transcript.lower(),transcript
                if seconds==660:assert "country" in transcript.lower(),transcript
                print("PASS:",seconds,"seconds, streaming decoder and persistent native worker",flush=True)
    finally:
        sp.run(["adb","shell","rm","-rf",remote],check=True)
if __name__=="__main__":main()
