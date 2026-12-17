#!/usr/bin/env python3
"""Desktop/mobile browser smoke for Employee ID and Admin participation report."""
import json
import os
import tempfile
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import Select, WebDriverWait

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / 'frontend'
REPORT = {
    'ok': True,
    'summary': {
        'krathongSubmissions': 2, 'lanternSubmissions': 1, 'totalSubmissions': 3,
        'distinctGuests': 2, 'distinctEmployeeIds': 1, 'submissionsWithEmployeeId': 2,
        'submissionsWithoutEmployeeId': 1, 'totalHearts': 4,
        'byVisibility': {'PUBLIC': 2, 'PRIVATE': 1}, 'byModerationStatus': {'APPROVED': 3},
    },
    'filters': {'from': '2026-11-01', 'to': '2026-11-30'}, 'testMetadataAvailable': False,
}
SUBMISSIONS = {
    'ok': True, 'page': 1, 'pageSize': 25, 'total': 1,
    'submissions': [{
        'createdAt': '2026-11-06T00:00:00.000Z', 'releaseId': 'release-fixture',
        'employeeId': '0012345', 'nickname': 'Guest A', 'type': 'KRATHONG',
        'templateName': 'Fixture Krathong', 'visibility': 'PUBLIC',
        'moderationStatus': 'APPROVED', 'avatarPresent': False, 'heartCount': 4,
        'guestReference': 'guest-fixture-123',
    }],
}
GROUPS = {
    'ok': True, 'page': 1, 'pageSize': 25, 'total': 1,
    'groups': [{'employeeId': '0012345', 'guestCount': 1, 'nickname': 'Guest A',
                'krathongCount': 2, 'lanternCount': 0, 'totalSubmissions': 2,
                'firstSubmissionAt': '2026-11-05T00:00:00.000Z',
                'latestSubmissionAt': '2026-11-06T00:00:00.000Z'}],
}


class Handler(SimpleHTTPRequestHandler):
    requests = []

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(FRONTEND), **kwargs)

    def reply(self, data, status=200, headers=None):
        body = data if isinstance(data, bytes) else json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path
        if path.startswith('/api/'):
            type(self).requests.append(('GET', self.path))
            if path == '/api/festival':
                return self.reply({'ok': True, 'festival': {'id': 'fixture', 'title': 'Fixture', 'status': 'OPEN', 'settings': {}}, 'accessGranted': True, 'guestSession': {}, 'stats': {}})
            if path == '/api/templates':
                return self.reply({'ok': True, 'templates': []})
            if path == '/api/releases/live':
                return self.reply({'ok': True, 'items': [], 'stats': {}, 'meta': {}})
            if path == '/api/realtime/poll':
                return self.reply({'ok': True, 'events': [], 'currentSeq': 0, 'epoch': 'fixture', 'stats': {}})
            if path.startswith('/api/admin/') and 'lk_admin=fixture' not in self.headers.get('Cookie', ''):
                return self.reply({'ok': False, 'error': 'Authentication required'}, 401)
            if path == '/api/admin/dashboard':
                return self.reply({'ok': True, 'dashboard': {}, 'auditLogs': []})
            if path == '/api/admin/settings':
                return self.reply({'ok': True, 'festival': {'settings': {}}})
            if path == '/api/admin/templates':
                return self.reply({'ok': True, 'templates': []})
            if path == '/api/admin/releases':
                return self.reply({'ok': True, 'releases': []})
            if path == '/api/admin/participation/summary':
                return self.reply(REPORT)
            if path == '/api/admin/participation/submissions':
                return self.reply(SUBMISSIONS)
            if path == '/api/admin/participation/groups':
                return self.reply(GROUPS)
            if path.endswith('.csv'):
                name = 'participation-summary.csv' if '/groups.csv' in path else 'participation-submissions.csv'
                headers = {'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': f'attachment; filename="{name}"'}
                row = 'Employee ID,Total\r\n\'0012345,2\r\n' if 'groups.csv' in path else 'Employee ID,Nickname\r\n\'0012345,Guest A\r\n'
                return self.reply(b'\xef\xbb\xbf' + row.encode(), headers=headers)
            return self.reply({'ok': True})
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
        type(self).requests.append(('POST', self.path))
        if path == '/api/admin/login':
            return self.reply({'ok': True}, headers={'Set-Cookie': 'lk_admin=fixture; Path=/; SameSite=Lax'})
        if path == '/api/admin/logout':
            return self.reply({'ok': True})
        return self.reply({'ok': False, 'error': 'Unexpected fixture POST'}, 404)

    def log_message(self, *_):
        pass


