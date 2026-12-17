#!/usr/bin/env python3
"""Public resolver browser checks using an isolated in-memory API fixture."""
import json
import mimetypes
import os
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / 'frontend'

FESTIVAL = {
    'id': 'fest_loy_krathong_v1',
    'title': 'Loy Krathong Online — Aconnect คืนแห่งคำอธิษฐาน',
    'subtitle': 'เทศกาลลอยกระทงและปล่อยโคมลอยออนไลน์ภายในองค์กร',
    'startAt': '2026-11-01T00:00:00.000Z',
    'endAt': '2027-12-31T23:59:59.000Z',
    'status': 'OPEN',
    'settings': {
        'requireEventCode': False,
        'maxReleasesPerTypePerGuest': 1,
        'maxSceneObjectsDesktop': 32,
        'maxSceneObjectsMobile': 16,
        'animationDurationSec': 90,
        'myReleasePrioritySec': 90,
        'dataRetentionDays': 90,
        'autoApproveAvatar': False,
        'privacyNoticeText': '',
    },
}


class Handler(BaseHTTPRequestHandler):
    active_event_id = 'xmas-2027'
    delay_next_api = 0
    delay_festival_seconds = 0
    fail_next_active = False
    counts = {}
    lock = threading.Lock()

    def log_message(self, *_):
        pass

    @classmethod
    def reset(cls, active_event_id='xmas-2027', delay_next_api=0, fail_next_active=False, delay_festival_seconds=0):
        with cls.lock:
            cls.active_event_id = active_event_id
            cls.delay_next_api = delay_next_api
            cls.delay_festival_seconds = delay_festival_seconds
            cls.fail_next_active = fail_next_active
            cls.counts = {}

    @classmethod
    def count(cls, key):
        with cls.lock:
            return cls.counts.get(key, 0)

    def respond(self, status, payload, headers=None):
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        if path == '/events':
            self.send_response(308)
            self.send_header('Location', '/events/')
            self.end_headers()
            return
        if path.startswith('/events/api/'):
            path = path[len('/events'):]
            with type(self).lock:
                type(self).counts[path] = type(self).counts.get(path, 0) + 1
                delay = type(self).delay_next_api
                type(self).delay_next_api = 0
                festival_delay = type(self).delay_festival_seconds if path == '/api/festival' else 0
                festival_event_id = type(self).active_event_id if path == '/api/festival' else None
            if delay:
                time.sleep(delay)
            if festival_delay:
                time.sleep(festival_delay)
            if path == '/api/events/active':
                with type(self).lock:
                    should_fail = type(self).fail_next_active
                    type(self).fail_next_active = False
                    active_event_id = type(self).active_event_id
                if should_fail:
                    return self.respond(503, {'ok': False, 'code': 'ACTIVE_EVENT_UNAVAILABLE', 'error': 'Unavailable'})
                return self.respond(200, {'ok': True, 'activeEventId': active_event_id, 'events': [
                    {'id': 'loykrathong', 'label': 'Loy Krathong', 'moduleStatus': 'READY'},
                    {'id': 'xmas-2027', 'label': 'Christmas & New Year 2027', 'moduleStatus': 'PLACEHOLDER'},
                ]})
            if path == '/api/festival':
                if festival_event_id != 'loykrathong':
                    return self.respond(409, {'ok': False, 'code': 'EVENT_MODULE_INACTIVE', 'activeEventId': festival_event_id})
                return self.respond(200, {'ok': True, 'festival': dict(FESTIVAL, selectedLandingPage='loykrathong'),
                                          'accessGranted': True, 'guestSession': {}, 'stats': {}})
            if path == '/api/templates':
                return self.respond(200, {'ok': True, 'templates': []})
            if path == '/api/realtime/poll':
                return self.respond(200, {'ok': True, 'events': [], 'currentSeq': 0, 'epoch': 'resolver-fixture', 'stats': {}})
            if path == '/api/releases/live':
                return self.respond(200, {'ok': True, 'items': [], 'stats': {}, 'meta': {}})
            return self.respond(200, {'ok': True, 'events': [], 'currentSeq': 0, 'epoch': 'resolver-fixture', 'stats': {}})

        relative = path[len('/events/'): ] if path.startswith('/events/') else ''
        file_path = (FRONTEND / relative).resolve() if relative else FRONTEND / 'index.html'
        if not file_path.is_file() or FRONTEND not in file_path.parents and file_path != FRONTEND / 'index.html':
            file_path = FRONTEND / 'index.html'
        body = file_path.read_bytes()
        if file_path.name == 'index.html':
            html = body.decode().replace('__APP_BASE_PATH__', '/events')
            html = html.replace('</head>', '<script>window.__rafCount=0;const __raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=(cb)=>{window.__rafCount++;return __raf(cb)};</script></head>')
            body = html.encode()
        self.send_response(200)
        self.send_header('Content-Type', mimetypes.guess_type(file_path.name)[0] or 'application/octet-stream')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def create_driver(profile):
    options = Options()
    options.binary_location = os.environ.get('CHROME_BIN', '/usr/bin/google-chrome')
    options.add_argument('--headless=new')
    options.add_argument('--no-sandbox')
    options.add_argument('--disable-dev-shm-usage')
    options.add_argument('--window-size=1280,900')
    options.add_argument(f'--user-data-dir={profile}')
    return webdriver.Chrome(options=options)


