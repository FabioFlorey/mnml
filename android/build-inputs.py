"""Write a digest inventory of actual inputs and the verified local APK."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import zipfile

root=Path(__file__).resolve().parents[1]
def sha(path: Path) -> str:
    """Stream the final APK once for both verification records."""
    with path.open("rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()
from stage import verify_stage
staged=verify_stage("production")
apk=Path(sys.argv[1]).resolve()
with zipfile.ZipFile(apk) as z:
    sizes=sorted(({"path":i.filename,"bytes":i.file_size,"compressed":i.compress_size} for i in z.infolist() if not i.is_dir()),key=lambda r:-r["compressed"])
report={"git_head":subprocess.check_output(["git","rev-parse","HEAD"],cwd=root,text=True).strip(),
        "apk":{"sha256":sha(apk),"bytes":apk.stat().st_size},
        "inputs":staged["inputs"],"staged":staged,
        "apk_entries":sizes}
output = Path(sys.argv[2]) if len(sys.argv)>2 else root/"android/build"
(output/"build-inputs.json").write_text(json.dumps(report,indent=2)+"\n")
(output/"mnml.apk.sha256").write_text(report["apk"]["sha256"]+"  mnml.apk\n")
print("Recorded",len(staged["inputs"]),"build inputs and",len(sizes),"APK entries; SHA-256",report["apk"]["sha256"])
