#!/usr/bin/env python3
"""Frontend avatar regression with fixture APIs; does not touch MongoDB."""
import json
import os
import base64
import tempfile
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from PIL import Image
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / 'frontend'
RELEASE = {
    'id': 'avatar-render-fixture', 'festivalId': 'fixture', 'type': 'KRATHONG',
    'templateId': 'krathong_banana_classic', 'customization': {}, 'nickname': 'Avatar Test',
    'defaultAvatarId': 'avatar_lotus', 'hasCustomAvatar': True,
    'avatarThumb128Url': '/api/avatars/avatar-render-fixture/128',
    'avatarThumb256Url': '/api/avatars/avatar-render-fixture/256',
    'wishText': 'Fixture wish', 'visibility': 'PUBLIC', 'moderationStatus': 'APPROVED',
    'heartCount': 0, 'hasLiked': False, 'isMine': True, 'createdAt': '2026-11-06T00:00:00.000Z',
}


class Handler(SimpleHTTPRequestHandler):
    avatar_bytes = b''
    avatar_requests = 0
    uploads = []
    allow_avatar = True
    invalid_avatar = False

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(FRONTEND), **kwargs)

    def do_GET(self):
        path = urlparse(self.path).path
        if path.startswith('/api/avatars/'):
            type(self).avatar_requests += 1
            body = b'invalid webp' if self.invalid_avatar else self.avatar_bytes
            self.send_response(200)
            self.send_header('Content-Type', 'image/webp')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path.startswith('/api/'):
            if path == '/api/festival':
                body = {'ok': True, 'festival': {'id': 'fixture', 'title': 'Fixture', 'status': 'OPEN', 'settings': {}}, 'accessGranted': True, 'guestSession': {}, 'stats': {}}
            elif path == '/api/templates':
                body = {'ok': True, 'templates': [{'id': RELEASE['templateId'], 'type': 'KRATHONG', 'name': 'Test Krathong', 'isActive': True, 'asset': {'shape': 'banana_leaf'}}]}
            elif path == '/api/me/releases':
                release = dict(RELEASE)
                if not self.allow_avatar:
                    release['hasCustomAvatar'] = False
                    release.pop('avatarThumb128Url', None)
                    release.pop('avatarThumb256Url', None)
                elif self.invalid_avatar:
                    release['avatarThumb128Url'] += '?invalid=1'
                body = {'ok': True, 'releases': [release]}
            elif path == '/api/releases/live':
                body = {'ok': True, 'items': [], 'stats': {}, 'meta': {}}
            elif path == '/api/realtime/poll':
                body = {'ok': True, 'events': [], 'currentSeq': 0, 'epoch': 'fixture', 'stats': {}}
            else:
                body = {'ok': True}
            payload = json.dumps(body).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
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
        payload = json.loads(self.rfile.read(length))
        if path == '/api/uploads/avatar':
            self.uploads.append(payload)
            body = {'ok': True, 'avatarAsset': {'id': 'fixture-avatar', 'previewUrl': '/api/my-avatar-preview/fixture-avatar/256'}}
        else:
            body = {'ok': False, 'error': 'unexpected fixture POST'}
        encoded = json.dumps(body).encode()
        self.send_response(201 if body['ok'] else 404)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def log_message(self, *_):
        pass


