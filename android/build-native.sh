#!/usr/bin/env bash
# Build ARM64 native engines from pinned sources using NDK r28c.
set -euo pipefail
umask 022
cd "$(dirname "$0")/.."
SDK=${ANDROID_HOME:-"$HOME/.local/share/pea-android-sdk"}
D="$SDK/downloads"
NDK="$SDK/android-ndk-r28c"
TC="$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin"
ROOT="$PWD"
WORK="$ROOT/android/build/native"
PREFIX="$WORK/prefix"
LIB="$ROOT/android/native-libs/arm64-v8a"
JOBS=${PEA_NATIVE_JOBS:-4}
mkdir -p "$WORK" "$PREFIX" "$LIB"
export CC="$TC/aarch64-linux-android29-clang"
export CXX="$TC/aarch64-linux-android29-clang++"
export AR="$TC/llvm-ar" RANLIB="$TC/llvm-ranlib" STRIP="$TC/llvm-strip" NM="$TC/llvm-nm"
export CFLAGS="-O2 -fPIC" CXXFLAGS="-O2 -fPIC"
export CPPFLAGS="-I$PREFIX/include" LDFLAGS="-L$PREFIX/lib -Wl,-z,max-page-size=16384"
export PKG_CONFIG_LIBDIR="$PREFIX/lib/pkgconfig:$PREFIX/share/pkgconfig"
export PKG_CONFIG_PATH="$PKG_CONFIG_LIBDIR"
build_guard(){
 "$CC" -std=c11 -D_GNU_SOURCE -O2 -Wall -Wextra -Werror -fPIE -pie -Wl,-z,max-page-size=16384 "$ROOT/android/native-src/worker_guard.c" -o "$LIB/libpea_guard.so"
 "$STRIP" --strip-unneeded "$LIB/libpea_guard.so"
}
if [ "${1:-all}" = guard ]; then build_guard; exit 0; fi
if [ "${1:-all}" = all ]; then build_guard; fi
check(){
 printf '%s  %s\n' "$2" "$D/$1" | sha256sum -c -
}
unpack(){
 local archive="$1" name="$2"
 if [ ! -d "$WORK/$name" ]; then
  mkdir "$WORK/$name"
  tar -xf "$D/$archive" -C "$WORK/$name" --strip-components=1
 fi
}
cmake_android(){
 cmake -S "$1" -B "$2" -G Ninja -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake" -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-29 -DANDROID_STL=c++_static -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$PREFIX" -DCMAKE_PREFIX_PATH="$PREFIX" -DCMAKE_POSITION_INDEPENDENT_CODE=ON -DBUILD_SHARED_LIBS=OFF "${@:3}"
}
check ffmpeg-9.1.tar.xz 1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433
check freetype-2.14.1.tar.xz 32427e8c471ac095853212a37aef816c60b42052d4d9e48230bab3bdf2936ccc
check fribidi-1.0.18.tar.xz 1de5e8073d035388b71d0b2d452b1da1f8caeea8a7702997b401fe1b6250727f
check harfbuzz-15.2.0.tar.xz e2ec49090744383cdbe7df808c1cedaafba06a97be8dc4211fe546ba585f12cb
check libass-0.17.5.tar.xz 2dca25c0e0c837ddf00b52011b3f82cac1e4ddd3ad018227806b0c2288864acc
check whisper-1.9.6.tar.gz 7ab15dc88022d2425ad94dcffd8abbf1b6d7018089b4e48d6b40780738e0b445
check libraw-0.22.3.tar.gz 789f3c33466210a1a0907f747a97c715d21bbf4af712f257fcbbd90111b227e4
check libjpeg-turbo-3.2.1.tar.gz c27ad72a68da151177929aa969ae773a2da5ac2af9ce946079314fdac8cece7f
check openssl-3.5.9.tar.gz 603f5602e2eef00d77fbd429d34dcd5822bb301757a1bc9cdb24c670f1eb859a
check quickjs-2026-06-04.tar.xz b376e839b322978313d929fd20663b11ba58b75df5a46c126dd19ea2fa70ad2a
test "$(git -C "$D/x264-src" rev-parse HEAD)" = 0480cb05fa188d37ae87e8f4fd8f1aea3711f7ee
unpack ffmpeg-9.1.tar.xz ffmpeg
unpack freetype-2.14.1.tar.xz freetype
unpack fribidi-1.0.18.tar.xz fribidi
unpack harfbuzz-15.2.0.tar.xz harfbuzz
unpack libass-0.17.5.tar.xz libass
unpack whisper-1.9.6.tar.gz whisper-1.9.6
unpack libraw-0.22.3.tar.gz libraw
unpack libjpeg-turbo-3.2.1.tar.gz libjpeg
unpack openssl-3.5.9.tar.gz openssl
unpack quickjs-2026-06-04.tar.xz quickjs
if [ ! -d "$WORK/x264" ]; then mkdir "$WORK/x264"; git -C "$D/x264-src" archive HEAD | tar -xf - -C "$WORK/x264"; fi
phase=${1:-all}
if [ "$phase" = deps ] || [ "$phase" = all ]; then
 if [ ! -f "$PREFIX/lib/libx264.a" ]; then
  (cd "$WORK/x264"; ./configure --host=aarch64-linux-android --prefix="$PREFIX" --enable-static --enable-pic --disable-cli --disable-opencl; make -j"$JOBS"; make install)
 fi
 if [ ! -f "$PREFIX/lib/libfreetype.a" ]; then
  cmake_android "$WORK/freetype" "$WORK/freetype-build" -DFT_DISABLE_ZLIB=TRUE -DFT_DISABLE_BZIP2=TRUE -DFT_DISABLE_PNG=TRUE -DFT_DISABLE_HARFBUZZ=TRUE -DFT_DISABLE_BROTLI=TRUE
  cmake --build "$WORK/freetype-build" -j "$JOBS"; cmake --install "$WORK/freetype-build"
 fi
 if [ ! -f "$PREFIX/lib/libfribidi.a" ]; then
  (cd "$WORK/fribidi"; ./configure --host=aarch64-linux-android --prefix="$PREFIX" --disable-shared --enable-static --disable-docs; make -C lib -j"$JOBS"; make -C lib install; install -m644 fribidi.pc "$PREFIX/lib/pkgconfig/fribidi.pc")
 fi
 if [ ! -f "$PREFIX/lib/libharfbuzz.a" ]; then
  cmake_android "$WORK/harfbuzz" "$WORK/harfbuzz-build" -DHB_HAVE_FREETYPE=ON -DHB_BUILD_UTILS=OFF -DHB_BUILD_SUBSET=OFF -DHB_BUILD_TESTS=OFF -DHB_HAVE_ICU=OFF -DHB_HAVE_GLIB=OFF -DHB_HAVE_GOBJECT=OFF -DFREETYPE_LIBRARY="$PREFIX/lib/libfreetype.a" -DFREETYPE_INCLUDE_DIRS="$PREFIX/include/freetype2"
  cmake --build "$WORK/harfbuzz-build" -j "$JOBS"; cmake --install "$WORK/harfbuzz-build"
 fi
 if [ ! -f "$PREFIX/lib/libass.a" ]; then
  (cd "$WORK/libass"; ./configure --host=aarch64-linux-android --prefix="$PREFIX" --disable-shared --enable-static --disable-fontconfig --disable-require-system-font-provider --disable-asm; make -j"$JOBS"; make install)
 fi
