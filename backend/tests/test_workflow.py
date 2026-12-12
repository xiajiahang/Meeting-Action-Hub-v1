import os
import tempfile
from datetime import date
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient
from backend.analysis import resolve_date
from backend.demo import example
from sqlalchemy import create_engine
from backend import main

class WorkflowTests(TestCase):
    def test_relative_dates(self):
        monday = date(2026, 11, 23)
        self.assertEqual(resolve_date("下周一", monday), date(2026, 11, 30))
        self.assertEqual(resolve_date("12 月 18 日", monday), date(2026, 12, 18))
        self.assertIsNone(resolve_date("本周内", monday))
        self.assertIsNone(resolve_date("周五", None))

    def test_import_analyze_edit_and_export(self):
        prefix = "/api/v1"
        with tempfile.TemporaryDirectory() as temp:
            engine = create_engine("sqlite:///" + str(Path(temp) / "test.sqlite3"))
            self.addCleanup(engine.dispose)
            with patch.dict(os.environ, MEETING_SEED_DEMO="1"), patch.object(main, "engine", engine), TestClient(main.app) as client:
                imported = client.post(prefix + "/parse/file", files={
                    "file": (main.SAMPLE.name, main.SAMPLE.read_bytes()),
                })
                self.assertEqual(imported.status_code, 200)
                self.assertEqual([len(x["utterances"]) for x in imported.json()], [27, 28, 28])
                transcript = "[00:10] 李伟：我周四前完成发布说明。"
                parsed = client.post(prefix + "/parse/text", json={"text": transcript}).json()
                for extension in ("txt", "md"):
                    uploaded = client.post(prefix + "/parse/file", files={
                        "file": ("input." + extension, transcript.encode()),
                    })
                    self.assertEqual(uploaded.status_code, 200)
                    self.assertEqual(uploaded.json()[0]["utterances"], parsed)
                self.assertEqual((parsed[0]["speaker"], parsed[0]["timestamp"]), ("李伟", "00:10"))
                duplicate = client.post(prefix + "/meetings", json=imported.json()[0]).json()
                self.assertEqual(duplicate["id"], "M01")
                self.assertTrue(duplicate["duplicate"])
                self.assertEqual(len(client.get(prefix + "/meetings").json()), 3)
                created = client.post(prefix + "/meetings", json={**imported.json()[0], "title": "另一场产品评审"})
                self.assertEqual(created.status_code, 201)
                resource = prefix + "/meetings/" + created.json()["id"]
                with patch.dict(os.environ, MEETING_MODEL="test"):
                    invalid = example("M01")
                    invalid.tasks[0].sources = [999]
                    with patch.object(main, "analyze", return_value=invalid):
                        self.assertEqual(client.post(resource + "/analyze").status_code, 502)
                        self.assertIsNone(client.get(resource).json()["result"])
                    with patch.object(main, "analyze", return_value=example("M01")):
                        result = client.post(resource + "/analyze").json()["result"]
                self.assertEqual(result["tasks"][0]["owner"], "王芳")
                self.assertEqual(result["tasks"][0]["due"], "2026-11-25")
                self.assertEqual(result["tasks"][3]["status"], "待确认")

                edited = client.patch(resource + "/tasks/4", json={
                    "text": "安排埋点", "owner": "张敏", "due": "2026-11-27", "status": "待开始",
                })
                self.assertEqual(edited.status_code, 200)
                self.assertEqual(edited.json()["result"]["tasks"][3]["risks"], [])
                content = client.get(resource + "/export").text
                self.assertIn("新用户试用期为 7 天", content)
                self.assertIn("01:05 张敏", content)
                self.assertIn("安排埋点", content)
                self.assertIn("## 已达成决策", content)
                self.assertIn("## 仍在讨论 / 提议", content)
