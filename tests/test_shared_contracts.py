import io
import json
import threading
import time
import unittest
from email.message import Message
from html.parser import HTMLParser
from unittest.mock import patch, Mock

from shared import public_http, routes
from server import Handler, rendered_html, ROOT

class SharedContracts(unittest.TestCase):
    def test_generated_appearance_and_schedule_contracts(self):
        from shared import appearance_contract,schedule_contract
        appearance_contract.check(ROOT)
        schedule_contract.check_browser(ROOT)
        self.assertIn("TARGET=44f", appearance_contract.layout_java_source())
        self.assertIn("--layout-section-top:0px", appearance_contract.layout_css_source())
        self.assertIn("0xff"+appearance_contract.PALETTES["dark"]["accent"],appearance_contract.java_source())

    def test_component_contract(self):
        from collections import Counter
        from shared.views import PREFIX, render_view

        class Layout(HTMLParser):
            def __init__(self):
                super().__init__()
                self.ids = []
                self.headers = 0
                self.parent = []
                self.switch_count = 0
                self.switch_tracks = 0

            def handle_starttag(self, tag, attrs):
                a = dict(attrs)
                if "id" in a:
                    self.ids.append(a["id"])
                if tag == "header":
                    self.headers += 1
                if tag == "input" and a.get("type") == "checkbox":
                    assert a.get("role") == "switch", a
                    self.switch_count += 1
                if tag == "span" and "app-switch-track" in a.get("class", "").split():
                    assert a.get("aria-hidden") == "true", a
                    self.switch_tracks += 1

        views = {name for name in routes.WEB.values() if name.endswith(".html")}
        views.update(("android/assets/nfc/index.html", "apps/planner/laptop.html"))
        total_switches = 0
        for name in sorted(views):
            with self.subTest(view=name):
                source = ROOT / name
                self.assertTrue(source.read_text().startswith(PREFIX))
                self.assertNotIn("<header", source.read_text())
                html = render_view(source).decode()
                self.assertNotIn("{%", html)
                self.assertNotIn("{{", html)
                self.assertNotIn("<!-- mnml:", html)
                self.assertEqual(html.count('data-component="app-header"'), 1)
                self.assertEqual(html.count('href="/shared/base.css"'), 1)
                self.assertEqual(html.count('src="/shared/ui.js"'), 1)
                self.assertEqual(html.count('src="/shared/view-settings.js"'), 1)
                if name in {"apps/settings/index.html", "apps/rss/settings.html",
                            "apps/planner/settings.html", "apps/media/index.html",
                            "apps/games/tetris.html", "apps/codes/index.html"}:
                    self.assertIn('data-component="settings"', html)
                    self.assertIn('data-settings-back', html)
                if name in {"apps/device/index.html", "apps/tools/index.html",
                            "apps/points/index.html", "apps/codes/index.html",
                            "apps/games/index.html", "apps/games/chance.html",
                            "android/assets/nfc/index.html", "apps/planner/edit.html",
                            "apps/planner/laptop.html"}:
                    self.assertIn('id="view-settings"', html)
                    self.assertIn('id="view-settings-screen"', html)

                parser = Layout()
                parser.feed(html)
                self.assertGreaterEqual(parser.headers, 1)
                self.assertTrue(all(n == 1 for n in Counter(parser.ids).values()))
                self.assertEqual(parser.switch_count, parser.switch_tracks)
                total_switches += parser.switch_count
                if name.endswith("laptop.html"):
                    self.assertIn("data-ephemeral", html)
                    self.assertNotIn("/shared/theme.js", html)
        self.assertGreaterEqual(total_switches, 19)
        self.assertFalse(any("/templates/" in url or "/components/" in url
                             for url in routes.WEB))

    def test_split_script_contract(self):
        """Verify deferred dependency order and exclusion of unrelated RSS implementations."""
        class Scripts(HTMLParser):
            def __init__(self):
                super().__init__()
                self.urls = []

            def handle_starttag(self, tag, attrs):
                values = dict(attrs)
                if tag == "script" and "src" in values:
                    self.urls.append(values["src"])

        def scripts(file):
            parser = Scripts()
            from shared.views import render_view
            parser.feed(render_view(ROOT / file).decode())
            return parser.urls

        shared = [
            "/shared/ui-transfer.js", "/shared/ui-interaction.js",
            "/shared/ui-dialogs.js", "/shared/ui-controls.js",
            "/shared/ui-position.js", "/shared/ui.js",
        ]
        planner = [
            "planner-controls.js", "planner-editors.js",
            "planner-task-view.js", "planner-project-view.js",
            "planner-records.js", "planner-calendar.js", "planner.js",
        ]
        tools = [
            "sensor-types.js", "sensor-values.js", "sensor-model.js",
            "sensor-vector.js", "sensor-physical.js", "sensor-controller.js",
            "instrument-catalog.js", "distance-model.js", "distance-view.js",
            "instrument-model.js", "instrument-gauges.js",
            "instrument-readings.js", "instrument-session.js",
            "instrument-updates.js", "instrument-traces.js",
            "instrument-graphics.js", "tools.js",
        ]

        rss = [
            "ui/state.js", "ui/help.js", "ui/article-cards.js",
            "ui/reader.js", "ui/article.js", "ui/subscriptions.js",
            "ui/settings.js", "ui/feed-editor.js", "ui/feed-bindings.js",
            "ui/settings-bindings.js", "rss.js",
        ]
        timeline = [
            "timeline/transport.js", "timeline/filmstrip.js",
            "timeline/audio-effects.js", "timeline/edits.js",
            "timeline/importer.js", "timeline/editor.js", "timeline.js",
        ]

        def assert_order(actual, expected):
            self.assertEqual([url for url in actual if url in expected], expected)
            positions = [actual.index(url) for url in expected]
            self.assertEqual(positions, list(range(positions[0], positions[0] + len(expected))))

        for file in set(routes.WEB.values()):
            if file.endswith(".html"):
                actual = scripts(file)
                if "/shared/ui.js" in actual:
                    assert_order(actual, shared)
                if "/planner/planner.js" in actual:
                    assert_order(actual, ["/planner/" + name for name in planner])
                if "/rss/rss.js" in actual:
                    modules = rss[:6]
                    if file == "apps/rss/settings.html":
                        modules.extend(["ui/settings.js", "ui/settings-bindings.js"])
                    elif file in {"apps/rss/index.html","apps/rss/category.html","apps/rss/manage.html"}:
                        modules.extend(["ui/feed-editor.js","ui/feed-bindings.js"])
                    modules.append("rss.js")
                    for unused in set(rss)-set(modules):
                        self.assertNotIn("/rss/"+unused,actual)
                    if file == "apps/rss/article.html":
                        modules.insert(modules.index("ui/article.js"), "ui/youtube-player.js")
                    assert_order(actual, ["/rss/" + name for name in modules])
                    if file != "apps/rss/article.html":
                        self.assertNotIn("/rss/ui/youtube-player.js", actual)
                if "/media/timeline.js" in actual:
                    assert_order(actual, ["/media/" + name for name in timeline])
        assert_order(scripts("android/assets/nfc/index.html"), shared)
        assert_order(scripts("apps/planner/laptop.html"), shared)
        assert_order(scripts("apps/planner/laptop.html"), ["/" + name for name in planner])
        assert_order(scripts("apps/tools/index.html"), ["/tools/" + name for name in tools])
        assert_order(scripts("apps/codes/index.html"), ["/codes/card-motion.js", "/codes/cards.js"])
        urls = shared + [
            "/" + app + "/" + name
            for app, names in (
                ("planner", planner), ("tools", tools),
                ("rss", rss), ("media", timeline),
            )
            for name in names
        ]
        urls.extend(["/rss/ui/youtube-player.js", "/codes/card-motion.js"])
        for url in urls:
            self.assertTrue((ROOT / routes.WEB[url]).is_file(), url)
            self.assertIn(url, routes.cache_assets())

    def reader(self,raw,headers):
        handler=object.__new__(Handler)
        handler.headers=Message()
        for key,value in headers:handler.headers[key]=value
        handler.rfile=io.BytesIO(raw)
        handler.connection=Mock()
        return handler

    def test_json_body(self):
        def read(raw,headers=(),limit=128,**options):
            return self.reader(raw,headers).json_body(limit,**options)
        raw=b'{"value":1}'
        self.assertEqual(read(raw,[("Content-Length",str(len(raw)))]),{"value":1})
        for payload in (b"[]",b'{"v":NaN}',b'{"v":Infinity}',b"{",b'{"x":'+b"["*1500+b"]"*1500+b"}"):
            with self.assertRaises(ValueError):read(payload,[("Content-Length",str(len(payload)))],4096)
        for headers in ([],[("Content-Length","99")],[("Content-Length","-1")],[("Content-Length","3"),("Content-Length","3")],[("Content-Length","3"),("Transfer-Encoding","chunked")]):
            with self.assertRaises(ValueError):read(raw,headers)
        with self.assertRaises(ValueError):read(raw,[("Content-Length",str(len(raw)))],require_type=True)
        self.assertEqual(read(raw,[("Content-Length",str(len(raw))),("Content-Type","application/json")],require_type=True),{"value":1})

    def test_local_byte_ranges(self):
        for headers,expected in (
            ([],(False,0,9)),
            ([("Range","bytes=2-5")],(True,2,5)),
            ([("Range","bytes=2-")],(True,2,9)),
            ([("Range","bytes=-3")],(True,7,9)),
            ([("Range","bytes=-99")],(True,0,9)),
            ([("Range","bytes=7-99")],(True,7,9)),
        ):
            self.assertEqual(self.reader(b"",headers).local_range(10),expected)
        for headers in (
            [("Range","")],[("Range","bytes=-")],[("Range","bytes=-0")],
            [("Range","bytes=10-11")],[("Range","bytes=5-2")],
            [("Range","bytes=0-1,4-5")],[("Range","bytes=0-1"),("Range","bytes=2-3")],
            [("Range","bytes=9999999999999-")],[("Range","bytes=+1-2")],
        ):
            with self.subTest(headers=headers),self.assertRaises(ValueError):
                self.reader(b"",headers).local_range(10)

    def test_bounded_blob_range(self):
        class Blob(io.BytesIO):
            def read(self,size=-1):
                if not 0<size<=65536:raise AssertionError("Unbounded read")
                return super().read(size)
        raw=bytes(range(256))*2048
        h=self.reader(b"",[])
        h.wfile=io.BytesIO()
        h.write_blob_range(Blob(raw),123,240123)
        self.assertEqual(h.wfile.getvalue(),raw[123:240124])
        with self.assertRaises(OSError):h.write_blob_range(Blob(raw[:12]),1,15)

    def test_stream_body_framing(self):
        valid=[("Content-Length","5")]
        self.assertEqual(self.reader(b"",valid).body_length(5,minimum=5),5)
        for headers in ([],[("Content-Length","4")],[("Content-Length","6")],
                        [("Content-Length","5"),("Content-Length","5")],
                        [("Content-Length","5"),("Transfer-Encoding","")],
                        [("Content-Length","5,5")],[("Content-Length","+5")]):
            h=self.reader(b"",headers)
            with self.subTest(headers=headers),self.assertRaises(ValueError):
                h.body_length(5,minimum=5)
            self.assertTrue(h.close_connection)

    def test_dns_deadline_and_slots(self):
        gate=threading.Event()
        slots=threading.BoundedSemaphore(4)
        def blocked(*args,**kwargs):
            gate.wait(2)
            return []
        with patch.object(public_http,"_DNS_SLOTS",slots),patch.object(public_http.socket,"getaddrinfo",side_effect=blocked):
            try:
                for _ in range(4):
                    with self.assertRaisesRegex(ValueError,"timed out"):
                        public_http.resolve("example.invalid",443,time.monotonic()+.03)
                with self.assertRaisesRegex(ValueError,"busy"):
                    public_http.resolve("example.invalid",443,time.monotonic()+1)
            finally:gate.set()
            # Workers must release their leases when OS resolution completes.
            acquired=[]
            try:
                for _ in range(4):
                    self.assertTrue(slots.acquire(timeout=1));acquired.append(1)
            finally:
                for _ in acquired:slots.release()

    def test_dns_cancel(self):
        gate=threading.Event()
        slots=threading.BoundedSemaphore(1)
        def blocked(*args,**kwargs):gate.wait(2);return []
        def cancel():raise ValueError("Cancelled")
        with patch.object(public_http,"_DNS_SLOTS",slots),patch.object(public_http.socket,"getaddrinfo",side_effect=blocked):
            try:
                with self.assertRaisesRegex(ValueError,"Cancelled"):public_http.resolve("example.invalid",443,time.monotonic()+1,cancel)
                self.assertFalse(slots.acquire(blocking=False))
            finally:gate.set()
            self.assertTrue(slots.acquire(timeout=1));slots.release()

    def test_native_schedule_integer_bindings(self):
        """Exercise Android string-bound schedule queries and close the fixture database."""
        from contextlib import closing
        # Android rawQuery binds selectionArgs as strings. COALESCE has no
        # column affinity, so an uncast string makes future epochs compare due.
        import sqlite3
        from shared.schedule_contract import DUE_REMINDER, NEXT_REMINDER
        with closing(sqlite3.connect(":memory:")) as c, c:
            c.execute("CREATE TABLE note_reminder_state(snooze INTEGER,next_due INTEGER,retry_at INTEGER)")
            c.execute("INSERT INTO note_reminder_state VALUES(NULL,2000,0)")
            self.assertIsNone(c.execute(DUE_REMINDER,("1000","1000")).fetchone())
            self.assertEqual(c.execute(NEXT_REMINDER).fetchone()[0],2000)
            self.assertIsNotNone(c.execute(DUE_REMINDER,("2000","2000")).fetchone())
            c.execute("UPDATE note_reminder_state SET snooze=2500,retry_at=3000")
            self.assertIsNone(c.execute(DUE_REMINDER,("2600","2600")).fetchone())
            self.assertIsNotNone(c.execute(DUE_REMINDER,("3000","3000")).fetchone())

    def test_launcher_variants(self):
        from html.parser import HTMLParser
        class Structure(HTMLParser):
            def __init__(self):
                super().__init__();self.tokens=[]
            def handle_starttag(self,tag,attrs):self.tokens.append((tag,sorted(attrs)))
            def handle_endtag(self,tag):self.tokens.append(("/"+tag,))
            def handle_data(self,data):
                if data.strip():self.tokens.append(("text",data.strip()))
        from shared.views import render_view
        template=ROOT/"apps/launcher/index.html"
        android=render_view(template,android=True).decode()
        browser=render_view(template).decode()
        self.assertIn('href="/nfc/"',android)
        self.assertNotIn('href="/nfc/"',browser)
        self.assertNotIn('id="install-button"',android)
        self.assertIn('id="install-button"',browser)
        self.assertNotIn('<!-- mnml:',android)
        self.assertNotIn('<!-- mnml:',browser)
        # Exact staged/audit rendering is generated from one source. Check
        # destination count/order and theme/install controls independently.
        for html,expected in ((android,[row[0] for row in routes.LAUNCHER]),
                              (browser,[row[0] for row in routes.LAUNCHER if row[0]!="/nfc/"])):
            parsed=Structure();parsed.feed(html)
            destinations=[dict(attrs)["href"] for token,attrs in (t for t in parsed.tokens if len(t)==2 and t[0]=="a")
                          if dict(attrs).get("href") in {row[0] for row in routes.LAUNCHER}]
            self.assertEqual(destinations,expected)
            self.assertIn('id="theme"',html)
        self.assertFalse((ROOT/"android/assets/index.html").exists())

    def test_legacy_application_paths(self):
        for old,new in (("/monitor/","/device/"),("/instruments/","/tools/"),("/notes/edit/","/planner/edit/"),("/media-studio/","/media/"),("/games/dice/","/games/chance/"),("/api/notes/save","/api/planner/save"),("/api/media-studio/edit","/api/media/edit"),("/monitor/monitor.js","/device/device.js")):
            self.assertEqual(routes.canonical_path(old),new)
        self.assertEqual(routes.canonical_path("/api/rss/media/1/a"),"/api/rss/media/1/a")
        self.assertEqual(routes.canonical_path("/notescopy/"),"/notescopy/")
        self.assertIn("/notes/edit/",routes.legacy_pages(android=True))
        self.assertNotIn("/notes/edit/",routes.pages(android=True))
        self.assertEqual(routes.APP_NAMES["tools"],("Tools","Strumenti"))

    def test_route_contract(self):
        self.assertEqual([r[0] for r in routes.LAUNCHER],["/planner/","/rss/","/media/","/codes/","/nfc/","/tools/","/device/","/games/"])
        self.assertNotIn("/instrument-library/",routes.pages(android=True))
        self.assertNotIn("/nfc/",routes.pages())
        self.assertIn("/nfc/",routes.pages(android=True))
        for url,file in routes.public(ROOT).items():
            self.assertTrue(file.is_file(),url)
            if file.suffix==".html":self.assertNotIn("<!-- mnml:",rendered_html(file).decode())
        self.assertIn("/planner/recording-store.js",routes.cache_assets())
        self.assertNotIn("/app.js",routes.cache_assets())

if __name__=="__main__":unittest.main()