def main():
    with tempfile.TemporaryDirectory(prefix='lk-employee-report-') as temp:
        temp = Path(temp)
        Handler.requests = []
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
        options.add_experimental_option('prefs', {'download.default_directory': str(temp), 'download.prompt_for_download': False})
        driver = webdriver.Chrome(options=options)
        try:
            driver.get(f'http://127.0.0.1:{server.server_port}/')
            wait = WebDriverWait(driver, 20)
            driver.find_element(By.ID, 'btn-home-krathong').click()
            wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-creator').get_attribute('class'))
            employee = wait.until(lambda d: d.find_element(By.ID, 'input-employee-id'))
            employee.send_keys('0012345')
            driver.execute_script("document.getElementById('btn-tab-lantern').click()")
            wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'view-creator').get_attribute('class'))
            assert driver.find_element(By.ID, 'input-employee-id').get_attribute('value') == '0012345', 'Employee ID should remain through creator type switch'

            driver.find_element(By.ID, 'btn-nav-admin').click()
            wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'admin-login-panel').get_attribute('class'))
            driver.find_element(By.ID, 'input-admin-username').send_keys('fixture')
            driver.find_element(By.ID, 'input-admin-password').send_keys('fixture')
            driver.find_element(By.ID, 'form-admin-login').submit()
            wait.until(lambda d: 'hidden' not in d.find_element(By.ID, 'admin-workspace-panel').get_attribute('class'))
            driver.find_element(By.ID, 'btn-adm-tab-participation').click()
            wait.until(lambda d: d.find_element(By.ID, 'adm-report-total').text not in ('', '—'))
            assert driver.find_element(By.ID, 'adm-report-total').text == '3'
            assert '0012345' in driver.find_element(By.ID, 'adm-report-submissions-tbody').text
            driver.find_element(By.ID, 'adm-report-employee').send_keys('0012345')
            driver.find_element(By.ID, 'btn-adm-report-apply').click()
            wait.until(lambda d: any('employeeId=0012345' in url for method, url in Handler.requests if method == 'GET'))
            driver.find_element(By.ID, 'btn-adm-report-participants').click()
            Select(driver.find_element(By.ID, 'adm-report-group-mode')).select_by_value('employee')
            wait.until(lambda d: '0012345' in d.find_element(By.ID, 'adm-report-groups-tbody').text)

            driver.find_element(By.ID, 'btn-adm-export-submissions').click()
            driver.find_element(By.ID, 'btn-adm-export-groups').click()
            deadline = time.time() + 10
            while time.time() < deadline and not (temp / 'participation-submissions.csv').exists():
                time.sleep(.1)
            while time.time() < deadline and not (temp / 'participation-summary.csv').exists():
                time.sleep(.1)
            for filename in ('participation-submissions.csv', 'participation-summary.csv'):
                content = (temp / filename).read_bytes()
                assert content.startswith(b'\xef\xbb\xbf') and b"'0012345" in content, f'CSV must preserve BOM and leading zeroes: {filename}'

            driver.set_window_size(390, 844)
            assert driver.find_element(By.ID, 'adm-panel-participation').is_displayed()
            assert driver.find_element(By.ID, 'adm-report-employee').is_displayed()
            print('PASS creator Employee ID, Admin report filters/metrics/grouping, both CSV downloads, desktop/mobile rendering')
        finally:
            driver.quit()
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)


if __name__ == '__main__':
    main()
