"""Static Android ARM64 compatibility preflight, including Chaquopy extensions.

Checks declared ELF build APIs, DT_NEEDED names and version requirements against
bundled libraries and the selected NDK public-platform stub directory.
Does not emulate the Android dynamic linker or validate runtime/dlopen behavior.
"""
import argparse
import io
import pathlib
import re
import struct
import subprocess
import tempfile
import zipfile

def elf_files(apk):
    with zipfile.ZipFile(apk) as z:
        for name in z.namelist():
            if name.endswith(".so"):
                yield name,z.read(name)
            elif name.startswith("assets/chaquopy/") and name.endswith(".imy"):
                with zipfile.ZipFile(io.BytesIO(z.read(name))) as nested:
                    for member in nested.namelist():
                        if member.endswith(".so"):
                            yield name+"!"+member,nested.read(member)

def load_alignment(data, page_size):
    """ELF64 little-endian PT_LOAD alignment and congruence."""
    if data[:6] != b"\x7fELF\x02\x01" or len(data)<64:
        raise ValueError("Invalid ELF64 header")
    offset=struct.unpack_from("<Q",data,32)[0]
    entry_size,count=struct.unpack_from("<HH",data,54)
    if entry_size<56 or offset+entry_size*count>len(data):
        raise ValueError("Invalid ELF program header table")
    failures=[]
    loads=0
    for i in range(count):
        kind,_,off,addr,_,_,_,alignment=struct.unpack_from("<IIQQQQQQ",data,offset+i*entry_size)
        if kind==1:
            loads+=1
            if alignment<page_size or alignment%page_size or (off-addr)%page_size:
                failures.append(f"PT_LOAD {i}: alignment {alignment}, file/virtual offset congruence {(off-addr)%page_size}")
    if not loads:failures.append("No PT_LOAD segments")
    return failures

def inspect(readelf,path):
    raw=subprocess.check_output([str(readelf),"-h","-n","-d","-V",str(path)],text=True)
    needed=set(re.findall(r"\(NEEDED\).*?\[([^\]]+)\]",raw))
    soname=re.search(r"\(SONAME\).*?\[([^\]]+)\]",raw)
    android=re.search(r"NT_ANDROID_TYPE_IDENT\s*\n\s*description data:\s*((?:[0-9a-fA-F]{2}\s+){4})",raw)
    level=struct.unpack("<I",bytes.fromhex(android[1]))[0] if android else None
    definitions=set()
    requirements={}
    section=None
    dependency=None
    for line in raw.splitlines():
        if line.startswith("Version definition section"):
            section="definition"
        elif line.startswith("Version needs section"):
            section="needs"
        elif line.startswith("Version symbols section"):
            section=None
        if section=="definition" and "Rev:" in line:
            m=re.search(r"Name:\s*(\S+)",line)
            if m:definitions.add(m[1])
        elif section=="needs":
            m=re.search(r"File:\s*(\S+)",line)
            if m:dependency=m[1]
            m=re.search(r"Name:\s*(\S+)",line)
            if m and dependency:requirements.setdefault(dependency,set()).add(m[1])
    return {"arm64":"AArch64" in raw,"api":level,"needed":needed,
            "soname":soname[1] if soname else path.name,"definitions":definitions,
            "requirements":requirements}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("apk",type=pathlib.Path)
    parser.add_argument("toolchain",type=pathlib.Path,
        help="NDK LLVM prebuilt host directory containing bin/llvm-readelf")
    parser.add_argument("--api",type=int,default=29)
    parser.add_argument("--page-size",type=int,choices=(4096,16384),default=16384)
    args=parser.parse_args()
    tool=args.toolchain/"bin/llvm-readelf"
    stubs=args.toolchain/"sysroot/usr/lib/aarch64-linux-android"/str(args.api)
    if not stubs.is_dir():raise SystemExit("Missing API-specific NDK platform stubs")
    entries=[]
    bundled={}
    failures=[]
    undeclared=0
    with tempfile.TemporaryDirectory(prefix="mnml-elf-audit-") as directory:
        for name,data in elf_files(args.apk):
            path=pathlib.Path(directory)/pathlib.PurePosixPath(name).name
            path.write_bytes(data)
            for issue in load_alignment(data,args.page_size):failures.append(f"{name}: {issue}")
            info=inspect(tool,path)
            entries.append((name,info))
            for alias in (path.name,info["soname"]):
                if alias in bundled and bundled[alias]!=info:
                    failures.append(f"Ambiguous library name: {alias}")
                bundled[alias]=info
            if not info["arm64"]:failures.append(name+": not AArch64")
            if info["api"] is None:undeclared+=1
            elif info["api"]>args.api:failures.append(f"{name}: build API {info['api']}")
        platform={}
        for name,info in entries:
            for dep in info["needed"]|info["requirements"].keys():
                if dep in bundled:provider=bundled[dep]
                elif (stubs/dep).is_file():
                    if dep not in platform:platform[dep]=inspect(tool,stubs/dep)
                    provider=platform[dep]
                else:
                    failures.append(f"{name}: missing dependency {dep}")
                    continue
                missing=info["requirements"].get(dep,set())-provider["definitions"]
                if missing:failures.append(f"{name}: {dep} missing versions {sorted(missing)}")
        print(f"ELF files: {len(entries)}; undeclared build API: {undeclared}; platform dependencies: {', '.join(sorted(platform))}")
        for failure in failures:print("FAIL:",failure)
        if not entries or failures:raise SystemExit(1)
        print(f"PASS: ELF architecture, declared APIs <= {args.api}, dependency names and version requirements; {args.page_size}-byte ELF alignment")
        print("Static preflight only; device/API runtime validation remains required.")
if __name__=="__main__":main()
