"""Compare the previous and candidate local Whisper workers on public speech."""
import os,pathlib,subprocess as sp,struct,time,wave,re,sys
ROOT=pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
from apps.planner import transcription as t
def edit_distance(a,b):
    row=list(range(len(b)+1))
    for i,x in enumerate(a,1):
        nextrow=[i]
        for j,y in enumerate(b,1):nextrow.append(min(row[j]+1,nextrow[-1]+1,row[j-1]+(x!=y)))
        row=nextrow
    return row[-1]
def main():
    remote=sp.check_output(["adb","shell","mktemp","-d","/data/local/tmp/pea-quality.XXXXXX"],text=True).strip()
    assert remote.startswith("/data/local/tmp/pea-quality.")
    files={"old":ROOT/"android/build/native/whisper-v1.8.4-baseline.so","new":ROOT/"android/native-libs/arm64-v8a/libpea_whisper.so","base":ROOT/"android/native-models/base-q5_1.bin","small":ROOT/"android/native-models/small-q5_1.bin","vad":ROOT/"android/native-models/vad.bin"}
    try:
        for name,path in files.items():sp.run(["adb","push",str(path),remote+"/"+name],check=True,stdout=sp.DEVNULL)
        sp.run(["adb","shell","chmod","700",remote+"/old",remote+"/new"],check=True)
        with wave.open(str(ROOT/"android/build/native/whisper-1.9.6/samples/jfk.wav"),"rb") as w:
            assert (w.getframerate(),w.getnchannels(),w.getsampwidth())==(16000,1,2)
            pcm=w.readframes(w.getnframes())
        reference="and so my fellow americans ask not what your country can do for you ask what you can do for your country".split()
        def run(engine,model,raw,batch):
            args=["adb","shell","-T",remote+"/"+engine,"--pea-live",remote+"/"+model,remote+"/vad"]
            if batch:args.append("--batch")
            begin=time.monotonic();parts=[]
            proc=sp.Popen(args,stdin=sp.PIPE,stdout=sp.PIPE,stderr=sp.DEVNULL,bufsize=0)
            os.set_blocking(proc.stdin.fileno(),False);os.set_blocking(proc.stdout.fileno(),False)
            try:
                frame=256000 if batch else 64000
                for off in range(0,len(raw),frame):
                    end=off+frame
                    parts.append(t.exchange(proc,raw[off:end],batch and end>=len(raw),lambda:None))
                if not batch:parts.append(t.exchange(proc,b"",True,lambda:None))
                text="".join(parts).strip()
                duration=time.monotonic()-begin
                print(f"{engine}/{model} {'saved' if batch else 'live'} {len(raw)/32000:.2f}s: {duration:.2f}s {text!r}",flush=True)
                return text
            finally:t.stop_worker(proc)
        scores=[]
        for engine,model in [("old","base"),("new","small")]:
            text=run(engine,model,pcm,True)
            words=re.findall(r"\b\w+\b",text.lower())
            errors=edit_distance(reference,words);scores.append(errors)
            print(f"{engine}/{model} word errors: {errors}/{len(reference)}",flush=True)
            run(engine,model,pcm[:192000],True)
        live=run("new","small",pcm,False)
        assert edit_distance(reference,re.findall(r"\b\w+\b",live.lower()))==0,live
        assert scores[1]<scores[0] or scores[1]==0,scores
        print("PASS: improved saved speech accuracy; live worker functional",flush=True)
    finally:sp.run(["adb","shell","rm","-rf",remote],check=True)
if __name__=="__main__":main()
