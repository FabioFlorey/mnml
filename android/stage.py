"""Stage only tracked application sources, never a user database or cache."""
from pathlib import Path
import shutil
import os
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
# Generate Android launcher resources from the exact web fonts and
# SVG paths. No separate icon set or network resources.
import json,re,xml.etree.ElementTree as ET
fonts=stage/"res/font";fonts.mkdir(parents=True,exist_ok=True)
for font in ("syne-mono","pixelify-sans","press-start-2p"):
    shutil.copyfile(root/"shared/fonts"/(font+"-400.ttf"),fonts/(font.replace("-","_")+".ttf"))
icons=(root/"shared/icons.js").read_text()
paths=json.loads(re.search(r"const paths=(\{[^\n]+\});",icons)[1])
for match in re.finditer(r'paths(?:\.([a-zA-Z0-9_]+)|\["([^"]+)"\])=(\[[^\n;]+\]);',icons):
    paths[match[1] or match[2]]=json.loads(match[3])
drawables=stage/"res/drawable";drawables.mkdir(parents=True,exist_ok=True)
ns="http://schemas.android.com/apk/res/android"
ET.register_namespace("android",ns)
def attrs(**kw):return {"{"+ns+"}"+k:str(v) for k,v in kw.items()}
for name in ("sun","moon","monochrome","gear","mobile-screen","compass","rss","file-lines","file-pen","qrcode","nfc","gamepad","arrow-right"):
    w,h,parts=paths[name]
    scale=24/max(w,h)
    vector=ET.Element("vector",attrs(width="17dp",height="17dp",viewportWidth=24,viewportHeight=24))
    group=ET.SubElement(vector,"group",attrs(scaleX=scale,scaleY=scale,translateX=(24-w*scale)/2,translateY=(24-h*scale)/2))
    for part in ([parts] if isinstance(parts,str) else parts):
        ET.SubElement(group,"path",attrs(fillColor="#FFFFFFFF",pathData=part))
    ET.ElementTree(vector).write(drawables/("launcher_"+name.replace("-","_")+".xml"),encoding="utf-8",xml_declaration=True)

if os.environ.get("MNML_PROFILE_SHELL")=="1":
    assets=stage/"profile-assets/profile"
    for source,target in [("android/assets/index.html","index.html"),("apps/launcher/launcher.css","launcher.css"),
        ("shared/base.css","shared/base.css"),("shared/theme.js","shared/theme.js"),("shared/i18n.js","shared/i18n.js"),
        ("shared/icons.js","shared/icons.js"),("shared/ui.js","shared/ui.js")]:
        dst=assets/target;dst.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(root/source,dst)
    shutil.copytree(root/"shared/fonts",assets/"shared/fonts")
    # Generate a synthetic database with the existing backend, then use
    # the real Android SQLite implementation to read its metadata.
    import sys,json,tempfile,io,base64
    sys.path.insert(0,str(root))
    from apps.notes import backend as notes
    from PIL import Image
    with tempfile.TemporaryDirectory() as temp:
        notes.DB=Path(temp)/"fixture.sqlite3"
        aid="22222222-2222-4222-8222-222222222222"
        png=io.BytesIO();Image.new("RGB",(4,4),(40,60,80)).save(png,format="PNG")
        note=notes.action("save",{"id":"11111111-1111-4111-8111-111111111111","revision":0,"title":"Native contract fixture",
            "blocks":[{"type":"text","runs":[{"text":"Synthetic content","marks":[]}]},{"type":"transcript","runs":[{"text":"Synthetic transcript","marks":[]}],"color":"grey"},{"type":"image","asset":aid,"size":"full","alt":"Fixture"}],
            "tags":["alpha","Beta"],"assets":[{"id":aid,"mime":"image/png","data":base64.b64encode(png.getvalue()).decode()}]})
        expected=notes.action("get",{"id":note["id"],"compact_assets":True})
        keep=("id","title","blocks","folder","created","updated","revision","pinned","tags","assets")
        with notes.db() as c:c.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        shutil.copyfile(notes.DB,assets/"notes-fixture.sqlite3")
        (assets/"notes-fixture.json").write_text(json.dumps({key:expected[key] for key in keep},ensure_ascii=False))

print("Staged application sources; no databases.")
