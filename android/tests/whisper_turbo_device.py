"""Controlled Small/Turbo comparison, using the same ARM64 worker and public fixture."""
import os,pathlib,subprocess as sp,threading,time,wave,re,sys
ROOT=pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent))
from apps.planner import transcription as t
from whisper_quality_device import edit_distance

REFERENCE="and so my fellow americans ask not what your country can do for you ask what you can do for your country".split()

def main():
    remote=sp.check_output(["adb","shell","mktemp","-d","/data/local/tmp/pea-turbo.XXXXXX"],text=True).strip()
    assert remote.startswith("/data/local/tmp/pea-turbo.")
    files={"pea-turbo-test":ROOT/"android/native-libs/arm64-v8a/libpea_whisper.so","small":ROOT/"android/native-models/small-q5_1.bin","turbo":ROOT/"android/native-models/large-v3-turbo-q5_0.bin","vad":ROOT/"android/native-models/vad.bin"}
    try:
        for name,path in files.items():sp.run(["adb","push",str(path),remote+"/"+name],check=True,stdout=sp.DEVNULL)
        sp.run(["adb","shell","chmod","700",remote+"/pea-turbo-test"],check=True)
        with wave.open(str(ROOT/"android/build/native/whisper-1.9.6/samples/jfk.wav"),"rb") as w:
            assert (w.getframerate(),w.getnchannels(),w.getsampwidth())==(16000,1,2)
            pcm=w.readframes(w.getnframes())
        def run(model,raw,batch,reference=None):
            args=["adb","shell","-T",remote+"/pea-turbo-test","--pea-live",remote+"/"+model,remote+"/vad"]
            if batch:args.append("--batch")
            begin=time.monotonic();parts=[];durations=[];rss=[];done=threading.Event()
            proc=sp.Popen(args,stdin=sp.PIPE,stdout=sp.PIPE,stderr=sp.DEVNULL,bufsize=0)
            os.set_blocking(proc.stdin.fileno(),False);os.set_blocking(proc.stdout.fileno(),False)
            def monitor():
                while not done.is_set():
                    try:
                        output=sp.check_output(["adb","shell","ps -A -o RSS,NAME | grep pea-turbo-test || true"],text=True,timeout=3)
                        rss.extend(int(line.split()[0]) for line in output.splitlines() if line.strip() and line.split()[0].isdigit())
                    except (OSError,sp.SubprocessError):pass
                    done.wait(.75)
            watcher=threading.Thread(target=monitor,daemon=True);watcher.start()
            try:
                frame=t.BATCH_FRAME if batch else t.PCM_FRAME
                for off in range(0,len(raw),frame):
                    end=off+frame;start=time.monotonic()
                    parts.append(t.exchange(proc,raw[off:end],batch and end>=len(raw),lambda:None))
                    durations.append(time.monotonic()-start)
                if not batch:
                    start=time.monotonic();parts.append(t.exchange(proc,b"",True,lambda:None));durations.append(time.monotonic()-start)
                elapsed=time.monotonic()-begin;text="".join(parts).strip()
                words=re.findall(r"\b\w+\b",text.lower())
                error=edit_distance(reference,words) if reference is not None else None
                print(f"{model} {'saved' if batch else 'live'}: audio {len(raw)/32000:.2f}s, processing {elapsed:.2f}s, peak RSS {max(rss,default=0)/1024:.1f} MiB, max response {max(durations):.2f}s, errors {error}/{len(reference) if reference is not None else '-'}; {text!r}",flush=True)
                return text,error,elapsed
            finally:
                done.set();t.stop_worker(proc);watcher.join(timeout=4)
        run("small",pcm,True,REFERENCE)
        text,errors,_=run("turbo",pcm,True,REFERENCE)
        assert errors<=2 and "country" in text.lower(),text
        live,errors,_=run("turbo",pcm,False,REFERENCE)
        assert errors<=3 and "country" in live.lower(),live
        # Silence check and short clip exercise final flushing without
        # requiring a second real recording or reading private app data.
        assert not run("turbo",bytes(64000),True,[])[0]
        short,_,_=run("turbo",pcm[:192000],True)
        assert "american" in short.lower(),short
        print("PASS: Turbo saved/live, silence and short audio",flush=True)
    finally:sp.run(["adb","shell","rm","-rf",remote],check=True)
if __name__=="__main__":main()