def run():
    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_port}/events/'
    with tempfile.TemporaryDirectory(prefix='lk-resolver-browser-') as profile:
        driver = create_driver(profile)
        wait = WebDriverWait(driver, 12)
        try:
            Handler.reset(active_event_id='xmas-2027', delay_next_api=1.2)
            driver.get(base)
            wait.until(EC.visibility_of_element_located((By.ID, 'app-initial-loader')))
            assert 'Loy Krathong' not in driver.find_element(By.TAG_NAME, 'body').text
            assert 'Christmas & New Year 2027' not in driver.find_element(By.TAG_NAME, 'body').text
            assert not driver.find_element(By.ID, 'view-home').is_displayed()
            wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-xmas').get_attribute('class').split())
            assert Handler.count('/api/festival') == 0
            assert Handler.count('/api/templates') == 0
            assert Handler.count('/api/realtime/poll') == 0
            assert driver.execute_script('return window.__rafCount') == 0

            with Handler.lock:
                Handler.active_event_id = 'loykrathong'
            wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-home').get_attribute('class').split())
            assert Handler.count('/api/festival') == 1
            assert Handler.count('/api/templates') == 1
            wait.until(lambda d: Handler.count('/api/realtime/poll') > 0)
            wait.until(lambda d: d.execute_script('return window.__rafCount') > 1)

            with Handler.lock:
                Handler.active_event_id = 'xmas-2027'
            wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-xmas').get_attribute('class').split())
            poll_count_when_xmas = Handler.count('/api/realtime/poll')
            frame_count_when_xmas = driver.execute_script('return window.__rafCount')
            time.sleep(5.2)
            assert Handler.count('/api/realtime/poll') == poll_count_when_xmas
            assert driver.execute_script('return window.__rafCount') == frame_count_when_xmas
            assert driver.execute_script("return document.getElementById('home-hero-canvas').getContext('2d').getImageData(1, 1, 1, 1).data[3]") == 0

            with Handler.lock:
                Handler.active_event_id = 'loykrathong'
                Handler.delay_festival_seconds = 6.5
            wait.until(lambda d: Handler.count('/api/festival') > 1)
            with Handler.lock:
                Handler.active_event_id = 'xmas-2027'
                Handler.delay_festival_seconds = 0
            wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-xmas').get_attribute('class').split())
            time.sleep(2)
            assert not driver.find_element(By.ID, 'view-home').is_displayed()
            assert Handler.count('/api/realtime/poll') == poll_count_when_xmas
            assert not driver.find_element(By.ID, 'view-home').is_displayed()

            driver.refresh()
            wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-xmas').get_attribute('class').split())
            Handler.reset(active_event_id='xmas-2027', fail_next_active=True)
            driver.refresh()
            wait.until(EC.visibility_of_element_located((By.ID, 'app-loading-retry')))
            assert not driver.find_element(By.ID, 'view-home').is_displayed()
            driver.find_element(By.ID, 'app-loading-retry').click()
            wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-xmas').get_attribute('class').split())
            assert Handler.count('/api/festival') == 0
            assert Handler.count('/api/templates') == 0
            print('PASS resolver waits for Active Event, switches Xmas/Loy both ways, stops Loy realtime while Xmas is active, and retries without fallback')
        finally:
            driver.quit()
            server.shutdown()
            server.server_close()


if __name__ == '__main__':
    run()
