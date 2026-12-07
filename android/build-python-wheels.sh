#!/usr/bin/env bash
# Build the Android FreeType dependency used by Pillow from a verified archive.
set -euo pipefail
umask 022
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:-"$HOME/.local/share/pea-android-sdk"}
NDK="$SDK/android-ndk-r28c"
TC="$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin"
ARCHIVE="$SDK/downloads/freetype-2.14.1.tar.xz"
printf '%s  %s\n' 32427e8c471ac095853212a37aef816c60b42052d4d9e48230bab3bdf2936ccc "$ARCHIVE" | sha256sum -c -
OUT="$PWD/build/wheels"
WORK="$PWD/build/python-wheel-native"
mkdir -p "$OUT" "$WORK"
# Use fresh verified inputs, not the native FFmpeg build's mutable source tree.
TEMP=$(mktemp -d "$WORK/freetype.XXXXXXXX")
trap 'rm -rf -- "$TEMP"' EXIT
mkdir "$TEMP/source"
tar -xf "$ARCHIVE" -C "$TEMP/source" --strip-components=1
cmake -S "$TEMP/source" -B "$TEMP/build" -G Ninja \
 -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake" \
 -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-29 -DCMAKE_BUILD_TYPE=Release \
 -DCMAKE_POSITION_INDEPENDENT_CODE=ON -DBUILD_SHARED_LIBS=OFF \
 -DFT_DISABLE_ZLIB=OFF -DFT_DISABLE_BZIP2=TRUE -DFT_DISABLE_PNG=TRUE \
 -DFT_DISABLE_HARFBUZZ=TRUE -DFT_DISABLE_BROTLI=TRUE
cmake --build "$TEMP/build" -j "${PEA_NATIVE_JOBS:-4}"
# Retain the unversioned SONAME used by Pillow's existing Android extension.
"$TC/aarch64-linux-android29-clang" -shared -Wl,-soname,libfreetype.so \
 -Wl,-z,max-page-size=16384 -Wl,--no-undefined \
 -Wl,--whole-archive "$TEMP/build/libfreetype.a" -Wl,--no-whole-archive \
 -lz -lm -ldl -o "$TEMP/libfreetype.so"
"$TC/llvm-strip" --strip-unneeded "$TEMP/libfreetype.so"
python3 - "$TEMP" "$OUT" <<'PY'
import base64,csv,hashlib,io,pathlib,sys,zipfile,os
root,out=map(pathlib.Path,sys.argv[1:])
name="chaquopy_freetype"
version="2.14.1"
tag="py3-none-android_29_arm64_v8a"
dist=f"{name}-{version}.dist-info"
files={
 "chaquopy/lib/libfreetype.so":(root/"libfreetype.so").read_bytes(),
 f"{dist}/FTL.TXT":(root/"source/docs/FTL.TXT").read_bytes(),
 f"{dist}/LICENSE.TXT":(root/"source/LICENSE.TXT").read_bytes(),
 f"{dist}/METADATA":f"Metadata-Version: 2.1\nName: chaquopy-freetype\nVersion: {version}\nSummary: Android FreeType library\nLicense: FreeType License\n\n".encode(),
 f"{dist}/WHEEL":f"Wheel-Version: 1.0\nGenerator: mnml-build\nRoot-Is-Purelib: false\nTag: {tag}\n".encode(),
}
record=io.StringIO()
writer=csv.writer(record,lineterminator="\n")
for path,data in sorted(files.items()):
 writer.writerow((path,"sha256="+base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode().rstrip("="),len(data)))
writer.writerow((f"{dist}/RECORD","",""))
files[f"{dist}/RECORD"]=record.getvalue().encode()
target=out/f"{name}-{version}-{tag}.whl"
temp=target.with_suffix(".tmp")
with zipfile.ZipFile(temp,"w") as archive:
 for path,data in sorted(files.items()):
  info=zipfile.ZipInfo(path,(2020,1,1,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o100644<<16
  archive.writestr(info,data)
os.replace(temp,target)
print(target,hashlib.sha256(target.read_bytes()).hexdigest())
PY
