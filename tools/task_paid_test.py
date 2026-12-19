import json
import tempfile
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch
import cost_guard

class TaskPaidTests(unittest.TestCase):
    def test_real_scope_and_single_consumption(self):
        with tempfile.TemporaryDirectory() as tmp:
            home=Path(tmp)
            p=home/"Projects"/"test"
            p.mkdir(parents=True)
            ident=str(uuid.uuid4())
            brief="Modal ile render yap"
            (p/"job.json").write_text(json.dumps({"id":ident,"workspace":str(p),"brief":brief}))
            spec=p/"spec.json"
            spec.write_text("{}")
            sessions=home/".genstudio"/"sessions"
            sessions.mkdir(parents=True)
            session=sessions/("a"*64+".json")
            active={"turnMode":"work","paidProviders":["modal"],"production":{"id":ident,"workspace":str(p)},"request":{"text":brief}}
            with patch.object(cost_guard.Path,"home",return_value=home):
                self.assertFalse(cost_guard.consume_project_provider_grant(spec,"modal"))
                session.write_text(json.dumps({"state":{"active":{**active,"turnMode":"review"}}}))
                self.assertFalse(cost_guard.consume_project_provider_grant(spec,"modal"))
                session.write_text(json.dumps({"state":{"active":active}}))
                self.assertFalse(cost_guard.consume_project_provider_grant(spec,"gemini-api"))
                self.assertTrue(cost_guard.consume_project_provider_grant(spec,"modal"))
                self.assertFalse(cost_guard.consume_project_provider_grant(spec,"modal"))

if __name__=="__main__":
    unittest.main()
