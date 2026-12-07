#!/usr/bin/env python3
"""Verify an installed isolated Android package. Never operates on production.

Use the separately built -PmnmlVerification=true APK and matching test APK.
The device's existing lock-screen and permission settings are not changed
by this runner. The embedded scheduler fixture requests notification
permission only for its disposable synthetic package.
"""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys

PACKAGE="local.pea.preview.verification"
RUNNER=PACKAGE+".test/local.pea.preview.StreamSmokeInstrumentation"

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--device",required=True)
    parser.add_argument("--out",required=True,type=Path)
    parser.add_argument("--require-api",type=int)
    parser.add_argument("--require-page-size",type=int,choices=(4096,16384))
    parser.add_argument("--foreground",action="store_true",help="Require an unlocked physical test handset")
    parser.add_argument("--engines",action="store_true",help="Run small RAW, QuickJS and speech fixtures")
    parser.add_argument("--scheduler",action="store_true",help="Run synthetic OS scheduler fixture")
    args=parser.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    adb=["adb","-s",args.device]
    def shell(*cmd,timeout=30):
        return subprocess.run(adb+["shell",*cmd],text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,check=True,timeout=timeout).stdout.strip()
    report={"package":PACKAGE,"results":{}}
    def save():
        (args.out/"results.json").write_text(json.dumps(report,indent=2)+"\n")
    try:
        report["api"]=int(shell("getprop","ro.build.version.sdk"))
        report["page_size"]=int(shell("getconf","PAGE_SIZE"))
        report["abis"]=shell("getprop","ro.product.cpu.abilist").split(",")
        if args.require_api is not None and report["api"]!=args.require_api:
            report["blocked"]="Required Android API unavailable";save();return 2
        if args.require_page_size is not None and report["page_size"]!=args.require_page_size:
            report["blocked"]="Required page size unavailable";save();return 2
        if "arm64-v8a" not in report["abis"]:
            report["blocked"]="ARM64 execution unavailable";save();return 2
        if not shell("pm","path",PACKAGE).startswith("package:"):
            report["blocked"]="Isolated verification APK not installed";save();return 2
        modes=["dependencies","frameworkAcceptance","waveform"]
        if args.engines:modes.append("engines")
        if args.scheduler:modes.append("embeddedScheduler")
        if args.foreground:modes.extend(["nativeLauncher","stability","lifecycleRecovery","launcherAccessibility"])
        for mode in modes:
            try:log=shell("am","instrument","-w","-e",mode,"true",RUNNER,timeout=180)
            except (subprocess.CalledProcessError,subprocess.TimeoutExpired) as failure:
                log=str(failure)
            (args.out/(mode+".log")).write_text(log+"\n")
            passed=re.search(r"^INSTRUMENTATION_CODE: -1$",log,re.M) is not None
            blocked="INSTRUMENTATION_RESULT: blocked=" in log
            result="PASS" if passed else "BLOCKED" if blocked else "FAIL"
            report["results"][mode]=result
            if mode=="embeddedScheduler" and "exact_alarm_delivery=PASS" not in log:
                report["results"]["exact_alarm_timing"]="BLOCKED"
            print(mode,result,flush=True)
            save()
        if "FAIL" in report["results"].values():return 1
        if "BLOCKED" in report["results"].values():return 2
        return 0
    except (ValueError,OSError,subprocess.SubprocessError) as failure:
        report["blocked"]=str(failure);save();return 2
if __name__=="__main__":sys.exit(main())
