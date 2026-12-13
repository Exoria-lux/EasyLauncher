import runpy
import json
from unittest.mock import patch
import unittest
from datetime import date
from pathlib import Path
update = runpy.run_path(str(Path(__file__).resolve().parents[1]/'.github/scripts/traffic.py'))['update']


class Traffic(unittest.TestCase):
    def test_restore_only_successful_main_from_same_repo(self):
        import io
        from zipfile import ZipFile
        buf = io.BytesIO()
        data = {"downloads":{"2026-12-12":5}}
        with ZipFile(buf, "w") as archive:
            archive.writestr("history.json", json.dumps(data))
        run = dict(id=1, head_branch="main", conclusion="success", updated_at="2026-12-12",
                   head_repository={"full_name":"a/b"}, event="push", path=".github/workflows/traffic.yml", run_attempt=2)
        def get(path):
            if path.startswith("workflows/"):
                return json.dumps({"workflow_runs":[run, dict(run,id=2,event="pull_request"),
                    dict(run,id=3,head_branch="dev"), dict(run,id=4,head_repository={"full_name":"fork/b"})]})
            if path.startswith("runs/1/"):
                return json.dumps({"artifacts":[dict(name="traffic-history-2",expired=False,id=3,size_in_bytes=500)]})
            self.assertEqual(path,"artifacts/3/zip")
            return buf.getvalue()
        with patch.dict("os.environ",GITHUB_REPOSITORY="a/b"):
            restore = update.__globals__["previous"]
            self.assertEqual(restore(get),data)
            self.assertEqual(restore(lambda _: '{"workflow_runs":[]}'),{})
            with self.assertRaises(RuntimeError):
                restore(lambda _: self.fail_restore())

    def fail_restore(self):
        raise RuntimeError("API unavailable")

    def test_summary_and_artifact(self):
        import os
        from tempfile import TemporaryDirectory
        old = Path.cwd()
        with TemporaryDirectory() as folder, patch.dict("os.environ",GITHUB_STEP_SUMMARY="summary"):
            try:
                os.chdir(folder)
                Path("created").write_text("2025-01-01")
                Path("releases.json").write_text("[[]]")
                with patch.dict(update.__globals__,previous=lambda:{"downloads":{"2025-01-01":0}}):
                    update.__globals__["main"]()
                self.assertIn("累计下载 0 次",Path("summary").read_text())
                self.assertNotIn("未找到可接续",Path("summary").read_text())
                self.assertIn("2025-01-01",json.loads(Path("report/history.json").read_text())["downloads"])
            finally:
                os.chdir(old)

    def test_rollup(self):
        data = {}
        today = date(2026, 12, 12)
        assets = [{'id':1, 'name':'EasyLauncher-1.4.1-update-v1.4.4.zip','download_count':5},
                  {'id':2, 'name':'source.zip','download_count':30}]
        snap = {m:{'count':7,'uniques':3,m:[{'timestamp':str(today),'count':7,'uniques':3}]} for m in ['clones','views']}
        for _ in range(2):
            update(data, [{'assets':assets}], today, date(2026,12,10), snap)
        self.assertEqual(len(data['clones']),3)
        self.assertEqual(sum(data['assets'].values()),5)
        assets[0]['id']=3
        result=update(data,[{'assets':assets}],date(2026,12,13),today,None)
        self.assertIn('累计克隆 7 次，浏览 7 次',result['README.md'])
        self.assertIn('10 次',result['README.md'])
        self.assertIn('始于 2026-12-12',result['README.md'])
        self.assertNotIn('v1.4.4',result['README.md'])
        self.assertNotIn('2026-12-13',data['clones'])
        self.assertEqual(data['clones'][str(today)],[7,3])


    def test_chart_without_traffic_does_not_invent_zero_counts(self):
        from xml.etree import ElementTree
        today = date(2026, 12, 12)
        data = {}
        assets = [{"id": 1, "name": "EasyLauncher-1.4.1-update-v1.4.4.zip", "download_count": 12}]
        report = update(data, [{"assets": assets}], today, today, None)
        chart = report["traffic.svg"]
        ElementTree.fromstring(chart)
        self.assertIn("尚未采集克隆和浏览数据", chart)
        self.assertIn(">12<", chart)
        self.assertNotIn("clones", data)
        self.assertNotIn("views", data)
        self.assertNotIn("clones.csv", report)
        self.assertNotIn("views.csv", report)

    def test_chart_keeps_last_successful_traffic_when_read_fails(self):
        from xml.etree import ElementTree
        today = date(2026, 12, 12)
        data = {}
        snapshots = {m: {"count": 7, "uniques": 3, m: [
            {"timestamp": str(today), "count": 7, "uniques": 3}
        ]} for m in ("clones", "views")}
        update(data, [], today, today, snapshots)
        report = update(data, [], date(2026, 12, 13), today, None)
        chart = report["traffic.svg"]
        ElementTree.fromstring(chart)
        self.assertIn("流量数据截至 2026-12-12 UTC", chart)
        self.assertIn("报告更新 2026-12-13 UTC", chart)
        self.assertIn("累计克隆 7 次，浏览 7 次", report["README.md"])
        self.assertNotIn("2026-12-13", data["clones"])

    def test_restore_from_published_branch_after_artifact_expiry(self):
        import os
        from tempfile import TemporaryDirectory
        old = Path.cwd()
        data = {"downloads": {"2026-12-12": 12}, "assets": {"1": 12}}
        with TemporaryDirectory() as folder, patch.dict("os.environ", GITHUB_REPOSITORY="a/b"):
            try:
                os.chdir(folder)
                Path("published-history.json").write_text(json.dumps(data), encoding="utf-8")
                restore = update.__globals__["previous"]
                self.assertEqual(restore(lambda _: '{"workflow_runs":[]}'), data)
                Path("published-history.json").write_text("{}", encoding="utf-8")
                with self.assertRaises(ValueError):
                    restore(lambda _: '{"workflow_runs":[]}')
            finally:
                os.chdir(old)


    def test_compact_chart_uses_completed_days_and_preserves_gaps(self):
        from xml.etree import ElementTree
        from datetime import timedelta
        today = date(2026, 12, 12)
        chart_fn = update.__globals__["traffic_chart"]
        rows = {today - timedelta(days=4): [10, 2],
                today - timedelta(days=3): [20, 3],
                today - timedelta(days=1): [30, 4],
                today: [999, 5]}
        chart = chart_fn(rows, rows, 16, today, str(today))
        root = ElementTree.fromstring(chart)
        self.assertEqual(root.attrib["viewBox"], "0 0 824 196")
        self.assertIn("1,059", chart)
        self.assertIn(">16<", chart)
        self.assertIn("prefers-color-scheme:dark", chart)
        ns = {"s": "http://www.w3.org/2000/svg"}
        # Two contiguous segments (days -4..-3) per series; the gap at day -2
        # isolates day -1 as a standalone terminal point, and today's provisional
        # count does not affect the sparkline peak (y = 86.00).
        segments = [p for p in root.findall(".//s:path", ns)
                    if p.attrib.get("stroke-width") == "2"]
        self.assertEqual(len(segments), 2)
        self.assertTrue(any(c.attrib["cy"] == "86.00" and c.attrib["r"] == "3" for c in root.findall(".//s:circle", ns)))


if __name__=='__main__':
    unittest.main()
