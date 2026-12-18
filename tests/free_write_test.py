"""Exercise the V4 user journeys with synthetic content and a mock cloud transport."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from pypdf import PdfReader
from deepseek_test import ENV, api, os, tempfile, threading, patch, fake, create_server, Interview, DRAFT

OUT = Path(__file__).resolve().parents[1]/'交付资料'/'截图'
FIRST = '今晚，我把画笔放回了书桌。\n明天想给这座城市画一幅画。'
QUESTION = '十年后的你，还会在周末画画吗？'
ANSWER = '如果有空，去江边画一画日落吧。'


def run(browser, server, calls, mobile):
    base = f'http://127.0.0.1:{server.server_port}'
    page = browser.new_page(viewport={'width':390,'height':844} if mobile else {'width':1366,'height':840})
    errors, posts = [], []
    calls.reset_mock()
    page.set_default_timeout(7000)
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.on('request',lambda r:posts.append(r.post_data_json) if r.method=='POST' else None)
    prefix = '手机-' if mobile else ''
    def snap(name):
        page.wait_for_timeout(370)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        page.screenshot(path=OUT/(prefix+name+'.png'),full_page=True)
    page.goto(base)
    page.click('#motion')
    page.click('#freeWrite')
    assert page.input_value('#draft')=='' and page.is_disabled('#save')
    page.fill('#draft', FIRST)
    page.check('#approve')
    page.click('#addQuestion')
    page.fill('#blockTitle',QUESTION)
    page.fill('#blockBody',ANSWER)
    page.click('#addBlock')
    assert page.input_value('#draft')==FIRST+'\n\n'+QUESTION+'\n'+ANSWER
    assert not page.is_checked('#approve')
    page.click('#addList')
    page.fill('#blockTitle','我们的约定')
    page.fill('#blockBody','去看一次极光\n给妈妈画幅肖像')
    page.click('#addBlock')
    letter = page.input_value('#draft')
    assert letter.endswith('1. 去看一次极光\n2. 给妈妈画幅肖像')
    assert page.text_content('#letter')==letter
    snap('08-自由写信')
    page.click('#freeImport')
    assert not page.is_visible('#importPreview')
    page.fill('#importText','</textarea><img src=x>')
    page.click('#importFree')
    assert page.input_value('#draft').endswith('<img src=x>')
    assert page.locator('#letter img').count()==0
    page.click('#undoFree')
    assert page.input_value('#draft')==letter
    page.click('#prev')
    expect(page.locator('#freeWrite')).to_contain_text('继续写信')
    page.click('#freeWrite')
    assert page.input_value('#draft')==letter
    page.fill('#draft','字'*2001)
    page.check('#approve')
    assert page.is_disabled('#polish') and page.is_disabled('#save') and '超出' in page.inner_text('#trace')
    page.fill('#draft',letter)
    page.click('#polish')
    assert page.text_content('#rawVersion')==letter and not posts and not calls.called
    page.click('#tryPolish')
    page.click('#usePolish')
    assert posts==[{'answers':[letter],'provider':'deepseek','cloudConsent':True,'source':'custom'}]
    assert calls.call_count==1 and page.input_value('#draft')==DRAFT
    page.click('#undoFree')
    assert page.input_value('#draft')==letter
    page.check('#approve')
    page.click('[data-art="field"]')
    assert page.is_disabled('#save')
    page.check('#approve')
    page.click('#save')
    page.wait_for_selector('#url')
    link=page.inner_text('#url')
    page.click('#reveal')
    secret=page.inner_text('#key')
    assert 'owner' in posts[-1] and '画笔' not in str(posts[-1])
    page.click('#printDesk')
    with page.expect_download() as d:page.click('#txt')
    assert QUESTION in Path(d.value.path()).read_text('utf-8-sig')
    with page.expect_download() as d:page.click('#pdf')
    assert '画笔' in PdfReader(d.value.path()).pages[0].extract_text()
    page.goto(link)
    page.fill('#unlock',secret)
    page.click('#read')
    expect(page.locator('#letter')).to_have_text(letter)
    assert page.text_content('#letter')==letter
    page.goto(base)
    page.click('#motion')
    page.click('#importMemory')
    longText = '\n摘录\n'+('你好吗？'*495)+'\n'
    page.set_input_files('#importFile',dict(name='笔记.txt',mimeType='text/plain',buffer=longText.encode()))
    page.click('#importFree')
    assert page.input_value('#draft')==longText
    page.click('#expandPaper')
    assert page.locator('#expandPaper').get_attribute('aria-expanded')=='true'
    page.click('#expandPaper')
    assert page.locator('#expandPaper').get_attribute('aria-expanded')=='false'
    page.goto(base)
    page.click('#motion')
    page.click('#start')
    page.fill('#answer',ANSWER)
    page.click('#editQuestion')
    page.fill('#myQuestion',QUESTION)
    page.click('#applyQ')
    assert page.text_content('#question')==QUESTION and page.input_value('#answer')==ANSWER
    snap('09-我的问题')
    page.click('#send')
    page.locator('.got').first.wait_for()
    page.click('#editQuestion')
    page.fill('#myQuestion','可以只问不给信加标题吗？')
    page.uncheck('#includeQ')
    page.click('#applyQ')
    page.fill('#answer','记下当时的心情')
    page.click('#chatFree')
    assert page.input_value('#draft')==QUESTION+'\n'+ANSWER+'\n记下当时的心情'
    page.click('#prev')
    assert page.input_value('#answer')=='记下当时的心情'
    page.click('#send')
    expect(page.locator('#send')).to_contain_text('合成信件')
    page.fill('#answer','下次再见')
    page.click('#send')
    page.wait_for_selector('#draft')
    assert page.input_value('#draft')==QUESTION+'\n'+ANSWER+'\n记下当时的心情。\n下次再见。'
    assert calls.call_count==1 and not errors,errors
    page.close()
    print(prefix+'PASS: free write, question, checklist, import, no automatic upload, AI consent/undo, 2000 limit, seal, TXT/PDF, unlock, custom prompts, skip to free and resume')


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as d, patch.dict(os.environ,ENV), patch.object(api,'_request',side_effect=fake) as calls:
        with create_server(0,d,Interview(False)) as srv:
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
