"""Stage only tracked application sources, never a user database or cache."""
from pathlib import Path
import shutil
import tempfile
import os
import argparse
import json
import hashlib
import kokoro_assets
import subprocess

root = Path(__file__).resolve().parents[1]
stage = root / "android/build/generated/pea"
source_roots = ["apps", "shared", "server.py", "manifest.webmanifest", "sw.js"]
stamp = stage / "stage-inputs.json"
model_names = ("small-q8_0.bin", "vad.bin")
variants = json.loads((root/"android/variants.json").read_text())

def application_paths():
    untracked = subprocess.check_output(["git", "-C", str(root), "ls-files", "--others", "--exclude-standard", "-z", "--", *source_roots]).decode().split("\0")
    if any(untracked):
        raise SystemExit("Untracked application sources: stage intended source files before building: " + ", ".join(filter(None, untracked)))
    tracked = list(filter(None, subprocess.check_output(["git", "-C", str(root), "ls-files", "-z", "--", *source_roots]).decode().split("\0")))
    for name in tracked:
        source = root / name
        if not source.is_file() or source.is_symlink():
            raise ValueError(f"Unexpected source: {name}")
    return sorted(set(tracked))

def file_records(paths):
    records=[]
    for path in sorted(set(paths)):
        if not path.is_file() or path.is_symlink():
            raise SystemExit("Missing or invalid build input: "+str(path))
        with path.open("rb") as handle:
            digest=hashlib.file_digest(handle,"sha256").hexdigest()
        records.append({"path":str(path.relative_to(root)),"sha256":digest,"bytes":path.stat().st_size})
    return records

def tree_files(directory):
    if not directory.is_dir():
        raise SystemExit("Missing build directory: "+str(directory))
    return [p for p in directory.rglob("*")
            if (p.is_file() or p.is_symlink()) and "__pycache__" not in p.parts and p.suffix!=".pyc"]

def build_inventory(tracked, variant):
    """Cover native engines, verified speech assets, application code and build scripts."""
    paths=[root/name for name in tracked]
    paths.append(root / "requirements.txt")
    for name in ("android/src","android/res","android/assets","android/python","android/native-src",
                 "android/native-libs","android/build/wheels"):
        paths.extend(tree_files(root/name))
    if variants[variant]["profile"]:
        paths.extend(tree_files(root/"android/profile/java"))
    paths.extend(root/name for name in ("android/AndroidManifest.xml","android/build.gradle",
        "android/settings.gradle","android/gradle.properties","android/build-native.sh",
        "android/build-python-wheels.sh","android/build-android.sh","android/stage.py",
        "android/build-inputs.py","android/tests/apk_native_api_audit.py","android/proguard-mnml.pro","android/variants.json"))
    paths.extend(root/"android/native-models"/name for name in model_names)
    paths.append(root/"android/kokoro_assets.py")
    paths.extend(tree_files(kokoro_assets.DEST))
    records = file_records(paths)
    kokoro_assets.verify(records, root)
    return records

def generated_inventory():
    return file_records(p for p in tree_files(stage) if p!=stamp)

def verify_stage(variant):
    try:
        report=json.loads(stamp.read_text())
    except (OSError,ValueError):
        raise SystemExit("Missing or invalid staging evidence; run python3 android/stage.py before Gradle")
    if report.get("schema")!=2 or report.get("variant")!=variant or report.get("configuration")!=variants[variant]:
        raise SystemExit("Staged variant does not match Gradle; rerun android/stage.py --variant "+variant)
    actual=build_inventory(application_paths(), variant)
    for expected,observed,label in ((report["inputs"],actual,"source/build inputs"),
                                    (report["generated"],generated_inventory(),"generated assets")):
        if expected!=observed:
            old={x["path"]:x for x in expected}; new={x["path"]:x for x in observed}
            changed=[name for name in sorted(old.keys()|new.keys()) if old.get(name)!=new.get(name)]
            raise SystemExit("Stale "+label+": "+", ".join(changed[:12])+"; rerun android/stage.py")
    return report

