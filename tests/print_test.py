"""Playwright + Poppler QA for the local-only A4 stationery; only fictional fixture data."""
from contextlib import contextmanager
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
from pypdf import PdfReader
import base64, io, subprocess, sys, shutil

ROOT=Path(__file__).resolve().parents[1]
SAMPLE=ROOT/'交付资料'/'时光列车-示例信.pdf'
DATA=dict(body='今天下班，我绕远路去江边坐了十分钟。\n汽笛响了两声，轮渡把夕阳切成了两半。\n十年后的你，还会为一场日落绕远路吗？',art='river',date='2026.12.18',year=2036)
class Demo(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_GET(self):
        if self.path=='/':
            b=b'<!doctype html><meta charset=utf-8><script src="/letter.js"></script>'
            kind='text/html'
        elif self.path in ('/letter.js','/art/river.svg','/art/field.svg','/art/night.svg'):
            b=(ROOT/'web'/self.path[1:]).read_bytes()
            kind='application/javascript' if self.path.endswith('js') else 'image/svg+xml'
        else:return self.send_error(404)
        self.send_response(200)
        self.send_header('Content-Type',kind)
        self.send_header('Content-Length',str(len(b)))
        self.send_header('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'")
        self.end_headers()
        self.wfile.write(b)

@contextmanager
def server():
    with ThreadingHTTPServer(('127.0.0.1',0),Demo) as srv:
        thread=Thread(target=srv.serve_forever,daemon=True)
        thread.start()
        try:yield f'http://127.0.0.1:{srv.server_port}/'
        finally:
            srv.shutdown()
            thread.join()

def get(tab,data,fmt):
    with tab.expect_download() as ev:
        tab.evaluate("""async ([data,ext]) => {
           const blob=await window.Letter[ext](data);
           window.Letter.download(blob,'stationery.'+ext);
        }""",[data,fmt])
    obj=ev.value
    assert obj.suggested_filename=='stationery.'+fmt
    return Path(obj.path()).read_bytes()

def check(tab,num,data):
    txt=get(tab,data,'txt')
    value=txt.decode('utf-8-sig').replace('\r\n','\n')
    assert value=='致 2036 年的我：\n\n'+data['body']+'\n\n—— 十年前的我\n2026 年 12 月 18 日\n'
    raw=get(tab,data,'pdf')
    reader=PdfReader(io.BytesIO(raw),strict=True)
    text=''.join(''.join(p.extract_text().split()) for p in reader.pages)
    assert ''.join(data['body'].split()) in text.replace('致2036年的我（续）',''), (num,text[:220])
    assert text.endswith('——十年前的我2026年12月18日')
    assert len(reader.pages)==(1 if num==0 else 2)
    for p in reader.pages:
        assert 595.2<float(p.mediabox.width)<595.4 and 841.8<float(p.mediabox.height)<842
        im=p['/Resources']['/XObject']['/Photo']
        assert (im['/Width'],im['/Height'])==(2480,3508)
    if shutil.which('pdftoppm'):
        for j in range(1,len(reader.pages)+1):
            img=subprocess.run(['pdftoppm','-f',str(j),'-l',str(j),'-png','-scale-to','1050','-singlefile','-'],input=raw,capture_output=True,check=True)
            assert img.stdout.startswith(b'\x89PNG') and not img.stderr,img.stderr
            if '--inspect='+str(num) in sys.argv:
                print('PAGE',num,j,base64.b64encode(img.stdout).decode('ascii'))
    print(f'PASS {data["art"]} | {len(reader.pages)} A4 page(s) | 300dpi | {len(raw)} PDF bytes | {len(txt)} TXT bytes')
    return raw


def label_check(tab,n,letter,fields,expected_date):
    with tab.expect_download() as ev:
        tab.evaluate("""async ([l,f])=>{
          Object.defineProperty(l,'body',{get(){throw new Error('label read a letter body')}});
          const blob=await window.Letter.label(l,f);
          if(blob.type!=='application/pdf')throw new Error('wrong MIME');
          window.Letter.download(blob,'envelope.pdf');
        }""",[letter,fields])
    raw=Path(ev.value.path()).read_bytes()
    doc=PdfReader(io.BytesIO(raw),strict=True)
    assert len(doc.pages)==1
    p=doc.pages[0]
    assert 595.2<float(p.mediabox.width)<595.4 and 841.8<float(p.mediabox.height)<842
    text=''.join(p.extract_text().split())
    assert all(x in text for x in [expected_date,'收件地址','寄件地址','封口条','这不是快递面单'])
    assert '汽笛' not in text and '轮渡' not in text
    assert all(''.join(v.split()) in text for v in fields.values())
    if shutil.which('pdftoppm'):
        img=subprocess.run(['pdftoppm','-png','-scale-to','1190','-singlefile','-'],input=raw,capture_output=True,check=True)
        assert img.stdout.startswith(b'\x89PNG') and not img.stderr,img.stderr
        if '--inspect='+str(n) in sys.argv:print('PAGE',n,1,base64.b64encode(img.stdout).decode('ascii'))
    if n==3 and '--sample' in sys.argv:(SAMPLE.parent/'时光列车-信封贴与封条.pdf').write_bytes(raw)
    print(f'PASS label {n} | one A4 page | {len(raw)} bytes | address only, no letter body')

def labels(tab):
    label_check(tab,3,DATA,{},'2036.12.18')
    label_check(tab,4,DATA,dict(name='小禾（虚构）',address='星云市时光区十年路晴空里一号站台三号信箱',zip='000001'),'2036.12.18')
    label_check(tab,5,dict(DATA,date='2028.02.29',year=2038),dict(name='甲乙'*11,address='虚构地址'*20,zip='999999'),'2038.02.28')
    result=tab.evaluate("""async l=> {
      const bad=[{name:'甲'.repeat(23)},{address:'乙'.repeat(81)},{zip:'999'},{zip:'12345A'}];
      return Promise.all(bad.map(f=>window.Letter.label(l,f).then(()=>false,()=>true)));
    }""",DATA)
    assert all(result)
    assert tab.evaluate('localStorage.length+sessionStorage.length')==0
    print('PASS label field bounds, no Web Storage writes')

def test():
    with server() as url,sync_playwright() as p:
        b=p.chromium.launch(channel='chrome')
        t=b.new_page()
        requests=[]
        t.on('request', lambda r:requests.append((r.method,r.url)))
        t.goto(url)
        sample=check(t,0,DATA)
        long=''.join(f'记忆 {i+1:02d}：这是一段虚构的往事，写给未来的我。\n' for i in range(23))
        check(t,1,dict(DATA,art='night',body=long+'末行。'))
        body=''.join(chr(i) for i in range(0x4e00,0x4e00+360))+'，今天的心情很好。'+('abc123'*54)
        check(t,2,dict(DATA,art='field',body=body))
        before=list(requests)
        labels(t)
        assert requests==before, 'label sent a network request'
        assert all(method=='GET' and link in {url + f for f in ['','letter.js','art/night.svg','art/river.svg','art/field.svg']} for method,link in requests),requests
        print('PASS only requested local JS and illustration files; no letter upload')
        b.close()
    if '--sample' in sys.argv:
        SAMPLE.parent.mkdir(exist_ok=True)
        SAMPLE.write_bytes(sample)
        assert SAMPLE.read_bytes()==sample

if __name__=='__main__':test()
