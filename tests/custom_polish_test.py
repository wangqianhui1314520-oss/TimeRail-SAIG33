"""Freeform-letter HTTP contract. Only loopback HTTP; the HTTPS transport is fake."""
import http.client
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import deepseek_api as api
from server import Interview, create_server

LETTER = "给十年后的我\r\n\r\n\t你还记得那条河吗？\n我没有忘记"
PACKET = dict(provider="deepseek", cloudConsent=True, source="custom", answers=[LETTER])
KEY = "sk-" + "fake_" * 6


class CustomPolish(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        env = patch.dict(os.environ, {"DEEPSEEK_API_KEY": KEY, "CAPSULE_MAIL_KEY": ""})
        env.start()
        self.addCleanup(env.stop)
        transport = patch.object(http.client, "HTTPSConnection")
        self.https = transport.start()
        self.addCleanup(transport.stop)
        self.response = self.https.return_value.getresponse.return_value
        self.response.status = 200
        self.srv = create_server(0, temp.name, Interview(False))
        self.addCleanup(self.srv.server_close)
        thread = threading.Thread(target=self.srv.serve_forever, args=(.05,), daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.srv.shutdown)

    def suggest(self, body, finish="stop"):
        choice = {"finish_reason": finish, "message": {"content": json.dumps({"body": body})}}
        self.response.read.return_value = json.dumps({"choices": [choice]}).encode()

    def post(self, packet=PACKET, status=200, path="/api/polish", origin=True):
        conn = http.client.HTTPConnection("127.0.0.1", self.srv.server_port, timeout=3)
        try:
            headers = {"Content-Type": "application/json"}
            if origin:
                headers["Origin"] = f"http://127.0.0.1:{self.srv.server_port}"
            conn.request("POST", path, json.dumps(packet), headers)
            response = conn.getresponse()
            raw = response.read()
            self.assertEqual(response.status, status)
            self.assertNotIn(KEY.encode(), raw)
            return json.loads(raw)
        finally:
            conn.close()

    def test_only_draft_sent(self):
        self.suggest(LETTER + "。")
        self.assertEqual(self.post(), {"body": LETTER + "。", "provider": "deepseek", "model": api.MODEL})
        self.https.assert_called_once_with(api.HOST, timeout=45)
        method, path, data, _ = self.https.return_value.request.call_args.args
        self.assertEqual((method, path), ("POST", "/chat/completions"))
        payload = json.loads(data)
        self.assertGreaterEqual(payload["max_tokens"], 2000)
        system, user = payload["messages"]
        self.assertEqual(json.loads(user["content"]), {"answers": [LETTER]})
        for word in ("标题", "问题", "段落", "否定", "不编造"):
            self.assertIn(word, system["content"])
        self.assertFalse(list(self.srv.vault.iterdir()))

    def test_explicit_source_consent_and_origin(self):
        for consent in (False, None, 1, "true"):
            self.post(dict(PACKET, cloudConsent=consent), 403)
        self.post({k: v for k, v in PACKET.items() if k != "cloudConsent"}, 403)
        self.post({k: v for k, v in PACKET.items() if k != "source"}, 400)
        for change in (dict(source="other"), dict(source=None), dict(provider="local"),
                       dict(email="x@example.invalid"), dict(answers=[LETTER] * 3)):
            self.post({**PACKET, **change}, 400)
        self.post(status=400, path="/api/interview")
        self.post(status=403, origin=False)
        self.srv.cloud.enabled = False
        self.post(status=403)
        self.https.assert_not_called()

    def test_utf16_and_control_boundaries(self):
        maximum = "字" * 1998 + "😀"
        invalid = ("", " \t\r\n", None, 1, maximum + "字", "开\x00关", "开\x0b关",
                   "开\x1f关", "开\x7f关", "开\x85关", "开\ud800关")
        for answers in (LETTER, [], [LETTER, LETTER], *([s] for s in invalid)):
            self.post(dict(PACKET, answers=answers), 400)
        self.post(dict(PACKET, answers=[KEY]), 503)
        self.https.assert_not_called()
        self.suggest(maximum)
        self.assertEqual(self.post(dict(PACKET, answers=[maximum]))["body"], maximum)
        for body in invalid + (KEY, "https://example.invalid", "<b>不要</b>"):
            self.suggest(body)
            self.assertNotIn("body", self.post(status=503))
        self.suggest("不完整", finish="length")
        self.post(status=503)


if __name__ == "__main__":
    unittest.main(verbosity=2)
