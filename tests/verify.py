#!/usr/bin/env python3
"""Run host regressions in a disposable source snapshot, never against user databases."""
import argparse
import concurrent.futures
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile
import time

ROOT=Path(__file__).resolve().parents[1]
AUDITS={"test_view_settings_browser.mjs","test_controls_browser.mjs","test_field_visual_browser.mjs","test_ui_audit_browser.mjs","test_instruments_visual_review.mjs"}

def main():
    """Run requested verification tiers and write their result manifest; return a failing exit code for any failed suite."""
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--tier",choices=("all","python","js","browser","java","documentation"),default="all")
    parser.add_argument("--match",default="",help="Select test filenames containing this literal substring in the selected tiers")
    parser.add_argument("--jobs",type=int,default=2)
    parser.add_argument("--timeout",type=int,default=300)
    args=parser.parse_args()
    if args.tier in ("all","python"):
        from importlib.util import find_spec
        if find_spec("PIL") is None:parser.error("Python Pillow is required")
        if find_spec("regex") is None:print("Optional regex dependency absent; regex-specific tests may skip",flush=True)
    out=args.out.resolve()
    out.mkdir(parents=True,exist_ok=True)
    # Documentation scans source only, including the root Android build tools.
    # Run outside the runtime snapshot; its parser dependency is host-only.
    if args.tier == "documentation" or args.tier == "all" and not args.match:
        start=time.monotonic()
        command=[sys.executable,str(ROOT/"tests/documentation/check.py"),"--root",str(ROOT),"--self-test"]
        with (out/"documentation.log").open("w") as log:
            try:code=subprocess.run(command,cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,timeout=args.timeout).returncode
            except subprocess.TimeoutExpired:code=124
        row={"name":"documentation","exit":code,"seconds":round(time.monotonic()-start,1)}
        print(json.dumps(row),flush=True)
        if code or args.tier == "documentation":
            (out/"results.json").write_text(json.dumps([row],indent=2)+"\n")
            return int(bool(code))
        documentation_result=row
    else:
        documentation_result=None
    with tempfile.TemporaryDirectory(prefix="mnml-verify-") as directory:
        root=Path(directory)/"source"
        root.mkdir()
        paths=subprocess.check_output(["git","ls-files","-z","--cached","--others","--exclude-standard","--","apps","shared","android/assets","android/native-src","android/src","android/tests","tests","server.py","sw.js","manifest.webmanifest"],cwd=ROOT).decode().split("\0")
        for name in sorted(set(filter(None,paths))):
            source=ROOT/name
            if not source.is_file() or source.is_symlink():continue
            target=root/name
            target.parent.mkdir(parents=True,exist_ok=True)
            shutil.copy2(source,target)
        jobs=[]
        if args.tier in ("all","python"):
            if not args.match:
                jobs.append(("python",[sys.executable,"-m","unittest","discover","-s","tests"]))
            else:
                for p in sorted((root/"tests").glob("test_*.py")):
                    if args.match in p.name:
                        jobs.append((p.name,[sys.executable,"-m","unittest","discover","-s","tests","-p",p.name]))
        if args.tier in ("all","java"):
            if not args.match or any(args.match in p.name for p in (root/"android/tests").glob("*Test.java")):
                jobs.append(("java-fixtures",[sys.executable,"tests/java_fixtures.py","--match",args.match]))
        for p in sorted((root/"tests").glob("test_*")):
            if args.match and args.match not in p.name:continue
            if p.suffix in (".js",".cjs") and args.tier in ("all","js"):
                jobs.append((p.name,["node",str(p.relative_to(root))]))
            if p.suffix==".mjs" and args.tier in ("all","browser"):
                command=["node",str(p.relative_to(root))]
                if p.name in AUDITS:command.append(str(out/p.stem))
                jobs.append((p.name,command))
        def run(job):
            """Execute one suite in an independent source copy and record its timed exit status."""
            name,command=job
            start=time.monotonic()
            # Each suite receives an independent copy of the frozen source.
            # Tests using default database paths cannot affect another suite.
            with tempfile.TemporaryDirectory(prefix="suite-",dir=directory) as isolated:
                shutil.copytree(root,isolated,dirs_exist_ok=True)
                with (out/(name+".log")).open("w") as log:
                    process=subprocess.Popen(command,cwd=isolated,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,env={**os.environ,"PYTHONDONTWRITEBYTECODE":"1"})
                    try:code=process.wait(timeout=args.timeout)
                    except subprocess.TimeoutExpired:
                        os.killpg(process.pid,signal.SIGKILL);process.wait();code=124
            row={"name":name,"exit":code,"seconds":round(time.monotonic()-start,1)}
            print(json.dumps(row),flush=True)
            return row
        if not jobs:
            (out/"results.json").write_text("[]\n")
            print("No test suites match the selected tier and filter",file=sys.stderr)
            return 1
        with concurrent.futures.ThreadPoolExecutor(max_workers=max(1,args.jobs)) as executor:
            results=list(executor.map(run,jobs))
        if documentation_result is not None:results.insert(0,documentation_result)
        (out/"results.json").write_text(json.dumps(results,indent=2)+"\n")
        return int(not results or any(r["exit"] for r in results))
if __name__=="__main__":sys.exit(main())
