#!/usr/bin/env python3
"""Creator UX browser checks against a local API fixture; does not touch MongoDB."""
import json
import os
import tempfile
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from PIL import Image
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import Select, WebDriverWait

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / 'frontend'
TEMPLATES = [
    {'id': 'k-one', 'type': 'KRATHONG', 'name': 'กระทงหนึ่ง', 'description': 'Fixture', 'isActive': True,
     'asset': {'baseStyle': 'banana_leaf_lotus'}, 'customizationOptions': {'flowerColors': ['#fbbf24', '#f472b6'], 'ornamentTypes': ['marigold_garland', 'jasmine_crown'], 'candleColors': ['#fb923c', '#fde047']}},
    {'id': 'k-two', 'type': 'KRATHONG', 'name': 'กระทงสอง', 'description': 'Fixture', 'isActive': True,
     'asset': {'baseStyle': 'blooming_lotus'}, 'customizationOptions': {'flowerColors': ['#f472b6', '#ffffff'], 'ornamentTypes': ['jasmine_crown'], 'candleColors': ['#fde047']}},
    {'id': 'l-one', 'type': 'LANTERN', 'name': 'โคมหนึ่ง', 'description': 'Fixture', 'isActive': True,
     'asset': {'shape': 'balloon_round'}, 'customizationOptions': {'shapes': ['balloon_round', 'cylinder_tall'], 'bodyColors': ['#f59e0b', '#ec4899'], 'innerLightColors': ['#fef08a', '#fb923c'], 'patterns': ['lanna_floral', 'thai_kanok']}},
    {'id': 'l-two', 'type': 'LANTERN', 'name': 'โคมสอง', 'description': 'Fixture', 'isActive': True,
     'asset': {'shape': 'cylinder_tall'}, 'customizationOptions': {'shapes': ['cylinder_tall'], 'bodyColors': ['#ec4899'], 'innerLightColors': ['#fb923c'], 'patterns': ['thai_kanok']}},
]


class Handler(SimpleHTTPRequestHandler):
    release_payloads = []
    requests = []

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(FRONTEND), **kwargs)

    def reply(self, data, status=200):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path
        if path.startswith('/api/'):
            type(self).requests.append(('GET', self.path))
            if path == '/api/events/active':
                return self.reply({'ok': True, 'activeEventId': 'loykrathong'})
            if path == '/api/festival':
                return self.reply({'ok': True, 'festival': {'id': 'creator-fixture', 'title': 'Creator Fixture', 'status': 'OPEN', 'settings': {}}, 'accessGranted': True, 'guestSession': {'canReleaseKrathong': True, 'canReleaseLantern': True, 'myKrathongCount': 0, 'myLanternCount': 0}, 'stats': {'krathongCount': 0, 'lanternCount': 0, 'onlineViewers': 1, 'totalHearts': 0}})
            if path == '/api/templates':
                return self.reply({'ok': True, 'templates': TEMPLATES})
            if path == '/api/releases/live':
                return self.reply({'ok': True, 'items': [], 'stats': {}, 'meta': {}})
            return self.reply({'ok': True, 'events': [], 'currentSeq': 0, 'epoch': 'fixture', 'stats': {}})
        if path == '/':
            payload = (FRONTEND / 'index.html').read_text().replace('__APP_BASE_PATH__', '').encode()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        return super().do_GET()

    def do_POST(self):
        path = urlparse(self.path).path
        length = int(self.headers.get('Content-Length', 0))
        payload = json.loads(self.rfile.read(length) or b'{}')
        type(self).requests.append(('POST', self.path))
        if path == '/api/uploads/avatar':
            return self.reply({'ok': True, 'avatarAsset': {'id': 'fixture-avatar', 'previewUrl': '/api/my-avatar-preview/fixture-avatar/256'}})
        if path == '/api/releases':
            type(self).release_payloads.append(payload)
            time.sleep(.25)
            return self.reply({'ok': True, 'release': {
                'id': f"fixture-release-{len(type(self).release_payloads)}", 'festivalId': 'creator-fixture',
                'type': payload['type'], 'templateId': payload['templateId'], 'customization': payload['customization'],
                'nickname': payload.get('nickname') or 'ผู้ร่วมเทศกาล', 'wishText': payload['wishText'],
                'visibility': payload['visibility'], 'moderationStatus': 'APPROVED', 'heartCount': 0,
                'createdAt': '2026-11-06T00:00:00.000Z', 'lookupCode': 'fixture-lookup-code', 'isMine': True,
            }, 'stats': {'krathongCount': 1, 'lanternCount': 1, 'onlineViewers': 1, 'totalHearts': 0}})
        return self.reply({'ok': False, 'error': 'Unexpected fixture POST'}, 404)

    def log_message(self, *_):
        pass


