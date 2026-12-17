#!/usr/bin/env python3
"""Validate the proposed prefix proxy on an isolated loopback Nginx instance."""
import json
import os
import secrets
import subprocess
import struct
import time
import urllib.request
from pathlib import Path

from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

import browser_e2e_test as e
import phase4_uat_test as uat
import phase3_admin_finalization as admin_helper

ROOT = Path(__file__).resolve().parents[1]


def run():
    if os.environ.get('LK_MONGO_TEST_MODE') != 'loykrathong_db_prelaunch':
        raise RuntimeError('Explicit pre-launch MongoDB opt-in required')
    os.umask(0o077)
    run_id = f"run_{int(time.time()*1000):x}_{secrets.token_hex(6)}"
    os.environ.update({'NODE_ENV': 'test', 'LK_TEST_RUN_ID': run_id})
    root = ROOT / 'storage' / 'test-runs' / run_id
    output_dir = ROOT / 'docs' / 'verification' / 'phase4' / run_id
    pre = e.mongo_safety_action('preflight')
    root.mkdir(parents=True, exist_ok=False)
    output_dir.mkdir(parents=True, exist_ok=False)
    for name in ('client', 'proxy', 'fastcgi', 'uwsgi', 'scgi', 'downloads'):
        (root / name).mkdir()
    e.stage_retained_test_avatars(root, run_id)
    server = log = proxy = proxy_log = driver = None
    baseline = None
    result = {'status': 'FAILED', 'testRunId': run_id, 'checks': []}
    try:
        server, log, base = e.start_isolated_server(root)
        baseline = e.mongo_safety_action('baseline')
        upstream_port = int(base.rsplit(':', 1)[1])
        for path in ('/', '/loykrathong/'):
            with urllib.request.urlopen(base + path, timeout=5) as response:
                html = response.read().decode()
                assert response.status == 200 and 'app-base-path" content="/loykrathong"' in html
        result['checks'].append('root and canonical prefix serve HTML with configured base path')
        proxy_port = e.free_loopback_port()
        snippet = (ROOT / 'docs' / 'verification' / 'phase4' / 'nginx-uat-snippet.conf').read_text().replace('127.0.0.1:3210', f'127.0.0.1:{upstream_port}')
        (root / 'candidate.conf').write_text(snippet)
        config = (f'daemon off; master_process off; pid {root}/nginx.pid; error_log {root}/nginx-error.log notice; events {{ worker_connections 128; }}\n'
                  f'http {{ access_log off; client_body_temp_path {root}/client; proxy_temp_path {root}/proxy; '
                  f'fastcgi_temp_path {root}/fastcgi; uwsgi_temp_path {root}/uwsgi; scgi_temp_path {root}/scgi; '
                  f'server {{ listen 127.0.0.1:{proxy_port}; include {root}/candidate.conf; }} }}\n')
        (root / 'nginx.conf').write_text(config)
        check = subprocess.run(['nginx', '-t', '-p', str(root) + '/', '-c', str(root / 'nginx.conf')], capture_output=True, text=True)
        assert check.returncode == 0
        result['checks'].append('isolated Nginx configuration syntax')
        proxy_log = (root / 'nginx-process.log').open('w')
        proxy = subprocess.Popen(['nginx', '-p', str(root) + '/', '-c', str(root / 'nginx.conf')], stdout=proxy_log, stderr=subprocess.STDOUT)
        proxy_base = f'http://127.0.0.1:{proxy_port}'
        for _ in range(50):
            if proxy.poll() is not None: raise RuntimeError('isolated proxy exited early')
            try:
                with urllib.request.urlopen(proxy_base + '/loykrathong/', timeout=1) as response:
                    html = response.read().decode()
                    csp = response.headers.get('Content-Security-Policy', '')
                    if response.status == 200: break
            except OSError: time.sleep(.1)
        else: raise RuntimeError('isolated proxy did not start')
        assert 'view-creator' in html and 'cdn.tailwindcss.com' in csp
        for path in ('src/styles.css', 'src/main.js', 'src/assets/mascot_cutout.webp', 'api/festival', 'api/realtime/poll?since=0'):
            with urllib.request.urlopen(proxy_base + '/loykrathong/' + path, timeout=5) as response:
                assert response.status == 200
        result['checks'].append('prefix HTML, CSS, JavaScript, asset, API and polling through loopback proxy')
        driver = uat.browser(root / 'chrome-proxy', root / 'downloads')
        wait = WebDriverWait(driver, 30)
        driver.get(proxy_base + '/loykrathong/')
        wait.until(lambda d: d.execute_script('return window.__uatWsOpens>=1'))
        wait.until(lambda d: 'เชื่อมต่อระบบสด' in d.find_element(By.ID, 'nav-connection-status').text)
        wait.until(lambda d: d.execute_script("return parseFloat(getComputedStyle(document.getElementById('btn-nav-home')).borderRadius)>0"))
        driver.execute_script("window.__proxySse=false;const s=new EventSource('/loykrathong/api/realtime/stream');s.onopen=()=>window.__proxySse=true;window.__proxyStream=s")
        wait.until(lambda d: d.execute_script('return window.__proxySse'))
        urls = driver.execute_script("return {ws:window.__uatWsUrls,resources:performance.getEntriesByType('resource').map(x=>x.name).filter(x=>x.startsWith(location.origin+'/'))}")
        assert any('/loykrathong/ws' in x for x in urls['ws'])
        assert all(x.startswith(proxy_base + '/loykrathong/') for x in urls['resources'])
        assert driver.save_screenshot(str(output_dir / 'proxy-home.png'))
        result['checks'].append('Chrome assets, styling, API, WebSocket and SSE through loopback proxy')
        source = r"""
        const {MongoClient}=require('mongodb');(async()=>{const c=new MongoClient(process.env.MONGO_URI);try{await c.connect();const x=await c.db(process.env.MONGO_DB_NAME).collection('releases').findOne({testRunId:'run_1a1aa4aa6c7_1e676dbb513a',visibility:'PUBLIC',moderationStatus:'APPROVED',lookupCode:{$type:'string'}},{projection:{id:1,lookupCode:1,nickname:1}});if(!x)throw Error('fixture missing');process.stdout.write(JSON.stringify({id:x.id,code:x.lookupCode,nickname:x.nickname}))}finally{await c.close()}})().catch(()=>process.exit(1));
"""
        fixture = json.loads(admin_helper.node(source, os.environ.copy()))
        driver.get(proxy_base + '/loykrathong/?release=' + fixture['id'])
        wait.until(lambda d: d.find_element(By.ID, 'modal-release-detail').is_displayed())
        assert fixture['nickname'] in driver.find_element(By.ID, 'modal-release-detail').text
        driver.get(proxy_base + '/loykrathong/')
        wait.until(lambda d: d.execute_script('return window.__uatWsOpens>=1'))
        result['checks'].append('release detail deep link and refresh work under canonical prefix')
        uat.lookup_ui(driver, wait, fixture['code'])
        assert fixture['nickname'] in driver.find_element(By.ID, 'lookup-summary').text
        driver.find_element(By.ID, 'btn-lookup-live').click()
        wait.until(lambda d: d.find_element(By.ID, 'view-live').is_displayed())
        wait.until(lambda d: fixture['nickname'] in d.find_element(By.ID, 'live-quick-strip').text)
        assert driver.save_screenshot(str(output_dir / 'proxy-live-lookup.png'))
        result['checks'].append('public lookup and view in Live through loopback proxy')
        driver.set_window_size(390, 844)
        item = next(x for x in driver.find_elements(By.CSS_SELECTOR, '#live-quick-strip button') if fixture['nickname'] in x.text)
        item.click()
        wait.until(lambda d: d.find_element(By.ID, 'modal-release-detail').is_displayed())
        driver.find_element(By.ID, 'btn-detail-souvenir').click()
        wait.until(lambda d: d.find_element(By.ID, 'modal-souvenir').is_displayed())
        driver.find_element(By.ID, 'btn-download-souvenir-png').click()
        wait.until(lambda d: bool(list((root / 'downloads').glob('*.png'))))
        image_data = next((root / 'downloads').glob('*.png')).read_bytes()
        assert image_data[:8] == b'\x89PNG\r\n\x1a\n' and struct.unpack('>II', image_data[16:24]) == (720, 900)
        assert driver.save_screenshot(str(output_dir / 'proxy-mobile-souvenir.png'))
        result['checks'].append('mobile viewport souvenir PNG download')
        driver.find_element(By.ID, 'btn-close-souvenir-modal').click()
        owner = uat.api(driver, 'POST', '/api/releases', {'type': 'LANTERN', 'templateId': 'lantern_yipeng_classic', 'nickname': 'Proxy UAT', 'wishText': 'Proxy ownership ' + run_id, 'visibility': 'ANONYMOUS', 'idempotencyKey': run_id + '_owner'})
        assert owner['status'] == 201
        owner_release = owner['data']['release']
        driver.find_element(By.ID, 'btn-nav-my-wishes').click()
        wait.until(lambda d: 'Proxy UAT' in d.find_element(By.ID, 'my-wishes-grid').text)
        card = next(x for x in driver.find_elements(By.CSS_SELECTOR, '#my-wishes-grid > div') if 'Proxy UAT' in x.text)
        expected_date = driver.execute_script("return new Date(arguments[0]).toLocaleString('th-TH')", owner_release['createdAt'])
        assert expected_date in card.text and 'Proxy ownership' in card.text
        card.find_element(By.CSS_SELECTOR, '[data-action="lookup-code"]').click()
        wait.until(lambda d: d.find_element(By.ID, 'modal-lookup').is_displayed())
        assert driver.find_element(By.ID, 'lookup-code-display').text == owner_release['lookupCode']
        driver.find_element(By.ID, 'btn-close-lookup').click()
        result['checks'].append('prefix My Wishes shows owner submission, timestamp and lookup code')
        driver.find_element(By.ID, 'btn-nav-admin').click()
        uat.e.wait_visible(wait, driver, 'admin-login-panel')
        username = driver.find_element(By.ID, 'input-admin-username')
        username.clear()
        username.send_keys('admin_primary')
        driver.find_element(By.ID, 'input-admin-password').send_keys(admin_helper.CREDENTIAL_FILE.read_text().strip())
        driver.find_element(By.ID, 'btn-admin-login-submit').click()
        uat.e.wait_visible(wait, driver, 'admin-workspace-panel')
        assert uat.api(driver, 'GET', '/api/admin/dashboard')['status'] == 200
        driver.find_element(By.ID, 'btn-admin-logout').click()
        uat.e.wait_visible(wait, driver, 'admin-login-panel')
        assert uat.api(driver, 'GET', '/api/admin/dashboard')['status'] == 401
        result['checks'].append('Admin login, protected dashboard and logout remain available under canonical prefix')
        actual = uat.api(driver, 'POST', '/api/releases/lookup', {'code': fixture['code']})
        assert actual['status'] == 200
        ordering = driver.execute_script(r'''
          const r=arguments[0], s=window.__uatSockets.at(-1), epoch=window.__uatEvents.find(x=>x.epoch).epoch;
          const seq=Math.max(...window.__uatEvents.map(x=>x.seq||0))+10000;
          const send=(event,data,n)=>s.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({event,data,seq:n,epoch})}));
          send('festival:release:moderated',{releaseId:r.id,moderationStatus:'HIDDEN'},seq);
          send('festival:release:created',{release:r},seq-1);
          const hidden=!document.getElementById('live-quick-strip').textContent.includes(r.nickname);
          send('festival:release:moderated',{releaseId:r.id,moderationStatus:'APPROVED',release:r},seq+1);
          send('festival:release:moderated',{releaseId:r.id,moderationStatus:'APPROVED',release:r},seq+1);
          return {hidden,visible:[...document.querySelectorAll('#live-quick-strip button')].filter(x=>x.textContent.includes(r.nickname)).length};
        ''', actual['data']['release'])
        assert ordering == {'hidden': True, 'visible': 1}
        result['checks'].append('client-only simulated out-of-order moderation and duplicate events')
        responses, failures = e.get_browser_network(driver, proxy_base)
        local_failures = [x for x in failures if x['url'].startswith(proxy_base)]
        protected_admin_paths = ('/api/admin/dashboard', '/api/admin/settings', '/api/admin/templates')
        expected_unauthorized = [x for x in responses if x['status'] == 401 and any(x['url'].endswith(path) for path in protected_admin_paths)]
        unexpected_http_errors = [x for x in responses if x['status'] >= 400 and x not in expected_unauthorized]
        expected_admin_urls = {x['url'] for x in expected_unauthorized}
        console_errors = [x for x in driver.get_log('browser') if x.get('level') == 'SEVERE']
        unexpected_console_errors = [x for x in console_errors if not (
            '401' in x.get('message', '') and any(url in x.get('message', '') for url in expected_admin_urls)
        )]
        result['browserErrors'] = {
            'localNetwork': len(local_failures), 'http': len(unexpected_http_errors),
            'severeConsole': len(unexpected_console_errors), 'expectedAdmin401': len(expected_unauthorized),
        }
        assert not local_failures and not unexpected_http_errors and not unexpected_console_errors
        result['checks'].append('no local network, HTTP or severe console errors')
        result['status'] = 'PASSED'
    finally:
        if driver: driver.quit()
        if proxy and proxy.poll() is None: proxy.terminate(); proxy.wait(timeout=10)
        if proxy_log: proxy_log.close()
        if server and server.poll() is None: server.terminate(); server.wait(timeout=10)
        if log: log.close()
        if baseline:
            after = e.mongo_safety_action('postflight', {'baseline': baseline['baseline'], 'indexes': pre['indexes']})
            result['records'] = {name: counts.get(run_id, 0) for name, counts in after['runCounts'].items()}
        (root / 'manifest.json').write_text(json.dumps({'testRunId': run_id, 'result': result['status'], 'databaseRecords': result.get('records', {})}, indent=2))
        (output_dir / 'results.json').write_text(json.dumps(result, indent=2))
    print(json.dumps(result))


if __name__ == '__main__':
    run()