fi
if [ "$phase" = tls ] || [ "$phase" = all ]; then
 if [ ! -f "$PREFIX/lib/libssl.a" ]; then
  (cd "$WORK/openssl"; unset CC CXX CFLAGS CXXFLAGS CPPFLAGS LDFLAGS AR RANLIB; export ANDROID_NDK_ROOT="$NDK" PATH="$TC:$PATH"; ./Configure android-arm64 -D__ANDROID_API__=29 --prefix="$PREFIX" --libdir=lib no-shared no-tests no-apps no-docs no-module; make -j"$JOBS"; make install_sw)
 fi
 (cd "$WORK/quickjs"; "$CC" -O2 -D_GNU_SOURCE '-DCONFIG_VERSION="2026-06-04"'  -I. "$ROOT/android/native-src/qjs_runner.c" quickjs.c dtoa.c libregexp.c libunicode.c cutils.c -lm -Wl,-z,max-page-size=16384 -o "$LIB/libpea_qjs.so")
fi
if [ "$phase" = ffmpeg ] || [ "$phase" = all ]; then
 (cd "$WORK/ffmpeg";
 ./configure --prefix="$PREFIX" --target-os=android --arch=aarch64 --enable-cross-compile --cc="$CC" --cxx="$CXX" --ar="$AR" --nm="$NM" --ranlib="$RANLIB" --strip="$STRIP" --sysroot="$NDK/toolchains/llvm/prebuilt/linux-x86_64/sysroot" --pkg-config-flags=--static --extra-cflags="-I$PREFIX/include" --extra-ldflags="-L$PREFIX/lib -Wl,-z,max-page-size=16384" --extra-libs="-lc++_static -lc++abi" --disable-autodetect --enable-gpl --enable-version3 --enable-openssl --enable-libx264 --enable-libass --enable-shared --disable-static --build-suffix=_pea --disable-doc --disable-debug --disable-avdevice --disable-ffplay --disable-encoders --enable-encoder=libx264,aac,pcm_s16le,rawvideo,wrapped_avframe --disable-muxers --enable-muxer=mp4,mov,wav,matroska,webm,adts,mp3,mpegts,ogg,flac,null,image2,rawvideo;
 # Resolve siblings at runtime. FFmpeg expands its shared-library link rule twice.
 make -j"$JOBS" 'LDEXEFLAGS=-fPIE -pie -Wl,-rpath,\$$ORIGIN' 'LDSOFLAGS=-Wl,-rpath,\$$$$ORIGIN' ffmpeg ffprobe
 for component in avcodec avfilter avformat avutil swresample swscale; do
  cp "lib$component/lib${component}_pea.so" "$LIB/"
  "$STRIP" --strip-unneeded "$LIB/lib${component}_pea.so"
 done
 cp ffmpeg "$LIB/libpea_ffmpeg.so"; cp ffprobe "$LIB/libpea_ffprobe.so")
