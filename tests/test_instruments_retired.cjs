const assert=require("node:assert/strict");
const fs=require("node:fs");
const {spawnSync}=require("node:child_process");
const read=p=>fs.readFileSync(p,"utf8");
assert.ok(!fs.existsSync("apps/instrument-library"));
for(const file of ["apps/launcher/index.html"]){
 const html=read(file);
 assert.ok(!html.includes("/instrument-library/"));
 assert.ok(html.includes("shared/templates/launcher-list.html"));
}
for(const file of ["server.py","sw.js","shared/theme.js","apps/settings/settings.js","android/src/local/pea/preview/MainActivity.java","android/src/local/pea/preview/NativeLauncher.java"])
 assert.ok(!read(file).includes("instrument-library"),file);
assert.ok(read("android/src/local/pea/preview/NativeLauncher.java").includes("RouteTable.ROUTES"));
assert.ok(!read("android/src/local/pea/preview/MainActivity.java").includes("instrumentClockReading"));
assert.ok(!read("android/src/local/pea/preview/MonitorSensors.java").includes("selectTemporal"));
const test=spawnSync(process.env.PEA_TEST_PYTHON||"python3",["-c",`
import server, threading, urllib.request, urllib.error
from shared import routes
assert [r[0] for r in routes.LAUNCHER]==["/planner/","/rss/","/media/","/codes/","/nfc/","/tools/","/device/","/games/"]
assert "/nfc/" not in routes.pages() and "/nfc/" in routes.pages(android=True)
from shared.views import render_view
assert b'href="/tools/"' in render_view("apps/launcher/index.html") and b'href="/tools/"' in render_view("apps/launcher/index.html",android=True)
http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
server.HOSTS={f'127.0.0.1:{http.server_port}'}
threading.Thread(target=http.serve_forever,daemon=True).start()
try:
    root=f'http://127.0.0.1:{http.server_port}'
    for path in ('/','/tools/','/sw.js'):
        with urllib.request.urlopen(root+path,timeout=5) as r:
            assert r.status==200,path
            if path in ('/','/sw.js'):assert b'/instrument-library/' not in r.read()
    for path in ('/instrument-library','/instrument-library/','/instrument-library/live.js','/instrument-library/base-measurements.js','/sensors/catalog/retired_instrument_library/index.html'):
        try:
            urllib.request.urlopen(root+path,timeout=5)
        except urllib.error.HTTPError as e:assert e.code==404,(path,e.code)
        else:raise AssertionError(path+' remains reachable')
finally:
    http.shutdown();http.server_close()
`],{stdio:"inherit"});
assert.equal(test.status,0);
console.log("PASS: Instruments removed from both launchers, routes, settings, cache and native bridges; Tools remains reachable");
