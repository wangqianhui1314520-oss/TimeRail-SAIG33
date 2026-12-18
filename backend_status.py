"""本机只读运行面板。仅探测应用的公开健康接口和固定静态资源，不访问用户信库。"""
import argparse
from datetime import datetime
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from time import perf_counter
import webbrowser

ROOT = Path(__file__).resolve().parent
TARGETS = (
    ('/api/status', '服务健康检查'),
    ('/', '江岸站入口'),
    ('/importer.js', '本地导入组件'),
    ('/letter.js', '信纸与 PDF 排版'),
    ('/platform.js', '取信、NFC 与投递组件'),
)


def probe(port, path):
    start = perf_counter()
    conn = HTTPConnection('127.0.0.1', port, timeout=1.3)
    try:
        conn.request('GET', path)
        resp = conn.getresponse()
        payload = resp.read(1_048_576)
        data = json.loads(payload) if path == '/api/status' and resp.status == 200 else {}
        if not isinstance(data, dict) or (path == '/api/status' and data.get('app') != 'rail33'):
            return '异常', 0, {}
        return str(resp.status), (perf_counter()-start)*1000, data
    except (ValueError, OSError, HTTPException):
        return '离线', 0, {}
    finally:
        conn.close()


def board(port):
    checks = [(path, label, *probe(port, path)) for path,label in TARGETS]
    status = checks[0][-1]
    total = sum(code=='200' for _,_,code,_,_ in checks)
    local = status.get('ai') is True
    ds = status.get('deepseek')
    mail = status.get('mail')
    cloud = isinstance(ds,dict) and ds.get('configured') is True
    smtp = isinstance(mail,dict) and mail.get('enabled') is True
    cards = [
        ('本地访谈', 'Qwen · 就绪' if local else '固定问题', local,
         '本地推理服务已加载' if local else '可使用内置引导语'),
        ('云端访谈', '已配置' if cloud else '未配置', cloud, 'DeepSeek · 需用户授权'),
        ('十年邮件', '已启用' if smtp else '未启用', smtp, 'SMTP · 独立预约服务')
    ]
    panels=''.join(f'<article><small>{label}</small><b class="{"ok" if good and status else "muted"}">{v if status else "未知"}</b><span>{tip}</span></article>' for label,v,good,tip in cards)
    rows=''.join(f'<tr><td>{label}</td><td><code>GET　{path}</code></td><td><i class="{"ok" if code=="200" else "muted"}">{code}</i></td><td>{ms:.1f} ms</td></tr>' for path,label,code,ms,_ in checks)
    page=(ROOT/'backend.html').read_text('utf8')
    for token,value in {
        'PANELS':panels,'ROWS':rows,'TOTAL':f'{total} / {len(checks)}','PORT':str(port),
        'NOW':datetime.now().strftime('%Y.%m.%d　%H:%M:%S'),
    }.items():
        page=page.replace('{{'+token+'}}',value)
    return page.encode('utf8')


class StatusHandler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_GET(self):
        if self.headers.get('Host') not in (f'127.0.0.1:{self.server.server_port}',f'localhost:{self.server.server_port}'):
            return self.send_error(403)
        if self.path=='/':
            body=board(self.server.target_port)
            kind='text/html; charset=utf-8'
        elif self.path=='/train.svg':
            body=(ROOT/'web/art/train.svg').read_bytes()
            kind='image/svg+xml'
        else:
            return self.send_error(404)
        self.send_response(200)
        self.send_header('Content-Type',kind)
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'")
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('--port',type=int,default=18839)
    cli.add_argument('--app-port',type=int,default=18836)
    cli.add_argument('--open',action='store_true')
    args=cli.parse_args()
    with ThreadingHTTPServer(('127.0.0.1',args.port),StatusHandler) as server:
        if server.server_port==args.app_port or not 1<=args.app_port<=65535:
            cli.error('请指定不同的面板和应用端口')
        server.target_port=args.app_port
        url=f'http://127.0.0.1:{server.server_port}/'
        print('后台状态面板',url,flush=True)
        if args.open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
