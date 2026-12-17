#!/usr/bin/env python3
"""Browser regression for globally selected event pages using an in-memory API fixture."""
import json
import mimetypes
import os
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select, WebDriverWait

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / 'frontend'

FESTIVAL = {
    'id': 'fest_loy_krathong_v1',
    'title': 'Loy Krathong Online — Aconnect คืนแห่งคำอธิษฐาน',
    'subtitle': 'เทศกาลลอยกระทงและปล่อยโคมลอยออนไลน์ภายในองค์กร',
    'startAt': '2026-11-01T00:00:00.000Z',
    'endAt': '2026-12-31T23:59:59.000Z',
    'status': 'OPEN',
    'selectedLandingPage': 'loykrathong',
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
    selected_page = 'loykrathong'
    seq = 0
    events = []
    admin_settings = json.loads(json.dumps(FESTIVAL))

    def log_message(self, *_):
        pass

    def respond(self, status, payload, headers=None):
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def is_admin(self):
        return 'lk_admin_token=fixture' in self.headers.get('Cookie', '')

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
            if path == '/api/events/active':
                active_id = 'xmas-2027' if type(self).selected_page == 'xmas' else 'loykrathong'
                return self.respond(200, {'ok': True, 'activeEventId': active_id, 'events': [
                    {'id':'loykrathong','label':'Loy Krathong','moduleStatus':'READY'},
                    {'id':'xmas-2027','label':'Christmas & New Year 2027','moduleStatus':'PLACEHOLDER'}]})
            if path == '/api/festival':
                festival = json.loads(json.dumps(FESTIVAL))
                festival['selectedLandingPage'] = type(self).selected_page
                return self.respond(200, {'ok': True, 'festival': festival, 'accessGranted': True,
                                          'guestSession': {}, 'stats': {'krathongCount': 0, 'lanternCount': 0,
                                          'onlineViewers': 1, 'totalHearts': 0}})
            if path == '/api/templates':
                return self.respond(200, {'ok': True, 'templates': []})
            if path == '/api/realtime/poll':
                since = int(__import__('urllib.parse').parse.parse_qs(parsed.query).get('since', ['0'])[0])
                events = [event for event in type(self).events if event['seq'] > since]
                return self.respond(200, {'ok': True, 'events': events, 'currentSeq': type(self).seq,
                                          'epoch': 'fixture-event-pages', 'stats': {}})
            if path.startswith('/api/admin/'):
                if not self.is_admin():
                    return self.respond(401, {'ok': False, 'error': 'Admin login required'})
                if path == '/api/admin/dashboard':
                    return self.respond(200, {'ok': True, 'dashboard': {}, 'auditLogs': []})
                if path == '/api/admin/global-settings':
                    active_id = 'xmas-2027' if type(self).selected_page == 'xmas' else 'loykrathong'
                    return self.respond(200, {'ok': True, 'activeEventId': active_id, 'events': [
                        {'id':'loykrathong','label':'Loy Krathong','moduleStatus':'READY'},
                        {'id':'xmas-2027','label':'Christmas & New Year 2027','moduleStatus':'PLACEHOLDER'}]})
                if path == '/api/admin/settings':
                    festival = json.loads(json.dumps(type(self).admin_settings))
                    festival['selectedLandingPage'] = type(self).selected_page
                    return self.respond(200, {'ok': True, 'festival': festival})
                if path == '/api/admin/templates':
                    return self.respond(200, {'ok': True, 'templates': []})
                if path.startswith('/api/admin/releases'):
                    return self.respond(200, {'ok': True, 'releases': []})
                return self.respond(200, {'ok': True, 'reports': [], 'auditLogs': []})
            if path == '/api/releases/live':
                return self.respond(200, {'ok': True, 'items': [], 'stats': {}, 'meta': {}})
            return self.respond(200, {'ok': True, 'events': [], 'currentSeq': type(self).seq,
                                      'epoch': 'fixture-event-pages', 'stats': {}})

        relative = path[len('/events/'): ] if path.startswith('/events/') else ''
        file_path = (FRONTEND / relative).resolve() if relative else FRONTEND / 'index.html'
        if not file_path.is_file() or FRONTEND not in file_path.parents and file_path != FRONTEND / 'index.html':
            file_path = FRONTEND / 'index.html'
        body = file_path.read_bytes()
        if file_path.name == 'index.html':
            body = body.decode().replace('__APP_BASE_PATH__', '/events').encode()
        self.send_response(200)
        self.send_header('Content-Type', mimetypes.guess_type(file_path.name)[0] or 'application/octet-stream')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        path = urlparse(self.path).path
        if path.startswith('/events/'):
            path = path[len('/events'):]
        length = int(self.headers.get('Content-Length', 0))
        payload = json.loads(self.rfile.read(length) or b'{}')
        if path == '/api/admin/login':
            return self.respond(200, {'ok': True, 'admin': {'id': 'fixture-admin', 'username': 'admin'}},
                                {'Set-Cookie': 'lk_admin_token=fixture; Path=/events/; HttpOnly; SameSite=Lax'})
        return self.respond(200, {'ok': True})

    def do_PATCH(self):
        path = urlparse(self.path).path
        if path.startswith('/events/'):
            path = path[len('/events'):]
        length = int(self.headers.get('Content-Length', 0))
        payload = json.loads(self.rfile.read(length) or b'{}')
        if path != '/api/admin/global-settings' or not self.is_admin():
            return self.respond(401, {'ok': False, 'error': 'Admin login required'})
        type(self).selected_page = 'xmas' if payload.get('activeEventId') == 'xmas-2027' else 'loykrathong'
        type(self).seq += 1
        type(self).events.append({
            'event': 'platform:active-event:updated',
            'data': {'activeEventId': payload.get('activeEventId')},
            'seq': type(self).seq,
            'epoch': 'fixture-event-pages',
        })
        festival = json.loads(json.dumps(type(self).admin_settings))
        return self.respond(200, {'ok': True, 'activeEventId': payload.get('activeEventId')})


def main():
    Handler.selected_page = 'loykrathong'
    Handler.seq = 0
    Handler.events = []
    Handler.admin_settings = json.loads(json.dumps(FESTIVAL))
    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    with tempfile.TemporaryDirectory(prefix='lk-event-pages-') as profile:
        def create_driver(profile_name):
            profile_path = Path(profile) / profile_name
            profile_path.mkdir()
            options = Options()
            options.binary_location = os.environ.get('CHROME_BIN', '/usr/bin/google-chrome')
            options.add_argument('--headless=new')
            options.add_argument('--no-sandbox')
            options.add_argument('--disable-dev-shm-usage')
            options.add_argument('--window-size=1440,1000')
            options.add_argument(f'--user-data-dir={profile_path}')
            return webdriver.Chrome(options=options)

        driver = create_driver('admin')
        visitor = create_driver('visitor')
        wait = WebDriverWait(driver, 12)
        visitor_wait = WebDriverWait(visitor, 12)
        base = f'http://127.0.0.1:{server.server_port}/events/'
        try:
            driver.get(base)
            wait.until(EC.invisibility_of_element_located((By.ID, 'view-xmas')))
            assert 'hidden' not in driver.find_element(By.ID, 'view-home').get_attribute('class').split()

            # This visitor has an independent browser profile and no Admin cookie.
            visitor.get(base)
            visitor_wait.until(EC.invisibility_of_element_located((By.ID, 'view-xmas')))
            assert 'hidden' not in visitor.find_element(By.ID, 'view-home').get_attribute('class').split()

            driver.find_element(By.ID, 'btn-nav-more').click()
            wait.until(EC.element_to_be_clickable((By.ID, 'btn-nav-admin')))
            driver.find_element(By.ID, 'btn-nav-admin').click()
            wait.until(EC.visibility_of_element_located((By.ID, 'admin-login-panel')))
            driver.find_element(By.ID, 'input-admin-username').send_keys('fixture-admin')
            driver.find_element(By.ID, 'input-admin-password').send_keys('fixture-password')
            driver.find_element(By.CSS_SELECTOR, '#form-admin-login button[type="submit"]').click()
            wait.until(EC.visibility_of_element_located((By.ID, 'admin-workspace-panel')))
            Select(driver.find_element(By.ID, 'adm-active-event')).select_by_value('xmas-2027')
            driver.find_element(By.ID, 'btn-admin-save-active-event').click()
            wait.until(lambda _: Handler.selected_page == 'xmas')

            visitor_wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-xmas').get_attribute('class').split())
            assert 'Christmas & New Year 2027' in visitor.find_element(By.ID, 'view-xmas').text
            assert visitor.title == 'Christmas & New Year 2027 | Event'
            visitor.refresh()
            visitor_wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-xmas').get_attribute('class').split())

            driver.find_element(By.ID, 'btn-admin-home').click()
            wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-xmas').get_attribute('class').split())
            assert 'Christmas & New Year 2027' in driver.find_element(By.ID, 'view-xmas').text
            assert driver.title == 'Christmas & New Year 2027 | Event'

            driver.execute_script('window.open(arguments[0], "_blank")', base)
            driver.switch_to.window(driver.window_handles[-1])
            wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-xmas').get_attribute('class').split())
            assert Handler.selected_page == 'xmas'

            driver.find_element(By.ID, 'btn-xmas-admin').click()
            wait.until(EC.visibility_of_element_located((By.ID, 'admin-workspace-panel')))
            Select(driver.find_element(By.ID, 'adm-active-event')).select_by_value('loykrathong')
            driver.find_element(By.ID, 'btn-admin-save-active-event').click()
            wait.until(lambda _: Handler.selected_page == 'loykrathong')

            visitor_wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-home').get_attribute('class').split())
            assert 'hidden' in visitor.find_element(By.ID, 'view-xmas').get_attribute('class').split()
            assert 'Loy Krathong Online' in visitor.title
            visitor.refresh()
            visitor_wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-home').get_attribute('class').split())

            driver.switch_to.window(driver.window_handles[0])
            wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-home').get_attribute('class').split())
            driver.refresh()
            wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-home').get_attribute('class').split())
            assert 'hidden' in driver.find_element(By.ID, 'view-xmas').get_attribute('class').split()
            assert 'Loy Krathong Online' in driver.title
            print('PASS Admin switches Loy Krathong ↔ Xmas; independent visitor session receives both realtime changes; both sessions retain selection after refresh; fixture data isolation verified')
        finally:
            driver.quit()
            visitor.quit()
            server.shutdown()
            server.server_close()


if __name__ == '__main__':
    main()
