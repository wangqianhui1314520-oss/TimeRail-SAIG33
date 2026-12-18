"""Temporary, fully local UI test; uses a private in-memory email sink, no production jobs."""
import os
import re
import time
import sys
import tempfile
import threading
import json
from pathlib import Path
from unittest.mock import patch
from playwright.sync_api import sync_playwright
from mail_test import Inbox,extract_otp
from delivery import Delivery,Fernet,future_time
from server import Interview,create_server,ROOT
from pypdf import PdfReader

OUT=ROOT/'交付资料'/'截图'
A=['我今天下班后，在江边等最后一班轮渡','汽笛响了两声，水面上有好多碎金子','不必成为谁，记得偶尔绕点远路就好']
def run(b,srv,mail,stamp,mobile):
    errors=[];replies=[];requests=[]
    base=f'http://127.0.0.1:{srv.server_port}'
    size=dict(width=390,height=844) if mobile else dict(width=1440,height=910)
    t=b.new_page(viewport=size)
    def listen(p):
        p.on('pageerror',lambda e: errors.append(str(e)))
        p.on('request',lambda r: requests.append(r))
        p.set_default_timeout(8000)
    listen(t)
    def snap(title,p=t):
        p.wait_for_timeout(350)
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),title
        p.screenshot(path=OUT/((('手机-' if mobile else '')+title)+'.png'), full_page=True)
    t.goto(base)
    t.wait_for_selector('#ai.active');snap('01-江岸站')
    t.click('#music');t.click('#music');t.click('#help');t.click('#cross')
    t.click('#motion');t.click('#motion')
    t.click('#start');start=time.monotonic()
    cards=lambda:len(list(srv.vault.glob('*.bin')))
    before=cards()
    for i,ans in enumerate(A):
        t.locator("#answer:enabled").wait_for()
        t.fill('#answer',ans)
        if i==1:
            t.wait_for_timeout(380)
            snap('02-水豚车长')
        with t.expect_response('**/api/interview') as resp:
            t.click('#send')
        replies.append(resp.value.json())
    t.wait_for_selector('#draft')
    assert all(r['ai'] for r in replies)
    assert t.input_value('#draft')=='\n'.join(a+'。' for a in A)
    t.check('#approve');t.fill('#draft','不想加班。')
    assert not t.is_checked('#approve') and t.is_disabled('#save')
    t.click('#reset')
    t.check('#approve');t.click('[data-art="night"]')
    assert not t.is_checked('#approve') and t.is_disabled('#save') and before==cards()
    t.click('[data-art="river"]')
    snap('03-信件核对')
    t.check('#approve')
    with t.expect_response('**/api/seal') as resp:
        t.click('#save')
    data=resp.value.json()
    assert 'due' in data and cards()==before+1
    t.wait_for_selector('#skip')
    if not mobile:t.click('#skip')
    t.wait_for_selector('#url')
    elapsed=time.monotonic()-start
    assert elapsed<180
    link=t.inner_text('#url')
    assert t.locator('#key').is_hidden()
    snap('04-时光车票')
    t.click('#reveal');secret=t.inner_text('#key');t.click('#reveal')
    assert len(secret)==39 and secret not in link
    t.click('#nfc')
    with t.expect_download() as d:t.click('#export')
    ndef=Path(d.value.path()).read_bytes()
    assert ndef[:5]==bytes([209,1,len(ndef)-4,85,0]) and ndef[5:].decode()==link
    t.click('#cross')
    t.click('#printDesk')
    with t.expect_download() as d:t.click('#pdf')
    pdf=PdfReader(d.value.path())
    assert len(pdf.pages)==1 and A[2] in pdf.pages[0].extract_text()
    with t.expect_download() as d:t.click('#txt')
    assert A[0] in Path(d.value.path()).read_text('utf-8-sig')
    t.click('#paperLink')
    assert t.locator('#sf').get_attribute('href')=='https://www.sf-express.com/chn/sc/ship'
    snap('纸信寄件')
    t.fill('#recipient','虚构的测试旅客')
    t.fill('#address','测试市未来路八号虚构地址')
    with t.expect_download() as d:t.click('#calendar')
    assert data['due'][:10].replace('-','') in Path(d.value.path()).read_text('utf8')
    if t.evaluate("typeof Letter.label==='function'"):
        with t.expect_download() as d:t.click('#label')
        assert len(PdfReader(d.value.path()).pages)==1
        print('A4 envelope label PASS')
    t.click('#cross')
    t.click('#mailDesk')
    t.wait_for_selector('#email')
    snap('05-十年邮件')
    t.fill('#email','second@example.test' if mobile else 'passenger@example.test')
    assert t.is_disabled('#code') and t.is_disabled('#schedule')
    t.check('#mailConsent')
    with t.expect_response('**/api/mail/code') as resp:t.click('#code')
    assert resp.value.ok,resp.value.json()
    t.locator('#feedback').filter(has_text='查收验证码').wait_for()
    otp=extract_otp(mail.messages[-1]);n=len(mail.messages)
    t.fill('#otp',otp);t.click('#schedule')
    t.wait_for_selector('#cancelMail')
    assert '已预约' in t.inner_text('#inside')
    assert len(mail.messages)==n
    snap('预约回执-本地测试')
    t.click('#cross')
    other=b.new_page(viewport=size);listen(other);other.goto(link)
    assert A[0] not in other.content()
    other.fill('#unlock','f'*32);other.click('#read')
    other.locator('#error').filter(has_text='不匹配').wait_for()
    assert A[0] not in other.content()
    other.fill('#unlock',secret);other.click('#read')
    other.wait_for_selector('#relock')
    assert A[0] in other.inner_text('#letter')
    other.click('#mailDesk');other.wait_for_selector('#cancelMail')
    due=future_time((srv.vault/(data['id']+'.bin')).stat().st_mtime)
    if mobile:
        other.once('dialog',lambda d:d.accept());other.click('#cancelMail')
        other.wait_for_selector('#email');assert '已取消' in other.inner_text('#inside')
    other.click('#cross')
    other.click('#relock')
    assert A[0] not in other.content()
    stamp[0]=due-1;srv.mail.tick();assert len(mail.messages)==n
    stamp[0]=due+1;srv.mail.tick();srv.mail.tick()
    assert len(mail.messages)==(n if mobile else n+1)
    if not mobile:assert A[1] in mail.messages[-1].get_body().get_content()
    stamp[0]=time.time()
    assert not errors,errors
    for req in requests:
        assert req.url.startswith((base,'blob:')),req.url
        assert secret not in (req.post_data or '') and '虚构地址' not in (req.post_data or '')
    print(('MOBILE' if mobile else 'DESKTOP'), 'PASS', 'model_ms='+str([r['ms'] for r in replies]), f'auto={elapsed:.2f}s', 'edit+consent; PDF/TXT; local label fields; calendar; NDEF; wrong/right key; OTP;',('cancel' if mobile else '10y send once'))
    t.close();other.close()

if __name__=='__main__':
    m=Interview()
    try:
        with tempfile.TemporaryDirectory() as d,patch.dict(os.environ,{'CAPSULE_MAIL_KEY':''}):
            with create_server(0,d,m) as srv:
                stamp=[time.time()];mail=Inbox()
                srv.mail.close()
                srv.mail=Delivery(d,key=Fernet.generate_key(),transport=mail,clock=lambda:stamp[0])
                th=threading.Thread(target=srv.serve_forever,daemon=True);th.start()
                try:
                    with sync_playwright() as p:
                        b=p.chromium.launch(channel='chrome')
                        for mobile in (False,True):run(b,srv,mail,stamp,mobile)
                        b.close()
                finally:
                    srv.shutdown();th.join()
    finally:
        m.close()
