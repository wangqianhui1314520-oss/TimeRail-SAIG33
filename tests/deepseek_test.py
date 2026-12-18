"""Synthetic data only. Exercise app and HTTP boundaries without calling a real model."""
import http.client
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
from unittest.mock import patch
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import deepseek_api as api
from server import Interview, create_server

TEXT = ["在江边等最后一班轮渡。", "只听见两声汽笛。", "不要忘记那条小路。"]
DRAFT = "在江边等最后一班轮渡，只听见两声汽笛。\n不要忘记那条小路。"
KEY = "sk-" + "test_" * 6
ENV = {"DEEPSEEK_API_KEY":KEY, "CAPSULE_MAIL_KEY":""}


def fake(key, payload):
    assert key == KEY
    assert payload['model']=='deepseek-flash' and payload['response_format']=={'type':'json_object'}
    assert payload['thinking']=={'type':'disabled'}
    assert 'tools' not in payload
    data = json.loads(payload["messages"][1]["content"])
    assert set(data) == {"answers"}
    answers = data["answers"]
    o = dict(question=["那一刻还有什么声音？","想请十年后的自己再去哪里？",""][len(answers)-1],
             art="river",focus=0) if payload["max_tokens"]<500 else dict(body=DRAFT)
    return {"choices":[{"finish_reason":"stop","message":{"content":json.dumps(o)}}]}


class Cases(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        env = patch.dict(os.environ, ENV)
        env.start()
        self.addCleanup(env.stop)
        p = patch.object(api, "_request", side_effect=fake)
        self.calls=p.start()
        self.addCleanup(p.stop)
        self.s=create_server(0,self.temp.name,Interview(False))
        self.addCleanup(self.s.server_close)
        thread=threading.Thread(target=self.s.serve_forever,args=(.05,),daemon=True)
        thread.start()
        self.addCleanup(self.s.shutdown)
        self.origin=f'http://127.0.0.1:{self.s.server_port}'

    def request(self, packet=None, code=200, path='/api/interview', origin=None):
        c=http.client.HTTPConnection('127.0.0.1',self.s.server_port,timeout=3)
        try:
            hdr={'Content-Type':'application/json'}
            if origin!='omit':
                hdr['Origin']=origin or self.origin
            c.request('POST' if packet else 'GET',path,json.dumps(packet) if packet else None,hdr)
            r=c.getresponse()
            body=r.read()
            self.assertEqual(r.status,code)
            self.assertNotIn(KEY.encode(),body)
            return json.loads(body)
        finally:
            c.close()

    def args(self, n=1):
        return dict(answers=TEXT[:n],provider='deepseek',cloudConsent=True)

    def test_gate(self):
        data=self.request(path='/api/status')
        self.assertEqual(data['deepseek']['model'],'deepseek-flash')
        self.assertTrue(data['deepseek']['configured'])
        self.assertEqual(self.request({'answers':TEXT})['provider'],'fixed')
        for v in (False,None,1,"true"):
            self.request({**self.args(),"cloudConsent":v},403)
        self.request(self.args(),403,origin="omit")
        self.request(self.args(),403,origin="https://example.invalid")
        self.request({**self.args(),'email':'x@example.invalid'},400)
        self.request({**self.args(),'answers':['😀'*91]},400)
        self.request(self.args(),400,path='/api/polish')
        self.request({**self.args(),'answers':[KEY]})
        self.s.cloud.enabled=False
        self.request(self.args(),403)
        self.calls.assert_not_called()
        with create_server(0,self.temp.name,Interview(False),'https://example.invalid') as public:
            self.assertFalse(public.cloud.status()['enabled'])

    def test_cloud(self):
        for n in (1,2,3):
            result=self.request(self.args(n))
            self.assertEqual(result['provider'],'deepseek')
            self.assertEqual(result['model'],api.MODEL)
            self.assertEqual(bool(result['question']),n<3)
            self.assertEqual(json.loads(self.calls.call_args.args[1]['messages'][1]['content']),{'answers':TEXT[:n]})
        self.assertEqual(self.request(self.args(3),path='/api/polish')['body'],DRAFT)
        self.assertFalse(list(Path(self.temp.name).iterdir()))

    def test_unavailable(self):
        self.calls.side_effect=api.CloudError("网络故障")
        r=self.request(self.args())
        self.assertEqual(r['provider'],'fixed')
        self.assertFalse(r['ai'])
        self.assertEqual(r['cloudError'],"网络故障")
        self.request(self.args(3),503,path='/api/polish')
        self.calls.side_effect=None
        for content in ("", "{}", '{"focus":0,"art":"bad","question":"好？"}',
                        '{"focus":0,"art":"river","question":"取信码是什么？"}'):
            self.calls.return_value={"choices":[{"finish_reason":"stop","message":{"content":content}}]}
            self.assertFalse(self.request(self.args())['ai'])

    def test_rate_limit(self):
        for _ in range(18):
            self.s.cloud.reply(TEXT)
        with self.assertRaises(api.CloudError):
            self.s.cloud.reply(TEXT)
        self.assertEqual(self.calls.call_count,18)

    def test_dpapi(self):
        if os.name!='nt':
            self.skipTest('Windows only')
        with patch.dict(os.environ,{'DEEPSEEK_API_KEY':'','LOCALAPPDATA':self.temp.name}):
            api._save_key(KEY)
            self.assertNotIn(KEY.encode(),api._key_path().read_bytes())
            self.assertEqual(api._read_key(),KEY)
            api._key_path().write_bytes(b'corrupt')
            self.assertFalse(api._read_key())


if __name__=='__main__':
    unittest.main(verbosity=2)