def hidden(driver, element_id):
    return 'hidden' in driver.find_element(By.ID, element_id).get_attribute('class').split()


def wait_visible(wait, driver, element_id):
    return wait.until(lambda d: not hidden(d, element_id))


def main():
    screenshot_dir = Path(os.environ.get('LK_CREATOR_SCREENSHOTS', '/tmp/loykrathong-creator-ux'))
    screenshot_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='lk-creator-ux-') as temporary:
        temporary = Path(temporary)
        avatar_path = temporary / 'test-avatar.png'
        Image.new('RGB', (64, 64), (220, 35, 80)).save(avatar_path, 'PNG')
        Handler.release_payloads = []
        Handler.requests = []
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        options = Options()
        options.binary_location = os.environ.get('CHROME_BIN', '/usr/bin/google-chrome')
        options.add_argument('--headless=new')
        options.add_argument('--no-sandbox')
        options.add_argument('--disable-dev-shm-usage')
        options.add_argument('--window-size=1440,900')
        options.add_argument(f'--user-data-dir={temporary / "profile"}')
        options.set_capability('goog:loggingPrefs', {'browser': 'ALL'})
        driver = webdriver.Chrome(options=options)
        try:
            driver.execute_cdp_cmd('Page.addScriptToEvaluateOnNewDocument', {'source': r'''
              class FixtureWebSocket extends EventTarget {
                constructor(){super();this.readyState=1;setTimeout(()=>this.dispatchEvent(new Event('open')),0)}
                close(){this.readyState=3;setTimeout(()=>this.dispatchEvent(new Event('close')),0)}
                send(){}
              }
              window.WebSocket=FixtureWebSocket;
            '''})
            driver.get(f'http://127.0.0.1:{server.server_port}/')
            wait = WebDriverWait(driver, 20)
            wait.until(lambda d: d.execute_script('return Boolean(window.LKArtwork && window.LKArtwork.drawKrathongOnCanvas)'))
            driver.execute_script("""
              window.__creatorDraws=[];
              for (const [method,type] of [['drawKrathongOnCanvas','KRATHONG'],['drawLanternOnCanvas','LANTERN']]) {
                const original=window.LKArtwork[method];
                window.LKArtwork[method]=function(ctx,x,y,scale,template,custom,...rest) {
                  window.__creatorDraws.push({type,template:template&&template.id,custom:{...custom}});
                  return original.call(this,ctx,x,y,scale,template,custom,...rest);
                };
              }
              window.__previewCanvasBefore=document.getElementById('creator-preview-canvas');
            """)
            driver.find_element(By.ID, 'btn-home-krathong').click()
            wait_visible(wait, driver, 'view-creator')

            order = driver.execute_script("return ['creator-personalization-section','creator-template-section','creator-customize-section'].map(id=>document.getElementById(id)?.getBoundingClientRect().top)")
            assert len(order) == 3 and all(value is not None for value in order) and order[0] < order[1] < order[2], f'creator order should be personalize, template, customize: {order}'
            assert driver.find_element(By.ID, 'input-wish-text').get_attribute('value') == '', 'wish must start empty rather than silently submitting example text'
            assert driver.find_element(By.ID, 'input-wish-text').get_attribute('placeholder'), 'empty wish needs guidance'

            driver.find_element(By.ID, 'input-nickname').send_keys('Creator Test')
            driver.find_element(By.ID, 'input-employee-id').send_keys('0012345')
            driver.find_element(By.ID, 'btn-open-release-stage-final').click()
            wait.until(lambda d: len(d.find_elements(By.CSS_SELECTOR, '#toast-container > div')) > 0)
            assert hidden(driver, 'release-stage-modal'), 'final release CTA must keep the modal closed until a wish is entered'
            assert 'กรุณาเขียนคำอธิษฐาน' in driver.find_element(By.CSS_SELECTOR, '#toast-container > div').text

            driver.find_element(By.ID, 'input-avatar-file').send_keys(str(avatar_path))
            wait.until(lambda d: len(Handler.requests) and any(method == 'POST' and '/api/uploads/avatar' in url for method, url in Handler.requests))
            wait.until(lambda d: bool(d.find_elements(By.CSS_SELECTOR, '#preview-avatar-circle img[src^="data:"]')))
            driver.find_element(By.ID, 'input-wish-text').send_keys('คำอธิษฐานทดสอบ')
            wait.until(lambda d: 'คำอธิษฐานทดสอบ' in d.find_element(By.ID, 'preview-wish-display').text)
            Select(driver.find_element(By.ID, 'select-visibility')).select_by_value('AVATAR_ONLY')
            assert 'Avatar Only' in driver.find_element(By.ID, 'preview-privacy-badge').text
            assert not driver.find_elements(By.CSS_SELECTOR, '#preview-avatar-circle img[src^="data:"]'), 'Avatar Only preview must hide the real uploaded photo'
            Select(driver.find_element(By.ID, 'select-visibility')).select_by_value('PUBLIC')

            wait.until(lambda d: not d.find_elements(By.CSS_SELECTOR, '#toast-container > div'))
            driver.execute_script("document.querySelectorAll('#creator-templates-grid button')[1].scrollIntoView({block:'center'})")
            driver.find_elements(By.CSS_SELECTOR, '#creator-templates-grid button')[1].click()
            assert driver.find_element(By.ID, 'input-nickname').get_attribute('value') == 'Creator Test'
            assert driver.find_element(By.ID, 'input-employee-id').get_attribute('value') == '0012345'
            assert driver.find_element(By.ID, 'input-wish-text').get_attribute('value') == 'คำอธิษฐานทดสอบ'
            driver.execute_script("document.querySelectorAll('#creator-custom-options .swatch-btn')[1].click()")
            wait.until(lambda d: len(d.find_elements(By.CSS_SELECTOR, '#creator-custom-options .swatch-btn.active')) >= 1)
            wait.until(lambda d: d.execute_script("return window.__creatorDraws.some(x=>x.type==='KRATHONG'&&x.template==='k-two'&&x.custom.flowerColor==='#ffffff')"))

            viewports = [(1440, 900), (1280, 720), (1024, 768), (768, 1024), (390, 844), (360, 800)]
            for width, height in viewports:
                driver.set_window_size(width, height)
                wait.until(lambda d: d.execute_script('return window.innerWidth') == width)
                driver.execute_script("document.activeElement.blur()")
                driver.execute_script("document.getElementById('btn-open-release-stage-final').scrollIntoView({block:'end'})")
                time.sleep(.1)
                geom = driver.execute_script("""
                  const p=document.getElementById('creator-preview-panel'), h=document.querySelector('header'), f=document.getElementById('btn-open-release-stage-final');
                  const r=p.getBoundingClientRect(), hr=h.getBoundingClientRect(), fr=f.getBoundingClientRect();
                  return {width:innerWidth,doc:document.documentElement.scrollWidth,position:getComputedStyle(p).position,top:r.top,bottom:r.bottom,headerBottom:hr.bottom,buttonTop:fr.top};
                """)
                assert geom['doc'] <= width + 2, f'horizontal overflow at {width}x{height}: {geom}'
                assert geom['top'] >= geom['headerBottom'] - 1, f'preview overlaps header at {width}x{height}: {geom}'
                if width >= 900:
                    assert geom['position'] == 'sticky', f'wide creator preview should be sticky: {geom}'
                else:
                    assert geom['position'] == 'sticky', f'compact preview should remain sticky: {geom}'
                assert geom['buttonTop'] < height, f'final release action should remain reachable: {geom}'
                driver.save_screenshot(str(screenshot_dir / f'creator-krathong-{width}x{height}.png'))

            driver.set_window_size(390, 844)
            preview_toggle = driver.find_element(By.ID, 'btn-toggle-creator-preview')
            preview_toggle.click()
            assert preview_toggle.get_attribute('aria-expanded') == 'true'
            assert driver.execute_script("return document.getElementById('creator-preview-panel').classList.contains('is-expanded')")
            assert driver.execute_script("return document.getElementById('creator-preview-canvas')===window.__previewCanvasBefore"), 'expanding preview must reuse the same Canvas'
            preview_toggle.click()
            assert preview_toggle.get_attribute('aria-expanded') == 'false'
            driver.execute_script("const n=document.getElementById('input-nickname');n.scrollIntoView({block:'center'});n.focus({preventScroll:true})")
            assert driver.execute_script("return getComputedStyle(document.getElementById('creator-preview-panel')).position") == 'sticky', 'mobile preview should remain sticky while compacting during form editing'
            assert driver.execute_script("return document.getElementById('creator-preview-panel').classList.contains('is-editing')"), 'form focus should compact the mobile preview'
            driver.execute_script("document.activeElement.blur()")

            # Tapping a customization control compacts the preview even after that control rerenders.
            driver.find_element(By.CSS_SELECTOR, '#creator-custom-options .swatch-btn').click()
            assert driver.execute_script("return getComputedStyle(document.getElementById('creator-preview-panel')).position") == 'sticky', 'customization should keep the preview available in its compact sticky state'
            assert driver.execute_script("return document.getElementById('creator-preview-panel').classList.contains('is-editing')"), 'customization should leave the preview in compact editing mode'

            # A validation error keeps entered values and the final CTA opens the existing confirmation only after a wish exists.
            driver.find_element(By.ID, 'input-wish-text').clear()
            driver.execute_script("document.getElementById('input-wish-text').dispatchEvent(new Event('input',{bubbles:true}))")
            driver.find_element(By.ID, 'btn-open-release-stage-final').click()
            wait.until(lambda d: len(d.find_elements(By.CSS_SELECTOR, '#toast-container > div')) > 0)
            assert driver.find_element(By.ID, 'input-nickname').get_attribute('value') == 'Creator Test'
            driver.find_element(By.ID, 'input-wish-text').send_keys('คำอธิษฐานสุดท้าย')
            wait.until(lambda d: not d.find_elements(By.CSS_SELECTOR, '#toast-container > div'))
            driver.find_element(By.ID, 'btn-open-release-stage-final').click()
            wait_visible(wait, driver, 'release-stage-modal')
            driver.execute_script("document.getElementById('btn-trigger-release').click();document.getElementById('btn-trigger-release').click()")
            wait.until(lambda d: len(Handler.release_payloads) == 1)
            assert Handler.release_payloads[0]['type'] == 'KRATHONG'
            assert Handler.release_payloads[0]['employeeId'] == '0012345'
            assert Handler.release_payloads[0]['avatarConsent'] is True
            assert Handler.release_payloads[0]['avatarAssetId'] == 'fixture-avatar'
            wait_visible(wait, driver, 'modal-lookup')
            driver.find_element(By.ID, 'btn-close-lookup').click()
            wait.until(lambda d: hidden(d, 'modal-lookup'))

            # The shared Lantern path retains profile/wish state and opens the same final release flow.
            driver.find_element(By.ID, 'btn-nav-menu').click()
            wait.until(lambda d: d.find_element(By.ID, 'btn-nav-menu').get_attribute('aria-expanded') == 'true')
            driver.find_element(By.ID, 'btn-nav-create-lantern').click()
            wait_visible(wait, driver, 'view-creator')
            assert driver.find_element(By.ID, 'input-nickname').get_attribute('value') == 'Creator Test'
            assert driver.find_element(By.ID, 'input-wish-text').get_attribute('value') == 'คำอธิษฐานสุดท้าย'
            assert len(driver.find_elements(By.CSS_SELECTOR, '#creator-templates-grid button')) >= 2
            wait.until(lambda d: not d.find_elements(By.CSS_SELECTOR, '#toast-container > div'))
            driver.execute_script("document.querySelectorAll('#creator-custom-options .swatch-btn')[1].click()")
            wait.until(lambda d: d.execute_script("return window.__creatorDraws.some(x=>x.type==='LANTERN'&&x.template==='l-one'&&x.custom.bodyColor==='#ec4899')"))
            driver.find_element(By.ID, 'btn-open-release-stage-final').click()
            wait_visible(wait, driver, 'release-stage-modal')
            driver.execute_script("document.getElementById('btn-trigger-release').click();document.getElementById('btn-trigger-release').click()")
            wait.until(lambda d: len(Handler.release_payloads) == 2)
            wait_visible(wait, driver, 'modal-lookup')
            driver.find_element(By.ID, 'btn-close-lookup').click()
            wait.until(lambda d: hidden(d, 'modal-lookup'))
            assert Handler.release_payloads[1]['type'] == 'LANTERN'
            assert len([r for r in Handler.release_payloads if r['idempotencyKey']]) == 2

            severe = [entry for entry in driver.get_log('browser') if entry.get('level') == 'SEVERE']
            assert not severe, f'severe browser console errors: {severe}'
            print(f'PASS Creator UX fixture: both types, preview/profile/privacy/avatar, release guard, six viewports; screenshots={screenshot_dir}')
        finally:
            driver.quit()
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)


if __name__ == '__main__':
    main()
