"""Read-only board smoke test. Pass --capture with the real local service running."""
import argparse
from pathlib import Path
import sys
import threading
from unittest.mock import patch
from http.server import ThreadingHTTPServer
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import backend_status as board

def contract():
    fake={'app':'rail33','ai':True,'deepseek':{'configured':True,'key':'must_not_render'},
          'mail':{'enabled':False,'email':'private@example.invalid'}}
    with patch.object(board,'probe',return_value=('200',0.5,fake)):
        data=board.board(18836).decode()
        assert 'must_not_render' not in data and 'private@example.invalid' not in data
        assert '5 / 5 正常' in data and '未启用' in data and 'Qwen · 就绪' in data
    with patch.object(board,'probe',return_value=('离线',0,{})):
        assert '0 / 5 正常' in board.board(18836).decode()
    print('PASS: health checks only; no private fields, errors represented')

def capture():
    from playwright.sync_api import sync_playwright
    with ThreadingHTTPServer(('127.0.0.1',0),board.StatusHandler) as httpd:
        httpd.target_port=18836
        worker=threading.Thread(target=httpd.serve_forever,daemon=True)
        worker.start()
        try:
            with sync_playwright() as p:
                b=p.chromium.launch(channel='chrome')
                t=b.new_page(viewport={'width':1366,'height':854})
                t.goto(f'http://127.0.0.1:{httpd.server_port}/')
                assert '5 / 5 正常' in t.locator('aside').inner_text()
                assert t.locator('tbody tr').count()==5
                assert t.evaluate('document.documentElement.scrollWidth <= innerWidth')
                t.screenshot(path=board.ROOT/'交付资料'/'截图'/'06-后台运行面板.png',full_page=True)
                b.close()
                print('PASS: live local backend 5/5; captured read-only panel')
        finally:
            httpd.shutdown()
            worker.join()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--capture',action='store_true')
    args=parser.parse_args()
    contract()
    if args.capture:
        capture()
