"""Stage only tracked application sources, never a user database or cache."""
from pathlib import Path
import shutil
import hashlib
import subprocess

root = Path(__file__).resolve().parents[1]
stage = root / "android/build/generated/pea"
source_roots = ["apps", "shared", "server.py", "manifest.webmanifest", "sw.js"]
untracked = subprocess.check_output(["git", "-C", str(root), "ls-files", "--others", "--exclude-standard", "-z", "--", *source_roots]).decode().split("\0")
if any(untracked):
    raise SystemExit("Untracked application sources: stage intended source files before building: " + ", ".join(filter(None, untracked)))
tracked = list(filter(None, subprocess.check_output(["git", "-C", str(root), "ls-files", "-z", "--", *source_roots]).decode().split("\0")))
for name in tracked:
    source = root / name
    if not source.is_file() or source.is_symlink():
        raise ValueError(f"Unexpected source: {name}")
if stage.exists():
    shutil.rmtree(stage)
dest = stage / "python"
dest.mkdir(parents=True)
for name in tracked:
    source = root / name
    target = dest / name
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, target)
for file in (root / "android/python").glob("*.py"):
    shutil.copyfile(file, dest / file.name)
shutil.copytree(root / "android/assets/nfc", dest / "apps/nfc")
shutil.copyfile(root / "android/assets/index.html", dest / "apps/launcher/index.html")
models = root / "android/native-models"
(dest / "models").mkdir()
for name, digest in {"small-q5_1.bin":"ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb","vad.bin":"2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987"}.items():
    with (models / name).open("rb") as f:
        if hashlib.file_digest(f,"sha256").hexdigest()!=digest:raise ValueError("Invalid model checksum: "+name)
    shutil.copyfile(models / name, dest / "models" / name)
(dest / "models" / "__init__.py").touch()
print("Staged application sources; no databases.")
