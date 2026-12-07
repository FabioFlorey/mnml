#!/usr/bin/env python3
"""Standalone Java protocol and controller regressions (not Gradle unit tests)."""
import argparse
import os
from pathlib import Path
import subprocess
import tempfile

ROOT=Path(__file__).resolve().parents[1]
BC_VERSION="1.87"

def classpath():
    supplied=os.environ.get("PEA_JAVA_TEST_CLASSPATH")
    if supplied:
        paths=[Path(p) for p in supplied.split(os.pathsep)]
        if not all(p.is_file() for p in paths):
            raise SystemExit("Invalid PEA_JAVA_TEST_CLASSPATH")
        return supplied
    cache=Path(os.environ.get("GRADLE_USER_HOME",Path.home()/".gradle"))/"caches/modules-2/files-2.1/org.bouncycastle"
    jars=[]
    for artifact in ("bcprov-jdk18on","bcpg-jdk18on","bcutil-jdk18on"):
        matches=sorted((cache/artifact/BC_VERSION).glob("*/"+artifact+"-"+BC_VERSION+".jar"))
        if len(matches)!=1:
            raise SystemExit("Missing or ambiguous "+artifact+" "+BC_VERSION+"; set PEA_JAVA_TEST_CLASSPATH")
        jars.extend(matches)
    return os.pathsep.join(map(str,jars))

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--match",default="")
    args=parser.parse_args()
    fixtures=sorted(p for p in (ROOT/"android/tests").glob("*Test.java") if args.match in p.name)
    if not fixtures:raise SystemExit("No standalone Java fixtures match")
    cp=classpath()
    with tempfile.TemporaryDirectory(prefix="mnml-java-") as directory:
        subprocess.run(["javac","-d",directory,"-cp",cp,"-sourcepath",str(ROOT/"android/src"),*map(str,fixtures)],check=True)
        for fixture in fixtures:
            subprocess.run(["java","-ea","-cp",directory+os.pathsep+cp,"local.pea.preview."+fixture.stem],check=True,timeout=120)
            print("PASS:",fixture.name,flush=True)
    print(f"{len(fixtures)}/{len(fixtures)} standalone Java fixtures passed")

if __name__=="__main__":main()