def main():
    with tempfile.TemporaryDirectory(prefix='lk-avatar-render-') as temp:
        temp = Path(temp)
        avatar = temp / 'avatar.webp'
        Image.new('RGB', (128, 128), (240, 20, 30)).save(avatar, 'WEBP', quality=82)
        Handler.avatar_bytes = avatar.read_bytes()
        Handler.avatar_requests = 0
        Handler.uploads = []
        Handler.allow_avatar = True
        Handler.invalid_avatar = False
        crop_source = temp / 'crop-source.png'
        crop_image = Image.new('RGB', (80, 40), (20, 40, 230))
        for x in range(40):
            for y in range(40):
                crop_image.putpixel((x, y), (240, 20, 20))
        crop_image.save(crop_source)
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        options = Options()
        options.binary_location = os.environ.get('CHROME_BIN', '/usr/bin/google-chrome')
        options.add_argument('--headless=new')
        options.add_argument('--no-sandbox')
        options.add_argument('--disable-dev-shm-usage')
        options.add_argument('--window-size=1440,1000')
        options.add_argument(f'--user-data-dir={temp / "profile"}')
        options.add_experimental_option('prefs', {
            'download.default_directory': str(temp),
            'download.prompt_for_download': False,
        })
        driver = webdriver.Chrome(options=options)
        try:
            driver.execute_cdp_cmd('Page.addScriptToEvaluateOnNewDocument', {'source': r'''
              window.__avatarCanvasDraws=[];
              const draw=CanvasRenderingContext2D.prototype.drawImage;
              CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
                if(image instanceof HTMLImageElement && image.src.includes('/api/avatars/'))
                  window.__avatarCanvasDraws.push(image.src);
                return draw.call(this,image,...args);
              };
              class FixtureWebSocket extends EventTarget {
                constructor(){super();this.readyState=1;setTimeout(()=>this.dispatchEvent(new Event('open')),0)}
                close(){this.readyState=3;this.dispatchEvent(new Event('close'))}
                send(){}
              }
              window.WebSocket=FixtureWebSocket;
            '''})
            driver.get(f'http://127.0.0.1:{server.server_port}/')
            wait = WebDriverWait(driver, 20)
            wait.until(lambda d: 'เชื่อมต่อระบบสด' in d.find_element('id', 'nav-connection-status').text)
            driver.find_element('id', 'btn-home-krathong').click()
            wait.until(lambda d: d.find_element('id', 'view-creator').get_attribute('class').find('hidden') < 0)
            driver.find_element('id', 'input-avatar-file').send_keys(str(crop_source))
            wait.until(lambda d: len(Handler.uploads) >= 1)
            driver.execute_script("const e=document.getElementById('input-crop-zoom');e.value='2';e.dispatchEvent(new Event('input',{bubbles:true}));")
            driver.find_element('id', 'btn-confirm-crop').click()
            wait.until(lambda d: len(Handler.uploads) >= 2)
            expected_input = 'data:image/png;base64,' + base64.b64encode(crop_source.read_bytes()).decode()
            assert Handler.uploads[-1]['imageBase64'] == expected_input, 'server must receive original image bytes for its single selected crop'
            assert Handler.uploads[-1]['zoom'] == 2, 'selected zoom must reach the server'
            print('PASS selected crop is sent once to server-side processor')
            driver.find_element('id', 'btn-nav-home').click()
            driver.find_element('id', 'btn-nav-my-wishes').click()
            wait.until(lambda d: d.find_element('id', 'view-my-wishes').get_attribute('class').find('hidden') < 0)
            avatar_img = wait.until(lambda d: d.find_element('css selector', '#my-wishes-grid img[src*="/api/avatars/"]'))
            wait.until(lambda d: d.execute_script('return arguments[0].complete && arguments[0].naturalWidth===128', avatar_img))
            assert driver.execute_script('return Math.abs(arguments[0].getBoundingClientRect().width-arguments[0].parentElement.getBoundingClientRect().width)<=2', avatar_img), 'avatar image must fill the circle without competing with the fallback symbol'
            driver.find_element('css selector', '#my-wishes-grid [data-action="souvenir"]').click()
            wait.until(lambda d: d.find_element('id', 'modal-souvenir').get_attribute('class').find('hidden') < 0)
            wait.until(lambda d: d.execute_script('return window.__avatarCanvasDraws.length > 0'))
            driver.find_element('id', 'btn-download-souvenir-png').click()
            deadline = time.time() + 10
            download = temp / f"loy-krathong-souvenir-{RELEASE['id']}.png"
            while time.time() < deadline and not download.exists():
                time.sleep(0.1)
            assert download.exists(), 'Souvenir PNG was not downloaded'
            with Image.open(download) as result:
                assert result.format == 'PNG' and result.size == (720, 900)
            assert Handler.avatar_requests <= 2, f'avatar repeatedly downloaded: {Handler.avatar_requests} requests'
            driver.set_window_size(390, 844)
            driver.find_element('id', 'btn-close-souvenir-modal').click()
            avatar_img = wait.until(lambda d: d.find_element('css selector', '#my-wishes-grid img[src*="/api/avatars/"]'))
            assert avatar_img.is_displayed(), 'projected avatar must remain visible in mobile layout'
            Handler.allow_avatar = False
            driver.find_element('id', 'btn-nav-home').click()
            driver.find_element('id', 'btn-nav-my-wishes').click()
            wait.until(lambda d: d.find_element('id', 'view-my-wishes').get_attribute('class').find('hidden') < 0)
            assert not driver.find_elements('css selector', '#my-wishes-grid img[src*="/api/avatars/"]'), 'hidden projection must not render a personal avatar'
            Handler.allow_avatar = True
            Handler.invalid_avatar = True
            driver.find_element('id', 'btn-nav-home').click()
            driver.find_element('id', 'btn-nav-my-wishes').click()
            wait.until(lambda d: d.find_element('id', 'view-my-wishes').get_attribute('class').find('hidden') < 0)
            wait.until(lambda d: not d.find_elements('css selector', '#my-wishes-grid img[src*="invalid=1"]'))
            assert '🪷' in driver.find_element('css selector', '#my-wishes-grid .w-12.h-12').text, 'broken avatar must fall back to the Krathong symbol'
            print('PASS owner My Wishes and Souvenir PNG render the permitted WebP avatar')
        finally:
            driver.quit()
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)


if __name__ == '__main__':
    main()