def prepare_stage() -> Path:
    """Remove obsolete generated outputs, retaining only regular staged model candidates."""
    dest = stage / "python"
    models = dest / "models"
    for folder, keep in ((stage, {"python"}), (dest, {"models"}), (models, set(model_names))):
        if folder.is_symlink():
            raise ValueError("Unexpected staging link")
        folder.mkdir(parents=True, exist_ok=True)
        for child in folder.iterdir():
            if child.name in keep and not child.is_symlink():
                if child.is_file() == (folder == models):
                    continue
            if child.is_symlink() or not child.is_dir():
                child.unlink()
            else:
                shutil.rmtree(child)
    return dest


def stage_model(source: Path, target: Path, digest: str) -> None:
    """Reuse a digest-matching staged model or atomically replace it after verifying copied bytes."""
    if target.is_file():
        with target.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() == digest:
                return
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as out:
        temporary = Path(out.name)
    try:
        shutil.copyfile(source, temporary)
        with temporary.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
                raise ValueError("Invalid model copy: " + source.name)
        os.replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)


def generate(variant):
    """Stage tracked inputs for one variant and record verified source and generated inventories.

    Reuse only independently verified speech models. A stale input or an
    unexpected source stops the build before a new stamp can be issued.
    """
    profile=variants[variant]["profile"]
    tracked=application_paths()
    before=build_inventory(tracked, variant)
    dest = prepare_stage()
    (dest/"runtime_variant.py").write_text("RUNTIME_PORT = "+str(variants[variant]["port"])+"\n")
    for name in tracked:
        source = root / name
        target = dest / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
    for file in (root / "android/python").glob("*.py"):
        shutil.copyfile(file, dest / file.name)
    shutil.copytree(root / "android/assets/nfc", dest / "apps/nfc")
    models = root / "android/native-models"
    fingerprints = {item["path"]: item["sha256"] for item in before}
    for name, digest in {"small-q8_0.bin":"49c8fb02b65e6049d5fa6c04f81f53b867b5ec9540406812c643f177317f779f","vad.bin":"2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987"}.items():
        source = models / name
        if fingerprints[str(source.relative_to(root))] != digest:
            raise ValueError("Invalid model checksum: " + name)
        stage_model(source, dest / "models" / name, digest)
    (dest / "models" / "__init__.py").touch()
    # Generate Android page authorization from the same route contract as HTTP.
    import sys
    sys.path.insert(0,str(root))
    from shared import routes
    from shared.views import render_view
    # Compile source templates only once, on the host. Android serves the
    # same finished documents without a Jinja runtime dependency.
    views = {file for file in routes.public(dest, android=True).values()
             if file.suffix == ".html"}
    views.add(dest / "apps/planner/laptop.html")
    for view in sorted(views):
        view.write_bytes(render_view(view, android=True, root=dest))
    launcher = dest / "apps/launcher/index.html"
    import json
    java=stage/"java/local/pea/preview"
    java.mkdir(parents=True,exist_ok=True)
    def java_strings(values):return "{"+",".join(json.dumps(value) for value in values)+"}"
    (java/"RouteTable.java").write_text(
        "package local.pea.preview;\nfinal class RouteTable {\n"
        "    private static final java.util.Set<String> PAGES=new java.util.HashSet<>(java.util.Arrays.asList("
        +",".join(json.dumps(path) for path in routes.pages(android=True)+routes.legacy_pages(android=True))+"));\n"
        +"    static boolean contains(String path){return PAGES.contains(path);}\n"
        +"    static String canonical(String route){if(route==null)return null;String path=route.split(\"[?#]\",2)[0];switch(path){"
        +"".join("case "+json.dumps(path)+":return "+json.dumps(routes.canonical_path(path))+"+route.substring(path.length());" for path in routes.legacy_pages(android=True))
        +"default:return route;}}\n"
        + "".join("    static final String[] "+name+"="+java_strings(row[index].replace("-","_") if name=="ICONS" else row[index] for row in routes.LAUNCHER)+";\n" for index,name in enumerate(("ROUTES","EN","IT","ICONS")))
        + "}\n")
    from shared import schedule_contract
    (java/"ScheduleContract.java").write_text(
        "package local.pea.preview;\nfinal class ScheduleContract {\n"
        +"    static final int NOTES_SCHEMA="+str(schedule_contract.NOTES_SCHEMA)+";\n"
        +"    static final long MAX_EPOCH="+str(schedule_contract.MAX_EPOCH)+"L;\n"
        +"".join("    static final String "+key+"="+json.dumps(getattr(schedule_contract,key))+";\n"
                  for key in ("NEXT_REMINDER","DUE_REMINDER","ORPHAN_REMINDER","RSS_PREFERENCES","UNSENT_RSS"))
        +"}\n")
    from shared import network_policy
    (java/"NetworkPolicy.java").write_text(network_policy.java_source())
    # All three targets derive from the same structured appearance contract.
    from shared import appearance_contract
    appearance_contract.check(root)
    schedule_contract.check_browser(root)
    (java/"ThemeContract.java").write_text(appearance_contract.java_source())
    (java/"LayoutContract.java").write_text(appearance_contract.layout_java_source())
    for url,file in routes.public(dest,android=True).items():
        if not file.is_file():raise ValueError("Missing staged route: "+url)
    # Derive isolated experiment manifests from production; keep variant-specific
    # differences explicit rather than copying permissions and components.
    import xml.etree.ElementTree as ET
    ns="http://schemas.android.com/apk/res/android"
    tools_ns="http://schemas.android.com/tools"
    ET.register_namespace("android",ns);ET.register_namespace("tools",tools_ns)
    attr=lambda key:"{"+ns+"}"+key
    manifest_dir=stage/"manifests";manifest_dir.mkdir()
    for manifest_variant,label in (("runtime-pilot","mnml runtime pilot"),("profile","mnml profiling"),("verification","mnml verification")):
        manifest=ET.parse(root/"android/AndroidManifest.xml")
        app=manifest.getroot().find("application");app.set(attr("label"),label)
        main=next(n for n in app.findall("activity") if n.get(attr("name"))==".MainActivity")
        for filter in list(main.findall("intent-filter")):
            if any(a.get(attr("name"))=="android.intent.action.SEND" for a in filter.findall("action")):main.remove(filter)
        if manifest_variant=="runtime-pilot":
            ET.SubElement(app,"service",{attr("name"):".RuntimeService",attr("exported"):"false",attr("process"):":runtime"})
        elif manifest_variant=="profile":
            for component in list(app):
                if component.tag in ("service","receiver"):app.remove(component)
            ET.SubElement(app,"activity",{attr("name"):".ProfileShellActivity",attr("exported"):"true"})
            ET.SubElement(app,"service",{attr("name"):".ProfilePythonWorker",attr("exported"):"false",attr("process"):":python_worker"})
        manifest.write(manifest_dir/(manifest_variant+".xml"),encoding="utf-8",xml_declaration=True)
    # Generate Android launcher resources from the exact web fonts and
    # SVG paths. No separate icon set or network resources.
    import json,re,xml.etree.ElementTree as ET
    fonts=stage/"res/font";fonts.mkdir(parents=True,exist_ok=True)
    for font in ("syne-mono","pixelify-sans","press-start-2p"):
        shutil.copyfile(root/"shared/fonts"/(font+"-400.ttf"),fonts/(font.replace("-","_")+".ttf"))
    icons=(root/"shared/icons.js").read_text()
    decoder=json.JSONDecoder()
    match=re.search(r"\bconst\s+paths\s*=\s*",icons)
    if not match:raise ValueError("Missing canonical icon data")
    try:
        paths,end=decoder.raw_decode(icons,match.end())
        if not isinstance(paths,dict) or not icons[end:].lstrip().startswith(";"):
            raise ValueError("Invalid canonical icon map")
        for match in re.finditer(r'(?m)^\s*paths\s*(?:\.\s*([a-zA-Z0-9_]+)|\[\s*"([^"]+)"\s*\])\s*=\s*',icons):
            data,end=decoder.raw_decode(icons,match.end())
            if not icons[end:].lstrip().startswith(";"):raise ValueError("Invalid icon assignment: "+str(match[1] or match[2]))
            paths[match[1] or match[2]]=data
    except json.JSONDecodeError as failure:raise ValueError("Invalid canonical icon JSON") from failure
    drawables=stage/"res/drawable";drawables.mkdir(parents=True,exist_ok=True)
    ns="http://schemas.android.com/apk/res/android"
    ET.register_namespace("android",ns)
    def attrs(**kw):return {"{"+ns+"}"+k:str(v) for k,v in kw.items()}
    for name in ("sun","moon","monochrome","gear","mobile-screen","compass","rss","file-lines","file-pen","qrcode","nfc","gamepad","arrow-right","file-export","link","check","xmark","stop"):
        w,h,parts=paths[name]
        scale=24/max(w,h)
        vector=ET.Element("vector",attrs(width="17dp",height="17dp",viewportWidth=24,viewportHeight=24))
        group=ET.SubElement(vector,"group",attrs(scaleX=scale,scaleY=scale,translateX=(24-w*scale)/2,translateY=(24-h*scale)/2))
        for part in ([parts] if isinstance(parts,str) else parts):
            ET.SubElement(group,"path",attrs(fillColor="#FFFFFFFF",pathData=part))
        ET.ElementTree(vector).write(drawables/("launcher_"+name.replace("-","_")+".xml"),encoding="utf-8",xml_declaration=True)

    if profile:
        assets=stage/"profile-assets/profile"
        for source,target in [("apps/launcher/launcher.css","launcher.css"),
            ("shared/base.css","shared/base.css"),("shared/theme.js","shared/theme.js"),("shared/i18n.js","shared/i18n.js"),
            ("shared/icons.js","shared/icons.js"),("shared/ui-transfer.js","shared/ui-transfer.js"),
            ("shared/ui-interaction.js","shared/ui-interaction.js"),
            ("shared/ui-dialogs.js","shared/ui-dialogs.js"),
            ("shared/ui-controls.js","shared/ui-controls.js"),
            ("shared/ui-position.js","shared/ui-position.js"),
            ("shared/ui.js","shared/ui.js"),
            ("shared/view-settings.js","shared/view-settings.js")]:
            dst=assets/target;dst.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(root/source,dst)
        shutil.copyfile(launcher,assets/"index.html")
        shutil.copytree(root/"shared/fonts",assets/"shared/fonts")
        # Generate a synthetic database with the existing backend, then use
        # the real Android SQLite implementation to read its metadata.
        import sys,json,tempfile,io,base64
        sys.path.insert(0,str(root))
        from apps.planner import backend as notes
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

    after = build_inventory(tracked, variant)
    if before != after:
        raise SystemExit("Build inputs changed during staging; rerun android/stage.py")
    report = {"schema": 2, "variant": variant, "configuration": variants[variant],
              "inputs": before, "generated": generated_inventory()}
    stamp.write_text(json.dumps(report, indent=2)+"\n")
    print("Staged application sources and recorded input digests; no user databases.")

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check",action="store_true",help="Verify staged bytes and build inputs without modifying them")
    parser.add_argument("--variant",choices=variants,default=None)
    parser.add_argument("--profile",action="store_true",help="Compatibility alias for --variant profile")
    args=parser.parse_args()
    if args.profile and args.variant not in (None,"profile"):
        parser.error("--profile conflicts with --variant")
    variant=args.variant or ("profile" if args.profile else "production")
    if args.check:
        verify_stage(variant)
        print("Staged inputs and generated assets verified: "+variant)
    else:
        generate(variant)
