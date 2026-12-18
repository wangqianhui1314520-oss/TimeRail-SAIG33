"""Chrome integration: fake cloud, actual web UI and Python server. No third-party requests."""
from deepseek_test import (os, patch, json, tempfile, threading, api, create_server,
                           Interview, KEY, ENV, TEXT, DRAFT, fake, Path)
from playwright.sync_api import sync_playwright, expect

OUT=Path(__file__).resolve().parents[1]/'交付资料'/'截图'


def run(browser, srv, calls, mobile):
    calls.reset_mock()
    origin=f'http://127.0.0.1:{srv.server_port}'
    page=browser.new_page(viewport=dict(width=390,height=844) if mobile else dict(width=1366,height=800))
    page.set_default_timeout(6000)
    issues=[]
    posts=[]
    page.on('pageerror',lambda e:issues.append(str(e)))
    def check(r):
        assert r.url.startswith((origin,'blob:')) and KEY not in (r.post_data or '')
        if r.method=='POST':
            posts.append(r.post_data_json)
    page.on('request',check)
    prefix='手机-' if mobile else ''
    def snap(name):
        page.wait_for_timeout(300)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1 && document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+1")
        page.screenshot(path=OUT/(prefix+name+'.png'))
    page.goto(origin)
    page.click('#motion')
    page.click('#openMode')
    snap("07-选择车长")
    assert page.is_disabled('#cloudMode')
    page.check('#allowCloud')
    page.click('#cloudMode')
    page.click('#importMemory')
    with page.expect_download() as info:
        page.click('#importTemplate')
    assert '回忆站：' in Path(info.value.path()).read_text('utf-8-sig')
    page.set_input_files('#importFile',dict(name='范例.csv',mimeType='text/csv',
       buffer=('此刻站,回忆站,未来站\n'+','.join(TEXT)).encode()))
    page.click('#importPreview')
    snap("06-三站导入")
    assert page.input_value('#importStage1')==TEXT[1]
    page.fill('#importStage1','长'*181)
    assert page.is_disabled('#importApply')
    page.fill('#importStage1',TEXT[1])
    page.click('#importApply')
    assert not posts and not calls.called
    for i in range(3):
        expect(page.locator('#answer')).to_have_value(TEXT[i])
        page.click('#send')
        if i<2:
            expect(page.locator('.words .smallCap')).to_contain_text('DeepSeek')
    page.wait_for_selector('#draft')
    assert page.input_value('#draft')=='\n'.join(TEXT)
    assert calls.call_count==len(posts)==3
    assert [p['answers'] for p in posts]==[TEXT[:n] for n in range(1,4)]
    assert all(p['cloudConsent'] is True for p in posts)
    page.fill('#draft','手写草稿')
    page.check('#approve')
    page.click('#polish')
    assert calls.call_count==3
    page.click('#tryPolish')
    page.wait_for_selector('#usePolish')
    assert page.input_value('#draft')=='手写草稿'
    assert posts[-1]['answers']==TEXT and '手写草稿' not in str(posts[-1])
    page.click('#keepDraft')
    assert page.input_value('#draft')=='手写草稿'
    page.click('#polish')
    page.click('#tryPolish')
    page.click('#usePolish')
    assert page.input_value('#draft')==DRAFT
    assert not page.is_checked('#approve') and page.is_disabled('#save')
    page.click('#reset')
    assert page.input_value('#draft')=='\n'.join(TEXT)
    assert not list(srv.vault.iterdir())
    page.click('#prev')
    calls.side_effect=api.CloudError('模拟服务中断')
    page.click('#send')
    page.wait_for_selector('#draft')
    assert ('本地 AI' if srv.model.ready else '固定问题') in page.inner_text('#ai')
    calls.side_effect=fake
    page.goto(origin)
    page.click('#start')
    page.fill('#answer','独立本地回答')
    page.click('#send')
    page.wait_for_selector('.got')
    assert 'provider' not in posts[-1] and calls.call_count==6
    assert not issues,issues
    print(prefix+'PASS: consent, CSV preview (0 POST), 3 staged submissions, draft preview/decline/apply/reset, offline fallback, no prior storage.')
    page.close()


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as d, patch.dict(os.environ,ENV), patch.object(api,'_request',side_effect=fake) as calls:
        model=Interview()
        with create_server(0,d,model) as srv:
            thread=threading.Thread(target=srv.serve_forever,daemon=True)
            thread.start()
            try:
                with sync_playwright() as p:
                    browser=p.chromium.launch(channel='chrome')
                    for mobile in (False,True):
                        run(browser,srv,calls,mobile)
                    browser.close()
            finally:
                srv.shutdown()
                thread.join()
                model.close()
