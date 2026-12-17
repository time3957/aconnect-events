#!/usr/bin/env python3
"""Admin route is independent of Public Event resolution and management selection."""
import json
import mimetypes
import os
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select, WebDriverWait

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / 'frontend'
FESTIVAL = {
    'id': 'fest_loy_krathong_v1', 'title': 'Loy Krathong Online', 'subtitle': 'Loy',
    'startAt': '2026-11-01T00:00:00.000Z', 'endAt': '2027-12-31T23:59:59.000Z',
    'status': 'OPEN', 'settings': {'requireEventCode': False, 'maxReleasesPerTypePerGuest': 1,
    'maxSceneObjectsDesktop': 32, 'maxSceneObjectsMobile': 16, 'animationDurationSec': 90,
    'myReleasePrioritySec': 90, 'dataRetentionDays': 90, 'autoApproveAvatar': False,
    'privacyNoticeText': ''}}


class Handler(BaseHTTPRequestHandler):
    active_event_id = 'xmas-2027'
    calls = []
    audit_scopes = []
    moderation_pages = []
    dashboard_delay = 0
    dashboard_calls = 0

    def log_message(self, *_):
        pass

    def respond(self, status, payload, headers=None):
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        for key, value in (headers or {}).items(): self.send_header(key, value)
        self.end_headers()
        try: self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError): pass

    def is_admin(self):
        return 'lk_admin_token=fixture' in self.headers.get('Cookie', '')

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        if path == '/events':
            self.send_response(308); self.send_header('Location', '/events/'); self.end_headers(); return
        if path.startswith('/events/api/'):
            path = path[len('/events'):]
            type(self).calls.append(('GET', path))
            if path == '/api/events/active':
                return self.respond(200, {'ok': True, 'activeEventId': type(self).active_event_id})
            if path.startswith('/api/admin/') and not self.is_admin():
                return self.respond(401, {'ok': False, 'error': 'Admin login required'})
            if path == '/api/admin/global-settings':
                return self.respond(200, {'ok': True, 'activeEventId': type(self).active_event_id,
                    'events': [{'id':'loykrathong','label':'Loy Krathong','moduleStatus':'READY'},
                               {'id':'xmas-2027','label':'Christmas & New Year 2027','moduleStatus':'PLACEHOLDER'}]})
            if path == '/api/admin/audit-logs':
                params = parse_qs(parsed.query)
                scope = params.get('scope', ['all'])[0]
                event_id = params.get('eventId', [None])[0]
                type(self).audit_scopes.append((scope, event_id))
                entries = []
                if scope == 'global': entries = [{'id':'global-fixture','action':'PUBLISH_EVENT','targetId':'loykrathong','adminUsername':'admin','createdAt':'2026-12-01T00:00:00Z','eventScope':'global','eventId':None,'details':{'previousActiveEventId':'xmas-2027','activeEventId':'loykrathong'}}]
                if scope == 'unclassified': entries = [{'id':'legacy-fixture','action':'LEGACY','targetId':'unknown','adminUsername':'old','createdAt':'2026-11-01T00:00:00Z','eventScope':'unclassified_legacy','eventId':None,'classification':'unclassified_legacy'}]
                return self.respond(200, {'ok':True,'logs':entries,'total':len(entries),'limit':50,'offset':0,'scope':scope,'eventId':event_id})
            if path == '/api/admin/dashboard':
                type(self).dashboard_calls += 1
                call_number = type(self).dashboard_calls
                delay = type(self).dashboard_delay
                type(self).dashboard_delay = 0
                if delay: time.sleep(delay)
                participants = 999 if call_number == 1 else 42
                return self.respond(200, {'ok': True, 'dashboard': {'uniqueParticipants': participants}, 'auditLogs': []})
            if path == '/api/admin/settings': return self.respond(200, {'ok': True, 'festival': FESTIVAL})
            if path == '/api/admin/templates': return self.respond(200, {'ok': True, 'templates': []})
            if path.startswith('/api/admin/releases'):
                params = parse_qs(parsed.query)
                page = int(params.get('page', ['1'])[0])
                page_size = int(params.get('pageSize', ['50'])[0])
                type(self).moderation_pages.append(page)
                return self.respond(200, {'ok': True, 'page': page, 'pageSize': page_size, 'total': 125, 'releases': []})
            if path.startswith('/api/admin/participation'): return self.respond(200, {'ok': True, 'reports': []})
            return self.respond(200, {'ok': True, 'items': [], 'stats': {}, 'auditLogs': []})
        relative = path[len('/events/'): ] if path.startswith('/events/') else ''
        file_path = (FRONTEND / relative).resolve() if relative else FRONTEND / 'index.html'
        if not file_path.is_file() or (FRONTEND not in file_path.parents and file_path != FRONTEND / 'index.html'):
            file_path = FRONTEND / 'index.html'
        body = file_path.read_bytes()
        if file_path.name == 'index.html': body = body.decode().replace('__APP_BASE_PATH__', '/events').encode()
        self.send_response(200); self.send_header('Content-Type', mimetypes.guess_type(file_path.name)[0] or 'application/octet-stream')
        self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)

    def do_POST(self):
        path = urlparse(self.path).path
        if path.startswith('/events/'): path = path[len('/events'):]
        type(self).calls.append(('POST', path))
        if path == '/api/admin/login':
            return self.respond(200, {'ok': True, 'admin': {'id':'admin-fixture','username':'admin'}},
                {'Set-Cookie':'lk_admin_token=fixture; Path=/events/; HttpOnly; SameSite=Lax'})
        if path == '/api/admin/logout':
            return self.respond(200, {'ok': True})
        return self.respond(200, {'ok': True})

    def do_PATCH(self):
        path = urlparse(self.path).path
        if path.startswith('/events/'): path = path[len('/events'):]
        length = int(self.headers.get('Content-Length', 0)); body = json.loads(self.rfile.read(length) or b'{}')
        type(self).calls.append(('PATCH', path, body))
        if not self.is_admin(): return self.respond(401, {'ok': False, 'error':'Admin login required'})
        if path == '/api/admin/global-settings':
            type(self).active_event_id = body.get('activeEventId')
            return self.respond(200, {'ok': True, 'activeEventId': type(self).active_event_id,
                'events': [{'id':'loykrathong','label':'Loy Krathong','moduleStatus':'READY'},
                           {'id':'xmas-2027','label':'Christmas & New Year 2027','moduleStatus':'PLACEHOLDER'}]})
        return self.respond(200, {'ok': True, 'festival': FESTIVAL})


