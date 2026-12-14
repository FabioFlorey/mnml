"""Install pinned Kokoro speech assets on the build host. Android never downloads voices."""
from pathlib import Path
import hashlib
import os
import shutil
import tarfile
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parent
DEST = ROOT / "native-models/kokoro"
RELEASE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/"
ARCHIVE = RELEASE + "tts-models/kokoro-multi-lang-v1_0.tar.bz2"
ARCHIVE_HASH = "60703707bc05ccd48d60e1eb723f38b07d6e474795a0b6a588d7220400e0f7a4"
RAW = "https://raw.githubusercontent.com/"
DOWNLOADS = {
    "sherpa.aar": RELEASE + "v1.13.4/sherpa-onnx-static-link-onnxruntime-1.13.4.aar",
    "assets/kokoro/sherpa-onnx.txt": RAW + "k2-fsa/sherpa-onnx/v1.13.4/LICENSE",
    "assets/kokoro/onnxruntime.txt": RAW + "microsoft/onnxruntime/v1.27.0/LICENSE",
    "assets/kokoro/espeak-ng.txt": RAW + "espeak-ng/espeak-ng/1.52.0/COPYING",
}
HASHES = {
    "assets/kokoro/LICENSE": "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
    "assets/kokoro/README.md": "87359cd32dfdff6dfeb16633b5a116aee3b9ac69dec3302378270a2cab9885b1",
    "assets/kokoro/espeak-ng-data/en_dict": "71bd330ba8a2e3e8076e631508208ef49449d6147c17b7bd2b4b1e1468292e35",
    "assets/kokoro/espeak-ng-data/intonations": "3f8af65fd3eda9759a10f021d61361c120871f463515229c925995c7f90918cc",
    "assets/kokoro/espeak-ng-data/it_dict": "111f968359c9ebe36b107a2565ba9f258bab337d3cbe37e44871980a8f21ce6b",
    "assets/kokoro/espeak-ng-data/lang/gmw/en": "4605d5330801de3641c6e366d15f129ea1f5ffbce8722642aba01ace07ab9c83",
    "assets/kokoro/espeak-ng-data/lang/gmw/en-US": "41534c2a22df5dd4f1052ff9e1a33a3ea7bff5a26b5c02bdad5ba8ddb7524704",
    "assets/kokoro/espeak-ng-data/lang/roa/it": "0d9069eb9a96db1c55c131b2bb7d1f5255c68fbddc2199ffd3295b52519a3256",
    "assets/kokoro/espeak-ng-data/phondata": "4e0288957874029a8c3c9f41a8f517ad4bf18127046decbdd4b9d1d6807ce3a3",
    "assets/kokoro/espeak-ng-data/phonindex": "3ca7b8fa3b42624e4b0f152707e7a39245fce569aa99ea47c055d9e622fcf0c4",
    "assets/kokoro/espeak-ng-data/phontab": "886f3fa402cb0ba73d483aa8ad000af47a6b7cc06293c75a97913fba68a530f6",
    "assets/kokoro/espeak-ng.txt": "8ceb4b9ee5adedde47b31e975c1d90c73ad27b6b165a1dcd80c7c545eb65b903",
    "assets/kokoro/model.onnx": "b40f62b166ac8164b0627ef48a0b358eda0985e272fb03ef5252e7206305da11",
    "assets/kokoro/onnxruntime.txt": "2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c",
    "assets/kokoro/sherpa-onnx.txt": "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
    "assets/kokoro/tokens.txt": "6ebb6bb288f20f3ae8d004d3c2ca27697da27c037d75e81a60e2a6a663f95425",
    "assets/kokoro/voices.bin": "1c5a5b983d3d50d8586d437a51f3faa2da7919ce76a013c081e65671a3447c29",
    "sherpa.aar": "dc5ac19a28dee3bffc5e5a5d50cb6afa977703fc4a7ee535a308506990fdd295"
}


def digest(path):
    """Hash regular files only, including the native runtime and every language resource."""
    if path.is_symlink() or not path.is_file():
        return None
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verify(records, root):
    """Reject missing, modified or unexpected assets before Gradle consumes the tree."""
    expected = {str((DEST / key).relative_to(root)): value for key, value in HASHES.items()}
    files = {item["path"]: item["sha256"] for item in records
             if item["path"].startswith("android/native-models/kokoro/")}
    if expected != files:
        raise SystemExit("Invalid speech assets. Run python3 android/kokoro_assets.py and check for extra files.")


def fetch(url, path, expected):
    """Verify the complete downloaded artifact before opening or packaging it."""
    with urllib.request.urlopen(url, timeout=120) as response, path.open("wb") as target:
        shutil.copyfileobj(response, target, 1024 * 1024)
    if digest(path) != expected:
        raise SystemExit("Speech dependency checksum failed for " + path.name)


def prepare():
    """Populate only missing or changed allowlisted inputs. Repeated offline builds reuse them."""
    DEST.mkdir(parents=True, exist_ok=True)
    missing = {key for key, sha in HASHES.items() if digest(DEST / key) != sha}
    if not missing:
        return
    with tempfile.TemporaryDirectory(dir=DEST.parent, prefix="speech-") as work:
        tmp = Path(work)
        for key in missing:
            (tmp / key).parent.mkdir(parents=True, exist_ok=True)
            if key in DOWNLOADS:
                fetch(DOWNLOADS[key], tmp / key, HASHES[key])
        model = missing.difference(DOWNLOADS)
        if model:
            archive = tmp / "model.tar.bz2"
            fetch(ARCHIVE, archive, ARCHIVE_HASH)
            with tarfile.open(archive, "r|bz2") as stream:
                for member in stream:
                    key = "assets/kokoro/" + member.name.partition("/")[2]
                    if key in model and member.isfile():
                        with stream.extractfile(member) as src, (tmp / key).open("wb") as out:
                            shutil.copyfileobj(src, out, 1024 * 1024)
        for key in missing:
            if digest(tmp / key) != HASHES[key]:
                raise SystemExit("Incorrect speech input " + key)
        for key in missing:
            (DEST / key).parent.mkdir(parents=True, exist_ok=True)
            os.replace(tmp / key, DEST / key)


if __name__ == "__main__":
    prepare()
