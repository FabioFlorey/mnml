"""Regression tests for the local RSS application. No external network requests."""
import io
import importlib.util
import sqlite3
from contextlib import closing
import pathlib
import tempfile
import unittest
from unittest.mock import patch
from apps.rss import backend as rss, advanced
from PIL import Image

FEED=b'''<rss xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Example</title>
<item><title>Quantum article</title><guid>one</guid><link>https://example.org/a?utm_source=rss&amp;keep=1</link><description>&lt;p&gt;Science and technology.&lt;/p&gt;</description><media:thumbnail url="https://example.org/a.jpg"/></item>
<item><title>Video article</title><guid>two</guid><link>https://www.youtube.com/watch?v=abcdefghijk</link><description>Video description</description></item></channel></rss>'''
ARTICLE=b'<html><nav><p>This navigation text should not appear in the extracted content.</p></nav><main><article><p>First paragraph of the public article, containing a detailed explanation of its subject and context.</p><p>Second paragraph of the public article, containing additional supporting details that can be read without JavaScript.</p></article></main><script>not content</script></html>'
class RSS(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.old=rss.DB
        rss.DB=pathlib.Path(self.temp.name)/"test.sqlite3"
    def tearDown(self):
        rss.DB=self.old
        self.temp.cleanup()
    def feed(self,suffix="feed"):
        return rss.save_feed({"url":"https://example.org/"+suffix,"category":"Tech","subcategory":"Science"})
    def fetch_feed(self,f):
        with patch.object(rss,"fetch",side_effect=lambda u,**kw:(FEED,u,{"url":u,"etag":"abc","modified":"yesterday"})):
            return rss.refresh(f)
    def test_publisher_edit_preserves_local_state(self):
        """Refresh one GUID and verify metadata, content and local read state together."""
        feed = self.feed()
        self.fetch_feed(feed)
        with rss.db() as c:
            c.execute("UPDATE items SET read=1 WHERE title='Quantum article'")
            original = c.execute("SELECT id FROM items WHERE title='Quantum article'").fetchone()[0]
        updated = FEED.replace(b"Quantum article",b"Revised").replace(b"Science and technology.",b"Updated.").replace(b"/a?",b"/b?")
        with patch(__name__ + ".FEED", updated):
            self.assertEqual(self.fetch_feed(feed)["new"],0)
        with rss.db() as c:
            row = c.execute("SELECT i.id,read,title,url,summary,content FROM items i JOIN reader_content r ON i.id=r.item_id WHERE i.id=?",(original,)).fetchone()
            self.assertEqual(tuple(row[:3]),(original,1,"Revised"))
            self.assertIn("/b?",row["url"])
            for key in ("summary","content"):
                self.assertIn("Updated.",row[key])

    def test_custom_preferences_round_trip(self):
        self.assertEqual(rss.state()["preferences"]["auto_extract"],0)
        values={"foreground":17,"background":721,"retention":1379,"days":43,"image_mb":73,"images":0,"auto_extract":1}
        result=rss.action("preferences",values)
        self.assertEqual({k:result[k] for k in values},values)
        backup=rss.action("backup",{})
        rss.action("preferences",{"foreground":15,"image_mb":40,"auto_extract":0})
        rss.action("restore",backup)
        result=rss.state()["preferences"]
        self.assertEqual({k:result[k] for k in values},values)
        for key,value in [("retention",0),("foreground",10081),("image_mb",201),("days",2.5),("auto_extract",2)]:
            with self.assertRaises(ValueError):rss.action("preferences",{key:value})
        self.assertGreaterEqual(advanced.interval_seconds(721,0,6,True),721*60)

    def test_search_dedup_filters_and_read_state(self):
        self.fetch_feed(self.feed())
        self.fetch_feed(self.feed("other"))
        self.assertEqual(rss.state()["total"],2)
        r=rss.action("query",{"q":"quantum"})
        self.assertEqual(r["total"],1)
        item=r["items"][0]
        self.assertEqual(item["url"],"https://example.org/a?keep=1")
        self.assertEqual(rss.action("query",{"q":"Science"})["total"],2)
        rss.action("rule",{"keyword":"quantum","mode":"highlight"})
        self.assertEqual(rss.action("query",{"q":"quantum"})["items"][0]["highlighted"],1)
        rss.action("bookmark",{"id":item["id"]})
        rss.action("article",{"id":item["id"]})
        rss.action("rule",{"keyword":"quantum","mode":"hide"})
        self.assertEqual(rss.action("query",{})["total"],1)
        self.assertEqual(rss.action("query",{"bookmarked":True})["total"],1)
        self.assertEqual(rss.action("query",{"history":True})["total"],1)
        rss.action("read",{"ids":[item["id"]]})
        with rss.db() as c:self.assertEqual(c.execute("SELECT COUNT(*) FROM items WHERE read=1").fetchone()[0],2)
    def test_unread_neighbor_anchor_order_and_scope(self):
        fid=self.feed()["id"]
        other=self.feed("other")["id"]
        rss.save_feed({"id":other,"url":"https://example.org/other","title":"Other","category":"Elsewhere"})
        with rss.db() as c:
            for n in range(1,8):
                c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added,read) VALUES(?,?,?,?,?,?,?,?)",(fid,str(n),"Article "+str(n),"https://example.org/a"+str(n),"Summary",n,n,int(n in (3,5,6))))
            c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added) VALUES(?,?,?,?,?,?,?)",(other,"other","Outside","https://example.org/outside","Summary",4,4))
            ids={r["title"]:r["id"] for r in c.execute("SELECT id,title FROM items")}
        q={"category":"Tech","subcategory":"Science","unread":True,"anchor":ids["Article 5"]}
        self.assertEqual(rss.action("query",q),{"previous":ids["Article 7"],"next":ids["Article 4"]})
        self.assertEqual(rss.action("query",{**q,"sort":"oldest"}),{"previous":ids["Article 4"],"next":ids["Article 7"]})
        rss.action("rule",{"keyword":"Article 4","mode":"hide"})
        self.assertEqual(rss.action("query",q),{"previous":ids["Article 7"],"next":ids["Article 2"]})
    def test_folder_content_counts_and_mark_read_are_exact(self):
        for sub, title in [("", "Parent video"), ("Tech", "Tech video"), ("Fun", "Fun video")]:
            feed = rss.save_feed({"url": "https://example.org/" + (sub or "parent"),
                                  "category": "Youtube", "subcategory": sub})["id"]
            with rss.db() as c:
                c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added) VALUES(?,?,?,?,?,?,?)",
                          (feed, title, title, "https://example.org/" + (sub or "parent") + "/video", "Fixture", 1, 1))
        for sub, title in [("", "Parent video"), ("Tech", "Tech video"), ("Fun", "Fun video")]:
            q = {"category": "Youtube", "subcategory": sub}
            self.assertEqual([i["title"] for i in rss.action("query", q)["items"]], [title])
            row = next(c for c in rss.state()["categories"] if c["category"] == "Youtube" and c["subcategory"] == sub)
            self.assertEqual((row["total"], row["unread"]), (1, 1))
        self.assertEqual(rss.action("query", {"category": "Youtube"})["total"], 1)
        self.assertEqual(rss.action("query", {})["total"], 3)
        rss.action("mark_all", {"category": "Youtube"})
        self.assertEqual(rss.action("query", {"category": "Youtube", "unread": True})["total"], 0)
        self.assertEqual(rss.action("query", {"category": "Youtube", "subcategory": "Tech", "unread": True})["total"], 1)
        self.assertEqual(rss.action("query", {"category": "Youtube", "subcategory": "Fun", "unread": True})["total"], 1)

    def test_legacy_youtube_item_has_a_playable_reference(self):
        fid = self.feed()["id"]
        with rss.db() as c:
            item = c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added) VALUES(?,?,?,?,?,?,?)",
                (fid, "legacy", "Legacy video", "https://youtu.be/abcdefghijk", "Description", 1, 1)).lastrowid
        detail = rss.action("article", {"id": item})
        self.assertEqual([b["url"] for b in detail["blocks"] if b["kind"] == "external"],
                         ["https://www.youtube.com/watch?v=abcdefghijk"])

    def test_list_preview_does_not_truncate_article_or_search(self):
        fid=self.feed()["id"]
        summary="A"*300+" unique searchable ending"
        with rss.db() as c:
            c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added) VALUES(?,?,?,?,?,?,?)",(fid,"preview","Preview","https://example.org/preview",summary,1,1))
        compact=rss.action("query",{"preview":True,"q":"ending"})
        self.assertEqual(compact["total"],1)
        item=compact["items"][0]
        self.assertEqual(item["summary"],summary[:181])
        self.assertEqual(rss.action("query",{})["items"][0]["summary"],summary)
        self.assertEqual(rss.action("article",{"id":item["id"]})["summary"],summary)
    def test_category_index_and_opml(self):
        self.fetch_feed(self.feed())
        rss.action("category",{"operation":"rename","category":"Tech","name":"Research"})
        self.assertEqual(rss.action("query",{"q":"Research"})["total"],2)
        xml=rss.action("export",{})["xml"]
        self.assertEqual(rss.action("import",{"xml":xml})["existing"],1)
        rss.action("category",{"operation":"add","category":"Empty"})
        self.assertTrue(any(x["category"]=="Empty" for x in rss.state()["categories"]))
    def test_delete_folders_preserves_subscriptions_articles_and_bookmarks(self):
        feed=self.feed()
        self.fetch_feed(feed)
        item=rss.action("query",{})["items"][0]
        rss.action("bookmark",{"id":item["id"]})
        before=rss.state()
        rss.action("category",{"operation":"remove","category":"Tech","subcategory":"Science"})
        state=rss.state()
        self.assertFalse(any(c["category"]=="Tech" and c["subcategory"]=="Science" for c in state["categories"]))
        self.assertEqual(state["feeds"][0]["subcategory"],"")
        self.assertEqual(state["feeds"][0]["category"],"Tech")
        rss.action("category",{"operation":"remove","category":"Tech"})
        state=rss.state()
        self.assertEqual(state["feeds"][0]["category"],"Uncategorized")
        self.assertFalse(any(c["category"]=="Tech" for c in state["categories"]))
        self.assertEqual(state["total"],before["total"])
        self.assertEqual(state["bookmarks"],before["bookmarks"])
        self.assertEqual(state["feeds"][0]["id"],before["feeds"][0]["id"])
        with self.assertRaises(ValueError):
            rss.action("category",{"operation":"remove","category":"Uncategorized"})
    def test_alerts_new_unread_matching_articles_only(self):
        calls=[]
        with patch.object(rss,"alert_sender",side_effect=lambda *a:calls.append(a) or True):
            feed=self.feed()
            rss.action("rule",{"keyword":"quantum","mode":"notify"})
            rss.action("rule",{"keyword":"science","mode":"notify"})
            self.fetch_feed(feed)
            self.assertEqual(len(calls),1)
            key,item,title,source=calls[0]
            self.assertEqual(title,"Quantum article")
            self.assertEqual(rss.action("article",{"id":item,"alert":key})["id"],item)
            with self.assertRaises(ValueError):rss.action("article",{"id":item,"alert":"wrong"})
            self.fetch_feed(feed)
            self.fetch_feed(self.feed("duplicate"))
            rss.deliver_alerts()
            self.assertEqual(len(calls),1)
            rss.action("rule",{"keyword":"video","mode":"notify"})
            self.fetch_feed(feed)
            self.assertEqual(len(calls),1,"Existing articles must not trigger new rules")
            rss.action("rule",{"keyword":"video","mode":"hide"})
            self.fetch_feed(self.feed("third"))
            self.assertEqual(len(calls),1,"Hidden matches must not notify")
    def test_alert_permission_retry_and_cancellation(self):
        feed=self.feed()
        rule=rss.action("rule",{"keyword":"quantum","mode":"notify"})["rules"][0]
        with patch.object(rss,"alert_sender",return_value=False) as blocked:
            self.fetch_feed(feed)
            self.assertEqual(blocked.call_count,1)
        with patch.object(rss,"alert_sender",return_value=True) as allowed:
            rss.deliver_alerts();rss.deliver_alerts()
            self.assertEqual(allowed.call_count,1)
        rss.action("rule",{"keyword":"video","mode":"notify"})
        with patch.object(rss,"alert_sender",return_value=False):
            self.fetch_feed(self.feed("other"))
        video=rss.action("query",{"q":"video"})["items"][0]
        rss.action("read",{"ids":[video["id"]]})
        with patch.object(rss,"alert_sender",return_value=True) as allowed:
            rss.deliver_alerts();allowed.assert_not_called()
    def test_legacy_filter_schema_and_backup(self):
        with closing(sqlite3.connect(rss.DB)) as c,c:
            c.execute("CREATE TABLE reader_rules(id INTEGER PRIMARY KEY,keyword TEXT NOT NULL,mode TEXT NOT NULL CHECK(mode IN ('hide','highlight')),UNIQUE(keyword,mode))")
            c.execute("INSERT INTO reader_rules VALUES(1,'Quantum','highlight')")
        rules=rss.state()["rules"]
        self.assertEqual(rules,[{"id":1,"keyword":"Quantum","mode":"highlight","kind":"keyword","field":"all","scope":"general","folder_id":None,"feed_id":None}])
        backup=rss.action("backup",{})
        del backup["tables"]["reader_rules"][0]["kind"]
        for key in ("field","scope","folder_id","feed_id"):del backup["tables"]["reader_rules"][0][key]
        rss.action("restore",backup)
        self.assertEqual(rss.state()["rules"],rules)
    @unittest.skipUnless(importlib.util.find_spec("regex"),"Install optional host regex dependency")
    def test_regex_rules_validation_timeout_backup(self):
        from apps.rss import matching
        feed=self.feed()
        rss.action("rule",{"keyword":r"\b(quantum|physics)\b","kind":"regex","mode":"highlight"})
        rss.action("rule",{"keyword":r"\bvideo\b","kind":"regex","mode":"hide"})
        rss.action("rule",{"keyword":r"\bQUANTUM\b","kind":"regex","mode":"notify"})
        with patch.object(rss,"alert_sender",return_value=True) as send:
            self.fetch_feed(feed)
            send.assert_called_once()
        query=rss.action("query",{})
        self.assertEqual(query["total"],1)
        self.assertEqual(query["items"][0]["highlighted"],1)
        for pattern in ("(", "a{999999999}", "a{,999999999}"):
            with self.assertRaises(ValueError):
                rss.action("rule",{"keyword":pattern,"kind":"regex","mode":"notify"})
        self.assertEqual(matching.matches(r"(a+)+$","regex","a"*20000+"!"),0)
        backup=rss.action("backup",{})
        rss.action("restore",backup)
        self.assertEqual(rss.state()["rules"],backup["tables"]["reader_rules"])
    def test_clean_youtube_urls_preserve_content_parameters(self):
        for raw,expected in [
            ("https://youtu.be/abcdefghijk?si=HwbHahwu&t=42","https://youtu.be/abcdefghijk?t=42"),
            ("https://www.youtube.com/watch?v=abcdefghijk&si=xyz&list=PLabc&index=2&feature=shared#t=15","https://www.youtube.com/watch?v=abcdefghijk&list=PLabc&index=2#t=15"),
            ("https://youtube.com/shorts/abcdefghijk?%73i=xyz&utm_source=share","https://youtube.com/shorts/abcdefghijk"),
            ("https://example.org/a?si=important&feature=required&v=1&utm_source=rss","https://example.org/a?si=important&feature=required&v=1"),
            ("https://youtube.com.example.org/a?si=keep","https://youtube.com.example.org/a?si=keep"),
            ("https://www.youtube.com/watch?v=abcdefghijk&start=4&end=15&unknown=%2B","https://www.youtube.com/watch?v=abcdefghijk&start=4&end=15&unknown=%2B"),
        ]:
            self.assertEqual(advanced.clean_link(raw),expected)
            self.assertEqual(advanced.clean_link(expected),expected)
    def test_youtube_both_share_identifiers(self):
        for raw,expected in [
            ("https://youtu.be/abcdefghijk?is=xyz&si=abc&t=42","https://youtu.be/abcdefghijk?t=42"),
            ("https://www.youtube.com/watch?v=abcdefghijk&IS=xyz&%73i=abc&list=PLabc","https://www.youtube.com/watch?v=abcdefghijk&list=PLabc"),
            ("https://youtube.com/shorts/abcdefghijk?is=xyz","https://youtube.com/shorts/abcdefghijk"),
            ("https://example.org/a?is=keep&si=keep","https://example.org/a?is=keep&si=keep"),
            ("https://open.spotify.com/track/123?is=keep&si=remove","https://open.spotify.com/track/123?is=keep"),
        ]:
            with self.subTest(raw=raw):
                self.assertEqual(advanced.clean_link(raw),expected)
                self.assertEqual(advanced.clean_link(expected),expected)
    def test_general_tracking_cleanup(self):
        cases=[
            ("https://news.example/story?id=12&utm_source=newsletter&fbclid=x&gclid=y&gbraid=z&msclkid=k&mc_eid=p#section","https://news.example/story?id=12#section"),
            ("https://news.example/story?%55TM_medium=email&MTM_campaign=foo&pk_campaign=bar&ttclid=x&li_fat_id=y&twclid=z&vero_id=a&_ga=b&gad_source=1&rdt_cid=c","https://news.example/story"),
            ("https://open.spotify.com/track/123?si=abc&t=42","https://open.spotify.com/track/123?t=42"),
            ("https://www.instagram.com/p/123/?igsh=abc&img_index=2","https://www.instagram.com/p/123/?img_index=2"),
            ("https://www.linkedin.com/posts/example?trk=public&trackingId=abc&originalSubdomain=it","https://www.linkedin.com/posts/example?originalSubdomain=it"),
            ("https://x.com/user/status/123?s=20&t=abc","https://x.com/user/status/123"),
            ("https://x.com/search?q=linux&s=20&t=abc","https://x.com/search?q=linux&s=20&t=abc"),
            ("https://www.tiktok.com/@a/video/123?_t=abc&_r=1&lang=it","https://www.tiktok.com/@a/video/123?lang=it"),
            ("https://www.amazon.it/dp/B012345678?tag=affiliate-21&linkCode=ll1&th=1&psc=1","https://www.amazon.it/dp/B012345678?th=1&psc=1"),
            ("https://www.amazon.it/s?k=linux&tag=product-search","https://www.amazon.it/s?k=linux&tag=product-search"),
            ("https://www.ebay.it/itm/123?mkcid=1&campid=2&var=3","https://www.ebay.it/itm/123?var=3"),
            ("https://www.reddit.com/r/linux/comments/123/?share_id=x&utm_medium=share&context=3","https://www.reddit.com/r/linux/comments/123/?context=3"),
            ("https://example.org/a?si=keep&ref=keep&source=keep&tag=keep&s=2&t=3&q=foo%2Bbar&gclid=delete&q=again","https://example.org/a?si=keep&ref=keep&source=keep&tag=keep&s=2&t=3&q=foo%2Bbar&q=again"),
            ("https://spotify.com.evil.example/a?si=keep","https://spotify.com.evil.example/a?si=keep"),
            ("https://evilamazon.it/dp/B012345678?tag=keep","https://evilamazon.it/dp/B012345678?tag=keep"),
            ("https://cdn.example/file?X-Amz-Signature=abc&utm_source=required&part=1","https://cdn.example/file?X-Amz-Signature=abc&utm_source=required&part=1"),
            ("https://cdn.example/file?sig=abc&gclid=required","https://cdn.example/file?sig=abc&gclid=required"),
            ("https://example.org/unsubscribe?mkt_tok=required&utm_medium=email","https://example.org/unsubscribe?mkt_tok=required&utm_medium=email"),
            ("https://example.org/login?token=abc&fbclid=required","https://example.org/login?token=abc&fbclid=required"),
            ("https://example.org/page?url=https%3A%2F%2Fother.example%2F%3Fid%3D7&utm_campaign=x#fragment","https://example.org/page?url=https%3A%2F%2Fother.example%2F%3Fid%3D7#fragment"),
        ]
        for raw,expected in cases:
            with self.subTest(raw=raw):
                self.assertEqual(advanced.clean_link(raw),expected)
                self.assertEqual(advanced.clean_link(expected),expected)
        self.assertEqual(advanced.clean_link("javascript:alert(1)"),"")
        self.assertEqual(advanced.clean_link("https://name:password@example.org/"),"")
    def test_tracking_cleanup_parse_migrate_restore(self):
        raw="https://example.org/a?id=4&gbraid=fixture&mc_eid=fixture"
        clean="https://example.org/a?id=4"
        fixture=b'<rss><channel><title>Fixture</title><item><title>Fixture article</title><guid>tracker</guid><link>'+raw.replace("&","&amp;").encode()+b'</link></item></channel></rss>'
        with patch.object(rss,"fetch",side_effect=lambda u,**kw:(fixture,u,{"url":u,"etag":"","modified":""})):
            rss.refresh(self.feed())
        item=rss.action("query",{})["items"][0]
        self.assertEqual(item["url"],clean)
        rss.action("bookmark",{"id":item["id"]})
        with rss.db() as c:c.execute("UPDATE items SET url=? WHERE id=?",(raw,item["id"]))
        rss.SCHEMAS.discard(str(rss.DB.resolve()))
        self.assertEqual(rss.action("query",{"bookmarked":True})["items"][0]["url"],clean)
        backup=rss.action("backup",{})
        backup["tables"]["items"][0]["url"]=raw
        rss.action("restore",backup)
        self.assertEqual(rss.action("query",{"bookmarked":True})["items"][0]["url"],clean)
    def test_v038_field_migration_and_link_cleanup_keeps_alerts(self):
        import hashlib
        f=self.feed();self.fetch_feed(f)
        rss.action("rule",{"kind":"keyword","keyword":"Quantum","mode":"highlight"})
        raw="https://youtube.com/watch?v=abcdefghijk&si=fixture"
        clean="https://youtube.com/watch?v=abcdefghijk"
        oldkey=hashlib.sha256(raw.encode()).hexdigest()
        newkey=hashlib.sha256(clean.encode()).hexdigest()
        with rss.db() as c:
            item=c.execute("SELECT id FROM items WHERE title='Video article'").fetchone()[0]
            c.execute("UPDATE items SET url=? WHERE id=?",(raw,item))
            c.execute("INSERT INTO reader_alerts VALUES(?,?,1)",(oldkey,item))
            c.execute("ALTER TABLE reader_rules RENAME TO temp_rules")
            c.execute("CREATE TABLE reader_rules(id INTEGER PRIMARY KEY,keyword TEXT NOT NULL,mode TEXT NOT NULL,kind TEXT NOT NULL,UNIQUE(keyword,mode,kind))")
            c.execute("INSERT INTO reader_rules SELECT id,keyword,mode,kind FROM temp_rules")
            c.execute("DROP TABLE temp_rules")
        rss.SCHEMAS.discard(str(rss.DB.resolve()))
        self.assertEqual(rss.state()["rules"][0]["field"],"all")
        with rss.db() as c:
            self.assertEqual(c.execute("SELECT url FROM items WHERE id=?",(item,)).fetchone()[0],clean)
            self.assertEqual(c.execute("SELECT sent FROM reader_alerts WHERE key=?",(newkey,)).fetchone()[0],1)
        self.assertEqual(rss.action("article",{"id":item,"alert":oldkey})["url"],clean)
        backup=rss.action("backup",{})
        for key in ("field","scope","folder_id","feed_id"):del backup["tables"]["reader_rules"][0][key]
        next(row for row in backup["tables"]["items"] if row["id"]==item)["url"]=raw
        rss.action("restore",backup)
        self.assertEqual(rss.state()["rules"][0]["field"],"all")
        self.assertEqual(rss.action("article",{"id":item})["url"],clean)
    @unittest.skipUnless(importlib.util.find_spec("regex"),"Install optional host regex dependency")
    def test_regex_fields_and_shorts(self):
        fixture=b"""<rss><channel><title>Channel</title>
        <item><title>Short clip</title><link>https://www.youtube.com/shorts/abcdefghijk?si=xyz</link><guid>short</guid><description>Quick clip</description></item>
        <item><title>Linux</title><link>https://www.youtube.com/watch?v=123456789ab&amp;si=xyz</link><guid>long</guid><description>Shorts are discussed</description></item>
        <item><title>Linux news</title><link>https://example.org/linux</link><guid>news</guid><description>Kernel report</description></item>
        </channel></rss>"""
        rss.action("rule",{"keyword":r"^https?://(?:[a-z0-9-]+[.])*youtube[.]com/shorts/","kind":"regex","field":"link","mode":"hide"})
        rss.action("rule",{"keyword":r"^Linux$","kind":"regex","field":"title","mode":"highlight"})
        rss.action("rule",{"keyword":"Kernel","field":"body","mode":"notify"})
        rss.action("rule",{"keyword":"Short clip","field":"title","mode":"notify"})
        with patch.object(rss,"fetch",side_effect=lambda u,**kw:(fixture,u,{"url":u,"etag":"","modified":""})),patch.object(rss,"alert_sender",return_value=True) as posted:
            rss.refresh(self.feed())
            posted.assert_called_once()
            self.assertEqual(posted.call_args.args[2],"Linux news")
        result=rss.action("query",{})
        self.assertEqual(result["total"],2)
        by_title={x["title"]:x for x in result["items"]}
        self.assertEqual(by_title["Linux"]["highlighted"],1)
        self.assertEqual(by_title["Linux"]["url"],"https://www.youtube.com/watch?v=123456789ab")
        self.assertEqual(by_title["Linux news"]["highlighted"],0)
        self.assertEqual(rss.state()["total"],2)
        self.assertEqual(rss.action("query",{"include_hidden":True})["total"],3)
        with self.assertRaises(ValueError):rss.action("rule",{"keyword":"test","field":"invalid","mode":"hide"})
        backup=rss.action("backup",{})
        rss.action("restore",backup)
        self.assertEqual(rss.state()["rules"],backup["tables"]["reader_rules"])
    def test_scoped_rules_inheritance_move_rename_and_delete(self):
        def create(suffix,cat,sub=""):
            return rss.save_feed({"url":"https://example.org/"+suffix,"title":suffix,"category":cat,"subcategory":sub})["id"]
        a=create("a","Tech","Science");b=create("b","Tech","News");c=create("c","Elsewhere")
        rss.action("preferences",{"dedup":0})
        for fid in (a,b,c):self.fetch_feed({"id":fid})
        folders={(r["category"],r["subcategory"]):r["id"] for r in rss.state()["categories"]}
        parent=folders["Tech",""];child=folders["Tech","Science"]
        base={"keyword":"Quantum","field":"title","mode":"highlight"}
        rss.action("rule",{**base,"scope":"folder","folder_id":parent})
        rss.action("rule",{**base,"scope":"folder","folder_id":child})
        rss.action("rule",{**base,"scope":"feed","feed_id":a})
        rss.action("rule",{**base,"scope":"feed","feed_id":a})
        self.assertEqual(len(rss.state()["rules"]),3)
        def highlights():
            return {r["feed_id"]:r["highlighted"] for r in rss.action("query",{"q":"Quantum"})["items"]}
        self.assertEqual(highlights(),{a:1,b:1,c:0})
        rss.action("rule",{"keyword":"Video","field":"title","mode":"hide","scope":"folder","folder_id":child})
        self.assertEqual({r["feed_id"] for r in rss.action("query",{"q":"Video"})["items"]},{b,c})
        self.assertEqual(rss.state()["total"],5)
        rss.action("category",{"operation":"rename","category":"Tech","name":"Technology"})
        rss.action("category",{"operation":"rename","category":"Technology","subcategory":"Science","name":"Research"})
        self.assertEqual(highlights(),{a:1,b:1,c:0})
        self.assertEqual({r["feed_id"] for r in rss.action("query",{"q":"Video"})["items"]},{b,c})
        rss.save_feed({"id":a,"url":"https://example.org/a","title":"renamed a","category":"Elsewhere"})
        self.assertEqual(highlights(),{a:1,b:1,c:0})
        self.assertEqual(rss.action("query",{"q":"Video"})["total"],3)
        rss.action("category",{"operation":"remove","category":"Technology","subcategory":"Research"})
        self.assertEqual(len(rss.state()["rules"]),2)
        rss.action("category",{"operation":"remove","category":"Technology"})
        self.assertEqual(highlights(),{a:1,b:0,c:0})
        self.assertEqual(rss.state()["total"],6)
        rss.action("delete",{"id":a})
        self.assertEqual(rss.state()["rules"],[])
        self.assertEqual(rss.state()["total"],4)

    def test_scoped_rule_backup_validation_edit_and_notifications(self):
        a=self.feed("a")["id"]
        b=rss.save_feed({"url":"https://example.org/b","category":"Other"})["id"]
        folder=next(r["id"] for r in rss.state()["categories"] if r["category"]=="Tech" and not r["subcategory"])
        rule={"keyword":"Quantum","field":"title","mode":"notify","scope":"folder","folder_id":folder}
        rid=rss.action("rule",rule)["rules"][0]["id"]
        rss.action("rule",{"keyword":"Video","mode":"notify","scope":"feed","feed_id":a})
        rss.action("rule",{"keyword":"Video","mode":"hide","scope":"folder","folder_id":folder})
        with patch.object(rss,"alert_sender",return_value=True) as posted:
            self.fetch_feed({"id":b})
            posted.assert_not_called()
            self.fetch_feed({"id":a})
            posted.assert_called_once()
            self.assertEqual(posted.call_args.args[2],"Quantum article")
        backup=rss.action("backup",{})
        rss.action("rule",{**rule,"id":rid,"scope":"feed","folder_id":None,"feed_id":b})
        self.assertEqual(rss.state()["rules"][0]["feed_id"],b)
        rss.action("restore",backup)
        self.assertEqual(rss.state()["rules"],backup["tables"]["reader_rules"])
        for invalid in ({"scope":"feed"},{"scope":"folder","folder_id":999999},{"scope":"general","feed_id":a},{"scope":"folder","folder_id":True},{"scope":"unknown"},{"scope":"feed","feed_id":a,"folder_id":folder}):
            with self.assertRaises(ValueError):rss.action("rule",{"keyword":"bad","mode":"hide",**invalid})
        import copy
        bad=copy.deepcopy(backup)
        bad["tables"]["reader_rules"][0]["folder_id"]=999999
        with self.assertRaises(ValueError):rss.action("restore",bad)
        self.assertEqual(rss.state()["rules"],backup["tables"]["reader_rules"])
    def test_refresh_cancel_rolls_back_without_backoff_or_leaked_slots(self):
        import threading
        f=self.feed();self.fetch_feed(f)
        fid=f["id"]
        def snapshot():
            with rss.db() as c:
                return {table:[tuple(row) for row in c.execute("SELECT * FROM "+table+" ORDER BY rowid")]
                        for table in ("feeds","items","reader_content","reader_validators","reader_health","reader_alerts")}
        original=snapshot()
        raw=FEED.replace(b"Quantum article",b"New article").replace(b"<guid>one",b"<guid>three")
        cancelled=threading.Event()
        def check():
            if cancelled.is_set():raise rss.RefreshCancelled()
        def response(url,**kw):
            return raw,url,{"url":url,"etag":"new","modified":"today"}
        original_entry=rss.parse_entry
        original_health=advanced.note_health
        def cancel_fetch(url,**kw):
            cancelled.set()
            kw["check_active"]()
        def cancel_parse(*args):
            result=original_entry(*args)
            cancelled.set()
            return result
        def cancel_write(*args):
            original_health(*args)
            cancelled.set()
        for phase in ("download","parse","transaction","not-modified","error"):
            with self.subTest(phase=phase):
                cancelled.clear()
                fetch=cancel_fetch if phase=="download" else response
                if phase=="not-modified":fetch=lambda url,**kw:(None,url,{})
                if phase=="error":
                    def fetch(url,**kw):
                        cancelled.set()
                        raise OSError("interrupted")
                with patch.object(rss,"fetch",side_effect=fetch),patch.object(rss,"parse_entry",side_effect=cancel_parse if phase=="parse" else original_entry),patch.object(advanced,"note_health",side_effect=cancel_write if phase in ("transaction","not-modified") else original_health),patch.object(rss,"alert_sender",return_value=True) as alerts:
                    with self.assertRaises(rss.RefreshCancelled):rss.refresh(f,check_active=check)
                    alerts.assert_not_called()
                self.assertEqual(snapshot(),original)
                self.assertNotIn(fid,rss.ACTIVE)
                # All three download slots must remain available.
                acquired=[rss.FETCH_SLOTS.acquire(blocking=False) for _ in range(3)]
                for ok in acquired:
                    if ok:rss.FETCH_SLOTS.release()
                self.assertEqual(acquired,[True]*3)
        cancelled.clear()
        with patch.object(rss,"fetch",side_effect=response):
            self.assertEqual(rss.refresh(f,check_active=check)["new"],1)

    def test_same_feed_foreground_background_ownership(self):
        import threading
        f=self.feed()
        entered=threading.Event();resume=threading.Event();cancelled=threading.Event()
        errors=[]
        def check():
            if cancelled.is_set():raise rss.RefreshCancelled()
        def fetch(url,**kw):
            entered.set()
            if not resume.wait(5):raise AssertionError("Fixture timeout")
            kw["check_active"]()
        def background():
            try:rss.refresh(f,check_active=check)
            except rss.RefreshCancelled:errors.append("cancelled")
            except BaseException as e:errors.append(e)
        with patch.object(rss,"fetch",side_effect=fetch):
            worker=threading.Thread(target=background);worker.start()
            try:
                self.assertTrue(entered.wait(5))
                self.assertTrue(rss.refresh(f)["busy"])
                self.assertIn(f["id"],rss.ACTIVE)
            finally:
                cancelled.set();resume.set();worker.join(5)
            self.assertFalse(worker.is_alive())
        self.assertEqual(errors,["cancelled"])
        self.assertNotIn(f["id"],rss.ACTIVE)
        self.assertEqual(self.fetch_feed(f)["new"],2)

    def test_conditional_refresh_and_backoff(self):
        f=self.feed();self.fetch_feed(f)
        def unchanged(url,**kw):
            self.assertEqual(kw["validators"]["etag"],"abc")
            return None,url,{}
        with patch.object(rss,"fetch",side_effect=unchanged):
            self.assertTrue(rss.refresh(f)["unchanged"])
        with patch.object(rss,"fetch",side_effect=ValueError("test failure")):
            for _ in range(3):self.assertIn("error",rss.refresh(f))
        state=rss.state()["feeds"][0]
        self.assertEqual(state["failures"],3)
        self.assertGreaterEqual(state["next_foreground"]-state["last_attempt"],3600)
        self.assertGreater(advanced.interval_seconds(15,0,3,True,3600),900)
        self.fetch_feed(f)
        self.assertEqual(rss.state()["feeds"][0]["failures"],0)
    def test_multimedia_blocks_enclosures_and_backup(self):
        from apps.rss import media_content as mc
        raw=b"""<rss xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>Media</title><item><title>Mixed</title><guid>mix</guid><link>https://example.org/news/story</link><content:encoded><![CDATA[<p>First paragraph.</p><img src="first.png" alt="First image"><p>Second paragraph.</p><img data-src="/second.jpg"><video><source src="/clip.webm" type="video/webm"></video><script>window.evil=true</script><img src="http://127.0.0.1/secret"><iframe src="https://malicious.example/"></iframe><iframe src="https://www.youtube.com/embed/abcdefghijk"></iframe>]]></content:encoded><enclosure url="https://example.org/podcast.mp3" type="audio/mpeg"/><media:content url="https://example.org/movie.mp4" type="video/mp4"/><media:thumbnail url="https://example.org/thumb.jpg"/></item></channel></rss>"""
        fid=self.feed()
        with patch.object(rss,"fetch",return_value=(raw,"https://example.org/feed",{"url":"https://example.org/feed","etag":"media","modified":None})):
            self.assertEqual(rss.refresh(fid)["new"],1)
        item=rss.action("query",{})["items"][0]
        article=rss.action("article",{"id":item["id"]})
        blocks=article["blocks"]
        self.assertEqual([b["kind"] for b in blocks],["text","image","text","image","video","external","audio","video","image"])
        self.assertEqual(blocks[1]["url"],"https://example.org/news/first.png")
        self.assertEqual(blocks[1]["label"],"First image")
        self.assertEqual(item["image"],blocks[1]["url"])
        self.assertEqual(blocks[4]["url"],"https://example.org/clip.webm")
        self.assertNotIn("evil",str(blocks))
        self.assertNotIn("127.0.0.1",str(blocks))
        self.assertEqual(item["video"],1)
        self.assertEqual(rss.media_for_item(item["id"],blocks[4]["key"])["url"],blocks[4]["url"])
        with self.assertRaises(ValueError):rss.media_for_item(item["id"],"0"*32)
        with patch.object(rss,"fetch",return_value=(b"abcd",blocks[4]["url"],{"status":206,"content_type":"video/webm","content_range":"bytes 12-15/100"})) as fetch:
            data,mime,meta=rss.get_article_media(item["id"],blocks[4]["key"],"bytes=12-15")
            self.assertEqual((data,mime,meta["status"]),(b"abcd","video/webm",206))
            self.assertEqual(fetch.call_args.kwargs["byte_range"],"bytes=12-15")
        with self.assertRaises(ValueError):rss.get_article_media(item["id"],blocks[4]["key"],"bytes=0-9,20-30")
        backup=rss.action("backup",{})
        rss.action("restore",backup)
        self.assertEqual(rss.action("article",{"id":item["id"]})["blocks"],blocks)
        # v0.99 backup rows lack the new columns and must still restore.
        for table in ("reader_content","reader_extracted"):
            for row in backup["tables"][table]:row.pop("blocks",None)
        rss.action("restore",backup)
        self.assertEqual(rss.action("article",{"id":item["id"]})["blocks"],[])
        self.assertEqual(mc.safe_url("https://192.168.1.1/a"),"")
        self.assertEqual(mc.safe_url("javascript:alert(1)"),"")
        with self.assertRaises(ValueError):mc.decode('[{"kind":"image","url":"http://127.0.0.1/x","label":""}]')

    def test_adaptive_streams(self):
        import json
        raw=b"""<rss xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Streams</title><item><title>Adaptive</title><guid>adaptive</guid><link>https://example.org/article</link><description><![CDATA[<p>Streaming article</p><video><source src="/playlist" type="application/vnd.apple.mpegurl"></video><a href="/dash.mpd">Dash</a>]]></description><media:content url="https://example.org/manifest" type="application/dash+xml"/><enclosure url="https://example.org/audio.m3u8" type="audio/x-mpegurl"/></item></channel></rss>"""
        fid=self.feed()
        with patch.object(rss,"fetch",return_value=(raw,"https://example.org/feed",{"url":"https://example.org/feed","etag":None,"modified":None})):
            self.assertEqual(rss.refresh(fid)["new"],1)
        item=rss.action("query",{})["items"][0]
        article=rss.action("article",{"id":item["id"]})
        blocks=[b for b in article["blocks"] if b["kind"] in ("hls","dash")]
        self.assertEqual([b["kind"] for b in blocks],["hls","dash","dash","hls"])
        self.assertEqual(item["video"],1)
        self.assertEqual(json.loads(rss.stream_info(item["id"],blocks[0]["key"]))["url"],"https://example.org/playlist")
        with self.assertRaises(ValueError):rss.stream_info(item["id"],"0"*32)
        with self.assertRaises(ValueError):rss.get_article_media(item["id"],blocks[0]["key"])
        backup=rss.action("backup",{})
        rss.action("restore",backup)
        self.assertEqual(rss.action("article",{"id":item["id"]})["blocks"],article["blocks"])

    def test_refresh_download_disk_source(self):
        f=self.feed()
        writes=[]
        def download(url,**kw):
            out=kw["output"]
            self.assertTrue(hasattr(out,"fileno"))
            out.write(FEED);out.seek(0);writes.append(out)
            return out,url,{"url":url,"etag":"disk","modified":None}
        with patch.object(rss,"fetch",side_effect=download):
            self.assertEqual(rss.refresh(f)["new"],2)
        self.assertTrue(writes[0].closed)
        self.assertEqual(rss.state()["total"],2)
        # Repeated passes rewind and do not read an unbounded buffer.
        class Chunked(io.BytesIO):
            def read(self,n=-1):
                self.assert_limit(n)
                return super().read(n)
            @staticmethod
            def assert_limit(n):
                if not 0<n<=65536:raise AssertionError("Unbounded read")
        self.assertEqual(rss.parse(Chunked(FEED),"https://example.org/feed"),rss.parse(FEED,"https://example.org/feed"))
        with self.assertRaises(ValueError):
            rss.parse(Chunked(b" "*65532+b"<!DOCTYPE rss><rss><channel/></rss>"),"https://example.org/feed")

    def test_streamed_entries_and_atomic_invalid_tail(self):
        import json
        raw=b'<rss><channel><title>Feed</title>'+b''.join(b'<item><title>Entry</title><guid>'+str(i).encode()+b'</guid></item>' for i in range(300))+b'</channel></rss>'
        with tempfile.TemporaryFile() as f:
            self.assertEqual(rss.spool_entries(raw,"https://example.org/feed",f),"Feed")
            entries=[tuple(json.loads(line)) for line in f]
        self.assertEqual(len(entries),250)
        self.assertEqual(entries,rss.parse(raw,"https://example.org/feed")[1])
        fid=self.feed();self.fetch_feed(fid)
        before=rss.action("query",{})["items"]
        with patch.object(rss,"fetch",return_value=(raw+b"<unclosed","https://example.org/feed",{"url":"https://example.org/feed","etag":"invalid","modified":None})):
            self.assertIn("error",rss.refresh(fid))
        self.assertEqual(rss.action("query",{})["items"],before)
        with rss.db() as c:self.assertEqual(c.execute("SELECT etag FROM reader_validators WHERE feed_id=?",(fid["id"],)).fetchone()[0],"abc")

    def test_streamed_xml_encoding_and_rdf_channel_order(self):
        import json
        for encoding in ("utf-8","utf-16","utf-16-be","utf-16-le"):
            with self.assertRaises(ValueError):
                rss.parse('<!DOCTYPE rss [<!ENTITY x "test">]><rss><channel><title>&x;</title></channel></rss>'.encode(encoding),"https://example.org/feed")
            self.assertEqual(rss.parse('<rss><channel><title>Café</title></channel></rss>'.encode(encoding),"https://example.org/feed")[0],"Café")
        raw=b"""<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xml:base="https://example.org/"><item><title>Before channel</title><guid>before</guid><description><![CDATA[<img src="pic.png"/>]]></description></item><channel xml:base="articles/"><title>RDF feed</title></channel><channel><title>Ignored</title></channel></rdf:RDF>"""
        title,items=rss.parse(raw,"https://example.org/feed")
        self.assertEqual(title,"RDF feed")
        self.assertEqual(len(items),1)
        self.assertEqual(json.loads(items[0][-1])[0]["url"],"https://example.org/articles/pic.png")

    def test_nested_media_description(self):
        raw=b"""<feed xmlns="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/"><title>Video feed</title><entry><id>one</id><title>Video</title><link href="https://www.youtube.com/watch?v=abcdefghijk"/><media:group><media:description>Video description</media:description><media:thumbnail url="https://example.org/thumb.jpg"/></media:group></entry></feed>"""
        _,items=rss.parse(raw,"https://example.org/feed")
        self.assertEqual(items[0][3],"Video description")
        self.assertEqual(items[0][6],"Video description")
        self.assertEqual(items[0][7],1)

    def test_atom_xhtml_and_full_article_media(self):
        raw=b"""<feed xmlns="http://www.w3.org/2005/Atom" xml:base="https://example.org/"><title>Atom</title><entry><id>one</id><title>Atom media</title><link href="https://example.org/post"/><content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>Before</p><img src="/photo.png"/><p>After</p></div></content><link rel="enclosure" href="episode.ogg" type="audio/ogg"/></entry></feed>"""
        fid=self.feed()
        with patch.object(rss,"fetch",return_value=(raw,"https://example.org/atom",{"url":"https://example.org/atom","etag":None,"modified":None})):
            self.assertEqual(rss.refresh(fid)["new"],1)
        item=rss.action("query",{})["items"][0]
        a=rss.action("article",{"id":item["id"]})
        self.assertEqual([b["kind"] for b in a["blocks"]],["text","image","text","audio"])
        self.assertEqual(a["blocks"][-1]["url"],"https://example.org/episode.ogg")
        page=b"""<html><nav><img src="/banner.png"></nav><main><article><p>First paragraph of the article includes enough words to be safely distinguished from the navigation.</p><img src="/extra.png"><p>Second paragraph of the public article contains additional readable supporting details about the main topic.</p><video src="/film.mp4"></video></article></main></html>"""
        with patch.object(rss,"fetch",return_value=(page,"https://example.org/post")):
            a=rss.action("extract",{"id":item["id"]})
        self.assertEqual([b["kind"] for b in a["blocks"]],["text","image","text","video","image","audio"])
        self.assertNotIn("banner.png",str(a["blocks"]))
        self.assertTrue(a["extracted"])

    def test_extract_images_and_backup(self):
        self.fetch_feed(self.feed())
        i=rss.action("query",{"q":"quantum"})["items"][0]
        with patch.object(rss,"fetch",return_value=(ARTICLE,i["url"])):
            result=rss.action("extract",{"id":i["id"]})
        self.assertTrue(result["extracted"])
        self.assertNotIn("navigation text",result["content"])
        self.assertEqual(rss.action("query",{"q":"supporting details"})["total"],1)
        image=Image.new("RGB",(1800,1200),"red");buf=io.BytesIO();image.save(buf,"PNG")
        with patch.object(rss,"fetch",return_value=(buf.getvalue(),"https://example.org/a.jpg")):
            raw,kind=rss.get_image(i["id"])
        self.assertEqual(kind,rss.image_kind(raw))
        from PIL import features
        with patch.object(features,"check",return_value=False):
            jpeg=advanced.compressed_image(buf.getvalue())
            self.assertEqual(rss.image_kind(jpeg),"image/jpeg")
            with Image.open(io.BytesIO(jpeg)) as im:self.assertLessEqual(im.width,960)
            alpha=io.BytesIO();Image.new("RGBA",(64,64),(255,0,0,128)).save(alpha,"PNG")
            self.assertEqual(rss.image_kind(advanced.compressed_image(alpha.getvalue(),True)),"image/png")
            with patch.object(rss,"fetch",return_value=(buf.getvalue(),"https://example.org/fallback.jpg")):
                raw,kind=rss.cached_picture("https://example.org/fallback.jpg")
                self.assertEqual(kind,"image/jpeg")
                self.assertEqual(rss.cached_picture("https://example.org/fallback.jpg")[1],"image/jpeg")
            # Android's network response can be WebP despite a .jpg URL.
            with patch.object(rss,"native_thumbnail",return_value=jpeg) as decoder,patch.object(rss,"fetch",return_value=(b"RIFF\x00\x00\x00\x00WEBPfixture","https://example.org/negotiated.jpg")):
                self.assertEqual(rss.cached_picture("https://example.org/negotiated.jpg")[1],"image/jpeg")
                decoder.assert_called_once_with(b"RIFF\x00\x00\x00\x00WEBPfixture",False)
        with Image.open(io.BytesIO(raw)) as im:self.assertLessEqual(im.width,960)
        tiny=io.BytesIO();Image.new("RGB",(1,1)).save(tiny,"PNG")
        with self.assertRaises(ValueError):advanced.compressed_image(tiny.getvalue())
        self.assertFalse(advanced.image_url_ok("https://example.org/tracking-pixel.gif"))
        rss.action("preferences",{"images":0})
        with self.assertRaises(ValueError):rss.get_image(i["id"])
        rss.action("bookmark",{"id":i["id"]})
        backup=rss.action("backup",{})
        rss.action("preferences",{"images":1})
        self.assertEqual(rss.action("restore",backup)["articles"],2)
        self.assertEqual(rss.state()["preferences"]["images"],0)
        self.assertEqual(rss.action("query",{"bookmarked":True})["total"],1)
        self.assertEqual(rss.action("query",{"q":"supporting details"})["total"],1)
    def test_background_deadlines_match_ui(self):
        first=self.feed()
        self.fetch_feed(first)
        self.feed("empty")
        failed=self.feed("failed")
        with patch.object(rss,"fetch",side_effect=ValueError("test failure")):
            rss.refresh(failed)
        for adaptive in (False,True):
            rss.action("preferences",{"background":15,"adaptive":int(adaptive)})
            with rss.db() as c:
                cfg=rss.features.preferences(c)
                expected={f["id"]:f["next_background"] for f in rss.feed_state(c)}
                with patch.object(rss,"publication_gap",wraps=rss.publication_gap) as gaps:
                    self.assertEqual(dict(rss.background_deadlines(c,cfg)),expected)
                    self.assertEqual(gaps.call_count,3 if adaptive else 0)

    def test_background_gates(self):
        from apps.device import backend as monitor
        cfg={"wifi_only":1,"charging_only":1}
        with patch.object(monitor,"route_info",return_value={"transport":"Mobile data"}):self.assertFalse(rss.background_allowed(cfg))
        with patch.object(monitor,"route_info",return_value={"transport":"Wi-Fi"}),patch.object(monitor,"cached_android",return_value={"status":"CHARGING","plugged":"PLUGGED_USB"}):self.assertTrue(rss.background_allowed(cfg))
        with patch.object(monitor,"route_info",return_value={"transport":"Wi-Fi"}),patch.object(monitor,"cached_android",return_value=None):self.assertFalse(rss.background_allowed(cfg))
    def test_discovery_fallback(self):
        def response(url,**kwargs):
            if url.endswith("/feed"):return FEED,url
            return b"<html><head><title>Example</title></head></html>",url
        with patch.object(rss,"fetch",side_effect=response):
            self.assertEqual(rss.discover({"url":"https://example.org"})["feeds"][0]["url"],"https://example.org/feed")
    def test_age_retention_read_unread_bookmarked(self):
        import time
        fid=self.feed()["id"]
        now=int(time.time())
        with rss.db() as c:
            for n,age,read,saved in [("old read",10,1,0),("old unread",10,0,0),("old saved",10,0,1),("recent read",1,1,0),("recent unread",1,0,0)]:
                cur=c.execute("INSERT INTO items(feed_id,guid,title,url,summary,published,added,read) VALUES(?,?,?,?,?,?,?,?)",(fid,n,n,"https://example.org/"+n.replace(" ","-"),"",now-age*86400,now,read))
                if saved:c.execute("INSERT INTO reader_bookmarks(item_id,saved) VALUES(?,?)",(cur.lastrowid,now))
        rss.action("preferences",{"days":7})
        with rss.db() as c:
            rss.prune(c,fid)
            self.assertEqual({r[0] for r in c.execute("SELECT title FROM items")},{"old saved","recent read","recent unread"})
    def test_retention_preserves_bookmarks(self):
        self.fetch_feed(self.feed())
        i=rss.action("query",{"q":"quantum"})["items"][0]
        rss.action("bookmark",{"id":i["id"]})
        rss.action("preferences",{"days":7})
        with rss.db() as c:
            c.execute("UPDATE items SET added=1")
            rss.prune(c,1)
        self.assertEqual(rss.action("query",{})["total"],1)

if __name__=="__main__":unittest.main()