def run():
    Handler.active_event_id = 'xmas-2027'; Handler.calls = []; Handler.audit_scopes = []; Handler.moderation_pages = []; Handler.dashboard_calls = 0
    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with tempfile.TemporaryDirectory(prefix='lk-admin-route-') as profile:
        options = Options(); options.binary_location = os.environ.get('CHROME_BIN', '/usr/bin/google-chrome')
        options.add_argument('--headless=new'); options.add_argument('--no-sandbox'); options.add_argument('--disable-dev-shm-usage')
        options.add_argument('--window-size=1440,1000'); options.add_argument(f'--user-data-dir={profile}')
        driver = webdriver.Chrome(options=options); wait = WebDriverWait(driver, 15)
        base = f'http://127.0.0.1:{server.server_port}/events/'
        try:
            driver.get(base + 'admin')
            wait.until(EC.visibility_of_element_located((By.ID, 'admin-login-panel')))
            assert sum(1 for method, path, *_ in Handler.calls if path == '/api/events/active') == 0
            assert any(path == '/api/admin/global-settings' for _, path, *_ in Handler.calls)
            driver.find_element(By.ID, 'input-admin-username').send_keys('admin')
            driver.find_element(By.ID, 'input-admin-password').send_keys('fixture')
            driver.find_element(By.CSS_SELECTOR, '#form-admin-login button[type="submit"]').click()
            wait.until(EC.visibility_of_element_located((By.ID, 'admin-workspace-panel')))
            wait.until(lambda d: d.find_element(By.ID, 'admin-overview-panel').is_displayed())
            assert not any(path in ('/api/admin/dashboard', '/api/admin/settings', '/api/admin/templates') or path.startswith('/api/admin/releases') for _, path, *_ in Handler.calls)
            wait.until(lambda d: d.find_element(By.ID, 'adm-active-event').get_attribute('value') == 'xmas-2027')
            assert driver.find_element(By.ID, 'adm-event-status-loykrathong').text == 'READY'
            assert driver.find_element(By.ID, 'adm-event-status-xmas-2027').text == 'PLACEHOLDER'

            Handler.dashboard_delay = 0.7
            driver.find_element(By.ID, 'btn-admin-manage-loykrathong').click()
            wait.until(lambda d: d.find_element(By.ID, 'admin-festival-management-panel').is_displayed())
            wait.until(lambda d: d.find_element(By.ID, 'adm-panel-dashboard').is_displayed())
            assert sum(1 for method, path, *_ in Handler.calls if method == 'GET' and path == '/api/admin/dashboard') == 1
            assert not any(path in ('/api/admin/settings', '/api/admin/templates') or path.startswith('/api/admin/releases') for _, path, *_ in Handler.calls)
            Select(driver.find_element(By.ID, 'adm-management-event')).select_by_value('xmas-2027')
            wait.until(EC.visibility_of_element_located((By.ID, 'adm-xmas-placeholder')))
            time.sleep(0.8)
            value_after_cancel = driver.execute_script("return document.getElementById('adm-stat-participants').textContent")
            assert value_after_cancel == '—', f'an aborted Loy response must not render into the next Event context: value={value_after_cancel!r}, calls={Handler.dashboard_calls}'
            Select(driver.find_element(By.ID, 'adm-management-event')).select_by_value('loykrathong')
            wait.until(lambda d: driver.find_element(By.ID, 'adm-stat-participants').text == '42')
            assert Handler.dashboard_calls == 2, 'aborted panel data must not be marked as loaded'

            driver.find_element(By.ID, 'btn-adm-tab-settings').click()
            wait.until(lambda d: d.find_element(By.ID, 'adm-panel-settings').is_displayed())
            assert sum(1 for method, path, *_ in Handler.calls if method == 'GET' and path == '/api/admin/settings') == 1
            driver.find_element(By.ID, 'btn-adm-tab-templates').click()
            wait.until(lambda d: d.find_element(By.ID, 'adm-panel-templates').is_displayed())
            assert sum(1 for method, path, *_ in Handler.calls if method == 'GET' and path == '/api/admin/templates') == 1
            driver.find_element(By.ID, 'btn-adm-tab-moderation').click()
            wait.until(lambda d: d.find_element(By.ID, 'adm-panel-moderation').is_displayed())
            wait.until(lambda _: Handler.moderation_pages == [1])
            driver.find_element(By.ID, 'btn-adm-moderation-next').click()
            wait.until(lambda _: Handler.moderation_pages == [1, 2])
            assert driver.find_element(By.ID, 'adm-moderation-page').text.startswith('หน้า 2')

            driver.find_element(By.ID, 'btn-admin-nav-overview').click()
            wait.until(lambda d: d.find_element(By.ID, 'admin-overview-panel').is_displayed())
            # Publishing is saved through the global endpoint before its confirmed state is reflected.
            Select(driver.find_element(By.ID, 'adm-active-event')).select_by_value('loykrathong')
            driver.find_element(By.ID, 'btn-admin-save-active-event').click()
            wait.until(EC.alert_is_present())
            driver.switch_to.alert.dismiss()
            assert Handler.active_event_id == 'xmas-2027', 'canceling Active Event confirmation must not publish'
            assert driver.find_element(By.ID, 'adm-active-event').get_attribute('value') == 'xmas-2027'
            Select(driver.find_element(By.ID, 'adm-active-event')).select_by_value('loykrathong')
            driver.find_element(By.ID, 'btn-admin-save-active-event').click()
            wait.until(EC.alert_is_present())
            driver.switch_to.alert.accept()
            wait.until(lambda _: any(method == 'PATCH' and path == '/api/admin/global-settings' for method, path, *_ in Handler.calls))
            wait.until(lambda d: 'Loy Krathong' in d.find_element(By.ID, 'adm-active-event-status').text)
            assert Handler.active_event_id == 'loykrathong'
            assert sum(1 for method, path, *_ in Handler.calls if method == 'GET' and path == '/api/admin/global-settings') >= 3, 'save must be read back from the Backend'

            settings_calls_before_xmas = sum(1 for method, path, *_ in Handler.calls if method == 'GET' and path == '/api/admin/settings')
            driver.find_element(By.ID, 'btn-admin-manage-xmas').click()
            wait.until(EC.visibility_of_element_located((By.ID, 'adm-xmas-placeholder')))
            assert not driver.find_element(By.ID, 'admin-loy-management').is_displayed()
            assert sum(1 for method, path, *_ in Handler.calls if method == 'GET' and path == '/api/admin/settings') == settings_calls_before_xmas
            assert Handler.active_event_id == 'loykrathong'

            driver.find_element(By.ID, 'btn-admin-nav-audit').click()
            wait.until(lambda d: d.find_element(By.ID, 'admin-audit-panel').is_displayed())
            assert not driver.find_element(By.ID, 'admin-loy-management').is_displayed()
            assert 'section=audit' in driver.current_url

            assert not any(method == 'PATCH' and path == '/api/admin/settings' for method, path, *_ in Handler.calls)
            driver.refresh()
            wait.until(EC.visibility_of_element_located((By.ID, 'admin-workspace-panel')))
            wait.until(lambda d: d.find_element(By.ID, 'admin-audit-panel').is_displayed())
            assert Handler.active_event_id == 'loykrathong'
            driver.get(base + 'admin?manage=xmas-2027')
            wait.until(EC.visibility_of_element_located((By.ID, 'adm-xmas-placeholder')))
            assert not driver.find_element(By.ID, 'admin-loy-management').is_displayed()
            assert Handler.active_event_id == 'loykrathong'
            driver.find_element(By.ID, 'btn-admin-home').click()
            wait.until(lambda d: d.find_element(By.ID, 'view-home').is_displayed())
            driver.back()
            wait.until(EC.visibility_of_element_located((By.ID, 'adm-xmas-placeholder')))
            driver.find_element(By.ID, 'btn-admin-nav-overview').click()
            wait.until(lambda d: d.find_element(By.ID, 'admin-overview-panel').is_displayed())
            driver.find_element(By.ID, 'btn-admin-global-audit').click()
            wait.until(lambda d: 'Global' in d.find_element(By.ID, 'adm-audit-logs-list').text)
            assert 'xmas-2027 → loykrathong' in driver.find_element(By.ID, 'adm-audit-logs-list').text
            Select(driver.find_element(By.ID, 'adm-audit-scope')).select_by_value('unclassified')
            wait.until(lambda d: 'Unclassified Legacy' in d.find_element(By.ID, 'adm-audit-logs-list').text)
            Select(driver.find_element(By.ID, 'adm-audit-scope')).select_by_value('event:xmas-2027')
            wait.until(lambda d: 'ไม่มีประวัติ' in d.find_element(By.ID, 'adm-audit-pagination').text)
            assert ('event', 'xmas-2027') in Handler.audit_scopes
            driver.set_window_size(390, 844)
            driver.find_element(By.ID, 'btn-admin-nav-overview').click()
            wait.until(lambda d: d.execute_script("return getComputedStyle(document.getElementById('admin-main-navigation')).display") == 'grid')
            assert driver.execute_script("return [...document.querySelectorAll('#admin-main-navigation button')].every(button => button.getBoundingClientRect().height >= 44)")
            print('PASS Admin Overview, on-demand menu loading, moderation pagination, event separation, audit scopes, and browser history')
        finally:
            driver.quit(); server.shutdown(); server.server_close()


if __name__ == '__main__': run()
