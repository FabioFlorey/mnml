import datetime as dt
from concurrent.futures import ThreadPoolExecutor
import pathlib
import tempfile
import unittest
import uuid
from apps.planner import backend, reminders

class Reminders(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.old=backend.DB
        backend.DB=pathlib.Path(self.temp.name)/"notes.sqlite3"
        self.nid=str(uuid.uuid4());self.bid=str(uuid.uuid4());self.now=1800000000
        self.block={"type":"reminder","id":self.bid,"title":"Test","description":"Details","due":self.now,"repeat":"once","minutes":60,"enabled":True}
    def tearDown(self):
        backend.DB=self.old;self.temp.cleanup()
    def save(self,**changes):
        self.block.update(changes)
        return backend.action("save",{"id":self.nid,"revision":0,"title":"Page","blocks":[self.block]})
    def tick(self,now):
        sent=[]
        with backend.db() as c:reminders.tick(c,now,sent.append,lambda *_:None)
        return sent
    def row(self):return backend.action("reminders",{})["reminders"][0]
    def test_complete_upcoming_occurrence_and_dismiss_delivery(self):
        self.save(repeat="custom",minutes=5)
        with backend.db() as c:
            reminders.control(c,self.nid,self.bid,"complete",self.now-60,occurrence=self.now)
            reminders.control(c,self.nid,self.bid,"complete",self.now-60,occurrence=self.now)
        self.assertEqual(self.row()["next_due"],self.now+300)
        self.assertFalse(self.tick(self.now))
        self.assertEqual(len(self.tick(self.now+300)),1)
        with backend.db() as c:reminders.control(c,self.nid,self.bid,"dismiss",self.now+301)
        self.assertEqual(self.row()["next_due"],self.now+600)

    def test_edit_and_reschedule_while_notification_is_being_sent(self):
        note=self.save()
        removed=[]
        def send(_):
            with ThreadPoolExecutor(1) as pool:
                saved=pool.submit(backend.action,"save",{**note,"blocks":[{**self.block,"due":self.now+3600}]})
                self.assertEqual(saved.result(timeout=3)["revision"],2)
        with backend.db() as c:reminders.tick(c,self.now,send,lambda *key:removed.append(key))
        self.assertEqual(self.row()["next_due"],self.now+3600)
        self.assertIsNone(self.row()["last_sent"])
        self.assertEqual(removed,[(self.nid,self.bid)])

    def test_once_and_snooze(self):
        self.save()
        self.assertFalse(self.tick(self.now-1))
        self.assertEqual(len(self.tick(self.now)),1)
        self.assertIsNone(self.row()["next_due"])
        self.assertFalse(self.tick(self.now+1))
        with backend.db() as c:reminders.control(c,self.nid,self.bid,"snooze",self.now+10)
        self.assertFalse(self.tick(self.now+609))
        self.assertEqual(len(self.tick(self.now+610)),1)
        self.assertFalse(self.tick(self.now+611))
        backup=backend.action("backup",{})
        backend.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertIsNone(self.row()["next_due"])
        self.assertFalse(self.tick(self.now+1000))
    def test_done_once_removes_only_reminder(self):
        note=self.save()
        # A mixed note is preserved when its reminder is completed.
        backend.action("save",{**note,"blocks":[{"type":"text","runs":[{"text":"Keep me","marks":[]}]},self.block]})
        with backend.db() as c:reminders.control(c,self.nid,self.bid,"complete",self.now-1,occurrence=self.now)
        saved=backend.action("get",{"id":self.nid})
        self.assertEqual(len(saved["blocks"]),1)
        self.assertEqual(saved["blocks"][0]["runs"][0]["text"],"Keep me")
        self.assertEqual(backend.action("reminders",{})["reminders"],[])
    def test_old_done_once_cleanup(self):
        self.save()
        with backend.db() as c:c.execute("UPDATE note_reminder_state SET next_due=NULL")
        self.tick(self.now)
        self.assertEqual(backend.action("reminders",{})["reminders"],[])
    def test_recurring_edit_delete(self):
        n=self.save(repeat="custom",minutes=5)
        self.assertEqual(len(self.tick(self.now+620)),1)
        self.assertEqual(self.row()["next_due"],self.now+900)
        self.assertFalse(self.tick(self.now+621))
        n=backend.action("save",{**n,"title":"Edited"})
        self.assertEqual(self.row()["next_due"],self.now+900)
        dup=backend.action("duplicate",{"id":self.nid,"newid":str(uuid.uuid4())})
        self.assertFalse(dup["blocks"][0]["enabled"])
        backend.action("delete",{"id":self.nid})
        self.assertFalse(self.tick(self.now+900))
    def test_monthly_anchor(self):
        start=int(dt.datetime(2027,1,31,9).timestamp())
        b={**self.block,"due":start,"repeat":"monthly"}
        feb=reminders.next_after(b,start)
        self.assertEqual(dt.datetime.fromtimestamp(feb).date(),dt.date(2027,2,28))
        self.assertEqual(dt.datetime.fromtimestamp(reminders.next_after(b,feb)).date(),dt.date(2027,3,31))
    def test_weekdays_and_count(self):
        monday=int(dt.datetime(2027,1,4,9).timestamp())
        self.save(due=monday,repeat="weekdays",weekdays=[0,2,4],end="count",count=3,lead=15)
        self.assertEqual(self.row()["next_due"],monday-900)
        self.assertFalse(self.tick(monday-901))
        self.assertEqual(len(self.tick(monday-900)),1)
        wed=int(dt.datetime(2027,1,6,9).timestamp())-900
        fri=int(dt.datetime(2027,1,8,9).timestamp())-900
        self.assertEqual(self.row()["next_due"],wed)
        self.assertEqual(len(self.tick(wed)),1)
        self.assertEqual(self.row()["next_due"],fri)
        self.assertEqual(len(self.tick(fri)),1)
        self.assertIsNone(self.row()["next_due"])
    def test_end_date_and_advance(self):
        start=int(dt.datetime(2027,1,4,9).timestamp())
        end=int(dt.datetime(2027,1,5,23,59).timestamp())
        self.save(due=start,repeat="daily",end="date",until=end,lead=30)
        self.assertEqual(len(self.tick(start-1800)),1)
        next_due=int(dt.datetime(2027,1,5,8,30).timestamp())
        self.assertEqual(self.row()["next_due"],next_due)
        self.assertEqual(len(self.tick(next_due)),1)
        self.assertIsNone(self.row()["next_due"])
        backup=backend.action("backup",{})
        backend.action("restore_backup",{"confirm":True,"backup":backup})
        self.assertIsNone(self.row()["next_due"])
    def test_selected_weekdays_skip_start(self):
        monday=int(dt.datetime(2027,1,4,9).timestamp())
        self.save(due=monday,repeat="weekdays",weekdays=[1],end="count",count=1)
        tuesday=int(dt.datetime(2027,1,5,9).timestamp())
        self.assertEqual(self.row()["next_due"],tuesday)
        self.assertFalse(self.tick(monday))
        self.assertEqual(len(self.tick(tuesday)),1)
        self.assertIsNone(self.row()["next_due"])
    def test_disabled_and_retry(self):
        n=self.save(enabled=False)
        self.assertFalse(self.tick(self.now))
        n=backend.action("save",{**n,"blocks":[{**self.block,"enabled":True}]})
        with backend.db() as c:
            def fail(_):raise RuntimeError("mock failure")
            reminders._reminder_log_times.clear()
            with self.assertLogs(level="WARNING") as logged:reminders.tick(c,self.now,fail,lambda *_:None)
            self.assertIn("RuntimeError",logged.output[0])
            self.assertNotIn("mock failure",logged.output[0])
        self.assertFalse(self.tick(self.now+59))
        self.assertEqual(len(self.tick(self.now+60)),1)
if __name__=="__main__":unittest.main()
