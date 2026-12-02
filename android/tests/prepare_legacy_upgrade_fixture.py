"""Prepare an isolated v0.100 source-derived Android upgrade fixture.

No production APK is installed or modified. Requires the legacy git tag,
current native engine/model assets and the local Android build toolchain.
Build the printed directory with Gradle; install only the runtimepilot variant.
"""
import argparse,pathlib,shutil,subprocess,sys,tarfile
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("legacy_repo",type=pathlib.Path)
parser.add_argument("output",type=pathlib.Path)
parser.add_argument("--rollback",action="store_true",help="Rebuild the isolated legacy fixture with versionCode 109")
args=parser.parse_args()
root=pathlib.Path(__file__).resolve().parents[2]
legacy=args.legacy_repo.resolve()
out=args.output.resolve()
if out.exists():raise SystemExit("Output must be a new directory")
tag=subprocess.check_output(["git","-C",str(legacy),"rev-parse","v0.100^{commit}"],text=True).strip()
if tag!="7bba8b2cee5d322349bc1d393a7ee5e0cb4ad3ff":raise SystemExit("Unexpected v0.100 source commit")
out.mkdir(parents=True)
with subprocess.Popen(["git","-C",str(legacy),"archive",tag],stdout=subprocess.PIPE) as archive:
    with tarfile.open(fileobj=archive.stdout,mode="r|") as tar:tar.extractall(out,filter="data")
    if archive.wait()!=0:raise SystemExit("Legacy archive failed")
fixture=out/"fixture"
script=root/"android/tests/legacy_upgrade_fixture.py"
for phase,source in (("create",out),("verify",root)):
    subprocess.run([sys.executable,str(script),phase,str(source),str(fixture)],check=True)
subprocess.run(["git","init","-q"],cwd=out,check=True)
subprocess.run(["git","add","apps","shared","server.py","manifest.webmanifest","sw.js"],cwd=out,check=True)
def replace(file,old,new):
    p=out/file;s=p.read_text()
    if old not in s:raise RuntimeError("Legacy source mismatch: "+file)
    p.write_text(s.replace(old,new))
if args.rollback:
    replace("android/build.gradle","versionCode 100","versionCode 109")
    replace("android/build.gradle","versionName '0.100'","versionName '0.100-rollback-test'")
replace("android/build.gradle","debuggable false","debuggable false\n            applicationIdSuffix '.runtimepilot'")
replace("android/build.gradle","androidTest { java.srcDirs = ['tests/instrumentation'] }","androidTest { java.srcDirs = ['tests/instrumentation']; assets.srcDirs = ['tests/upgrade-assets'] }")
for file in ("android/src/local/pea/preview/MainActivity.java","android/python/pea_runtime.py"):
    replace(file,"18764","18765")
for file in ("android/AndroidManifest.xml","android/src/local/pea/preview/CaptureProvider.java"):
    replace(file,"local.pea.preview.capture","local.pea.preview.runtimepilot.capture")
dest=out/"android/tests/instrumentation/local/pea/preview"
shutil.copyfile(root/"android/tests/legacy-fixtures/LegacyUpgradeSeed.java",dest/"LegacyUpgradeSeed.java")
shutil.copyfile(root/"android/tests/instrumentation/local/pea/preview/UpgradeWebStorage.java",dest/"UpgradeWebStorage.java")
runner="android/tests/instrumentation/local/pea/preview/StreamSmokeInstrumentation.java"
replace(runner,'@Override public void onCreate(Bundle args){super.onCreate(args);start();}',
        'private boolean upgradeSeed,upgradeSeedVerify,rollbackVerify;\n    @Override public void onCreate(Bundle args){super.onCreate(args);upgradeSeed="true".equals(args.getString("upgradeSeed"));upgradeSeedVerify="true".equals(args.getString("upgradeSeedVerify"));rollbackVerify="true".equals(args.getString("rollbackVerify"));start();}')
replace(runner,"@Override public void onStart(){","@Override public void onStart(){\n        if(rollbackVerify){LegacyUpgradeSeed.verifyRollback(this);return;}\n        if(upgradeSeed||upgradeSeedVerify){LegacyUpgradeSeed.run(this,upgradeSeedVerify);return;}")
assets=out/"android/tests/upgrade-assets";assets.mkdir()
for name in ("notes.sqlite3","rss.sqlite3","notes.json","rss.json"):
    shutil.copyfile(fixture/("pea-data" if name.endswith(".sqlite3") else "")/name,assets/name)
for name in ("native-libs","native-models"):
    (out/"android"/name).symlink_to(root/"android"/name,target_is_directory=True)
subprocess.run([sys.executable,"android/stage.py"],cwd=out,check=True)
print("Prepared source-derived v0.100 runtimepilot:",out)
