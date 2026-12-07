"""Measure runtime retirement without killing cached processes or opening records.

Use an unlocked USB device and the requested package at its native launcher.
The only visited page is Device overview. No private records are inspected.
"""

import argparse
import json
import re
import subprocess
import time
import xml.etree.ElementTree as ET

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("serial")
parser.add_argument("--pilot", action="store_true")
parser.add_argument("--require-retired", action="store_true")
args = parser.parse_args()
if args.require_retired and not args.pilot:
    parser.error("--require-retired requires --pilot")
package = "local.pea.preview.runtimepilot" if args.pilot else "app.mnml"


def adb(*command):
    return subprocess.check_output(
        ["adb", "-s", args.serial, *command], text=True, timeout=20
    )


def foreground():
    output = adb("shell", "dumpsys", "activity", "activities")
    return any(
        package + "/" in line
        for line in output.splitlines()
        if "topResumedActivity=" in line
    )


def nodes():
    if not foreground():
        raise AssertionError("Unexpected foreground package; stopping test")
    path = "/data/local/tmp/mnml-runtime-retirement.xml"
    adb("shell", "uiautomator", "dump", path)
    try:
        tree = ET.fromstring(adb("exec-out", "cat", path))
        return [n for n in tree.iter("node") if n.get("package") == package]
    finally:
        adb("shell", "rm", "-f", path)


def wait_for(predicate, label, timeout=30):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        result = predicate()
        if result is not None and result is not False:
            return result
        time.sleep(0.5)
    raise AssertionError(label)


def launcher():
    labels = {
        "Device",
        "Tools",
        "Strumenti",
        "RSS",
        "Planner",
        "Notes",
        "Note",
        "Media",
        "Codes",
        "Codici",
        "NFC",
        "Games",
        "Giochi",
    }
    rows = [
        n
        for n in nodes()
        if n.get("clickable") == "true" and n.get("content-desc") in labels
    ]
    if len(rows) == 8:
        return next(n for n in rows if n.get("content-desc") == "Device")
    return None


def open_device():
    row = wait_for(launcher, "Native launcher not ready")
    a, b, c, d = map(int, re.findall(r"\d+", row.get("bounds")))
    adb("shell", "input", "tap", str((a + c) // 2), str((b + d) // 2))

    def ready():
        ns = nodes()
        return any(n.get("resource-id") == "device-model" for n in ns) and any(
            n.get("resource-id") == "overview-details" and len(list(n)) >= 3
            for n in ns
        )

    wait_for(ready, "Device did not populate live readings", 45)


def sample(step):
    values = {}
    app_details = {}
    for line in adb("shell", "ps", "-A", "-o", "PID,NAME").splitlines()[1:]:
        fields = line.split()
        if len(fields) != 2:
            continue
        pid, name = fields
        if name != package and not name.startswith(package + ":"):
            continue
        try:
            info = adb("shell", "dumpsys", "meminfo", pid)
        except subprocess.CalledProcessError:
            continue
        match = re.search(r"TOTAL PSS:\s*(\d+)", info)
        if match:
            values[name] = {"pid": int(pid), "kib": int(match[1])}
        if name == package:
            for label in ("Java Heap", "Native Heap", "Graphics", "WebViews"):
                match = re.search(rf"\b{label}:\s*(\d+)", info)
                if match:
                    app_details[label] = int(match[1])
    assert package in values, "Main process unavailable"
    print(
        json.dumps(
            {
                "step": step,
                "processes": values,
                "total_mib": sum(v["kib"] for v in values.values()) / 1024,
                "app_details": app_details,
            }
        ),
        flush=True,
    )
    return values


# Refuse to start if a different screen is active. Only restart the requested
# package, after confirming its native launcher, to standardize initial state.
wait_for(launcher, "Start at native launcher")
adb("shell", "am", "force-stop", package)
adb(
    "shell",
    "am",
    "start",
    "-W",
    "-n",
    package + "/local.pea.preview.MainActivity",
)
wait_for(launcher, "Cold launcher")
time.sleep(2)
cold = sample("cold-home")
open_device()
time.sleep(2)
active = sample("active-device")
runtime = package + ":runtime"
if args.pilot:
    assert runtime in active
adb("shell", "input", "keyevent", "KEYCODE_BACK")
returned = time.monotonic()
wait_for(launcher, "Return to native launcher")
for seconds in (10, 25):
    time.sleep(max(0, returned + seconds - time.monotonic()))
    idle = sample(f"home-{seconds}s")
    assert idle[package]["pid"] == cold[package]["pid"]
if args.require_retired:
    assert runtime not in idle, "Runtime did not retire automatically"
open_device()
time.sleep(2)
reopened = sample("reopened-device")
if args.require_retired:
    assert (
        runtime in reopened
        and reopened[runtime]["pid"] != active[runtime]["pid"]
    )
adb("shell", "input", "keyevent", "KEYCODE_BACK")
wait_for(launcher, "Final launcher")
print(
    "PASS: live Device readings, native UI retained, no forced runtime kill",
    flush=True,
)