fi
if [ "$phase" = whisper ] || [ "$phase" = all ]; then
 cp "$ROOT/android/native-src/pea_whisper_live.h" "$WORK/whisper-1.9.6/examples/cli/pea_whisper_live.h"
 python3 - "$WORK/whisper-1.9.6/examples/cli/cli.cpp" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1]);s=p.read_text();needle="int main(int argc, char ** argv) {"
if '#include "pea_whisper_live.h"' not in s:
    assert s.count(needle)==1
    p.write_text(s.replace(needle,'#include "pea_whisper_live.h"\n'+needle+'\n    if (argc > 1 && std::string(argv[1]) == "--pea-live") return pea_live_main(argc, argv);'))
# Restrict the initial automatic-language encoder only for interactive dictation.
# The pinned engine normally applies audio_ctx after language detection.
source=p.parent.parent.parent/"src/whisper.cpp"
code=source.read_text()
marker="extern \"C\" void whisper_pea_set_audio_ctx("
if marker not in code:
    anchor="int whisper_full_with_state("
    assert code.count(anchor)==1
    source.write_text(code.replace(anchor, """// Private mnml hook; called only by the bounded dictation worker.
extern "C" void whisper_pea_set_audio_ctx(struct whisper_context * ctx, int size) {
    ctx->state->exp_n_audio_ctx = size;
}

"""+anchor))
PY
 cmake_android "$WORK/whisper-1.9.6" "$WORK/whisper-1.9.6-build" -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON -DWHISPER_BUILD_SERVER=OFF -DGGML_OPENMP=OFF -DGGML_NATIVE=OFF -DGGML_CPU_ARM_ARCH=armv8.2-a+dotprod+fp16
 cmake --build "$WORK/whisper-1.9.6-build" --target whisper-cli -j "$JOBS"
 cp "$WORK/whisper-1.9.6-build/bin/whisper-cli" "$LIB/libpea_whisper.so"
fi
if [ "$phase" = raw ] || [ "$phase" = all ]; then
 if [ ! -f "$PREFIX/lib/libjpeg.a" ]; then
  cmake_android "$WORK/libjpeg" "$WORK/libjpeg-build" -DENABLE_SHARED=OFF -DENABLE_STATIC=ON -DWITH_TOOLS=OFF -DWITH_TESTS=OFF -DWITH_JAVA=OFF -DCMAKE_INSTALL_LIBDIR=lib
  cmake --build "$WORK/libjpeg-build" -j "$JOBS"; cmake --install "$WORK/libjpeg-build"
 fi
 if [ ! -f "$PREFIX/lib/libraw.a" ]; then
  (cd "$WORK/libraw"; ./configure --host=aarch64-linux-android --prefix="$PREFIX" --disable-shared --enable-static --disable-openmp --disable-examples --disable-lcms --enable-jpeg; make -j"$JOBS"; make install)
 fi
 "$CXX" -O2 -Wl,-z,max-page-size=16384 -static-libstdc++ -I"$PREFIX/include" "$ROOT/android/native-src/raw_decode.cpp" "$PREFIX/lib/libraw.a" "$PREFIX/lib/libjpeg.a" -lm -o "$LIB/libpea_raw.so"
fi
for f in "$LIB"/libpea_*.so; do
 [ -f "$f" ] || continue
 "$STRIP" --strip-unneeded "$f"
 "$TC/llvm-readelf" -h "$f" | grep -E 'Type:|Machine:'
 "$TC/llvm-readelf" -d "$f" | grep NEEDED || true
 "$TC/llvm-readelf" -l "$f" | grep LOAD
done
