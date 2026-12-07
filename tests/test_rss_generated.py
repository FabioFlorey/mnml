"""Synthetic website extraction, refresh and resource policy tests."""
import json,base64,unittest,tempfile,pathlib
from unittest.mock import patch
from apps.rss import backend as rss,generated,rendering
from shared.public_http import checked_url

URL="https://example.org/news"
def page(*names):
    return '<html><head><title>Fixture news</title></head><body><nav><a href="/about">About this website</a><a href="/contact">Contact this website</a></nav><main>'+''.join('<article class="story"><h2><a href="/'+n.lower()+'?utm_source=feed">'+n+' important news</a></h2><p>Description of '+n+'</p><time datetime="2026-12-06T12:00:00Z"></time><img src="/'+n.lower()+'.jpg"></article>' for n in names)+'</main><footer><a href="/privacy">Privacy policy</a></footer></body></html>'
class Generated(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.old=rss.DB;rss.DB=pathlib.Path(self.temp.name)/"rss.sqlite3"
    def tearDown(self):
        rss.DB=self.old;self.temp.cleanup()
    def test_extract_and_single_item_refresh(self):
        title,groups=generated.extract(page("One","Two"),URL)
        self.assertEqual(title,"Fixture news")
        self.assertTrue(groups)
        group=groups[0]
        self.assertEqual([x["url"] for x in group["items"]],["https://example.org/one","https://example.org/two"])
        self.assertEqual(group["items"][0]["summary"],"Description of One")
        self.assertEqual(group["items"][0]["image"],"https://example.org/one.jpg")
        title,items=rss.parse(generated.feed_xml(title,URL,group["items"]),URL)
        self.assertEqual(len(items),2);self.assertIsInstance(items[0][4],int)
        f=rss.save_feed({"url":URL,"source_kind":"static","source_rule":group["rule"]})
        with patch.object(rss,"fetch",return_value=(page("One","Two").encode(),URL)):
            self.assertEqual(rss.refresh(f)["new"],2);self.assertEqual(rss.refresh(f)["new"],0)
        with patch.object(rss,"fetch",return_value=(page("Three").encode(),URL)):
            self.assertEqual(rss.refresh(f)["new"],1)
        self.assertEqual(rss.state()["feeds"][0]["total"],3)
        rss.save_feed({**f,"url":URL,"title":"Rename"})
        self.assertEqual(rss.state()["feeds"][0]["source_kind"],"static")
        backup=rss.action("backup",{})
        rss.action("restore",backup)
        self.assertEqual(rss.state()["feeds"][0]["source_rule"],group["rule"])
        opml=rss.action("export",{})["xml"]
        rss.action("delete",f)
        rss.action("import",{"xml":opml})
        self.assertEqual(rss.state()["feeds"][0]["source_rule"],group["rule"])
        # Layout failure does not discard already collected records.
        with patch.object(rss,"fetch",return_value=(b"<html><body></body></html>",URL)):
            self.assertIn("error",rss.refresh({"id":rss.state()["feeds"][0]["id"]}))
    def test_discovery_static_then_javascript(self):
        def fetch(url,**kw):
            if url!=URL:raise ValueError("HTTP 404")
            return page("One","Two").encode(),URL
        with patch.object(rss,"fetch",side_effect=fetch),patch.object(rss,"website_renderer",side_effect=AssertionError("not needed")):
            result=rss.discover({"url":URL})["feeds"][0]
            self.assertEqual(result["source_kind"],"static")
            self.assertEqual(len(result["preview"]),2)
        def empty(url,**kw):
            if url!=URL:raise ValueError("HTTP 404")
            return b"<html><title>Dynamic</title><div id='app'></div></html>",URL
        with patch.object(rss,"fetch",side_effect=empty),patch.object(rss,"website_renderer",return_value=(page("One","Two"),URL)) as render:
            result=rss.discover({"url":URL})["feeds"][0]
            self.assertEqual(result["source_kind"],"javascript");render.assert_called_once_with(URL)
            f=rss.save_feed({k:result[k] for k in ("url","title","source_kind","source_rule")})
            self.assertEqual(rss.refresh(f)["new"],2)
    def test_broker_public_policy_and_redirect(self):
        calls=[]
        def fetch(url,**kw):
            calls.append(url)
            if url==URL:return b"<html></html>",URL,{"headers":{"Content-Type":"text/html"}}
            if url.endswith("/redirect"):return b"bad","https://other.example.org/secret",{"headers":{}}
            return b"const fixture=1;",url,{"headers":{"Content-Type":"application/javascript"}}
        def native(url,resource):
            self.assertEqual(url,URL)
            self.assertEqual(base64.b64decode(json.loads(resource(URL))["body"]),b"<html></html>")
            self.assertEqual(base64.b64decode(json.loads(resource("https://example.org/script.js"))["body"]),b"const fixture=1;")
            self.assertEqual(resource("http://127.0.0.1:18764/"),"")
            self.assertEqual(resource("http://192.168.1.1/"),"")
            self.assertEqual(resource("file:///data/data/foo"),"")
            self.assertEqual(resource("https://example.org/redirect"),"")
            return page("One","Two")
        with patch.object(rendering,"fetch",side_effect=fetch):
            self.assertEqual(rendering.render(native,URL)[1],URL)
        self.assertEqual(calls,[URL,"https://example.org/script.js","https://example.org/redirect"])
    def test_navigation_only_and_legacy_backup(self):
        self.assertEqual(generated.extract("<nav><a href='/a'>Important link</a><a href='/b'>Another important link</a></nav>",URL)[1],[])
        rss.save_feed({"url":URL})
        backup=rss.action("backup",{})
        for f in backup["tables"]["feeds"]:f.pop("source_kind");f.pop("source_rule")
        rss.action("restore",backup)
        self.assertEqual(rss.state()["feeds"][0]["source_kind"],"rss")
