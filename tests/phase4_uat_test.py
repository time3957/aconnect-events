#!/usr/bin/env python3
"""Bounded multi-browser checks against the opted-in pre-launch MongoDB."""
import base64
import concurrent.futures
import http.cookiejar
import json
import os
import re
import secrets
import struct
import subprocess
import time
import traceback
import urllib.request
from pathlib import Path

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

import browser_e2e_test as e
import phase3_admin_finalization as admin_helper

ROOT = Path(__file__).resolve().parents[1]


def browser(profile, downloads):
    opts = Options()
    opts.binary_location = '/usr/bin/google-chrome'
    for flag in ('--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--window-size=1440,1000', f'--user-data-dir={profile}'):
        opts.add_argument(flag)
    opts.add_experimental_option('prefs', {'download.default_directory': str(downloads), 'download.prompt_for_download': False})
    opts.set_capability('goog:loggingPrefs', {'browser': 'ALL', 'performance': 'ALL'})
    driver = webdriver.Chrome(options=opts)
    driver.execute_cdp_cmd('Page.addScriptToEvaluateOnNewDocument', {'source': r'''
      window.__uatEvents=[]; window.__uatWsOpens=0; window.__uatWsUrls=[]; window.__uatSockets=[];
      const Native=window.WebSocket;
      function Wrapped(...args){const ws=new Native(...args);window.__uatWsUrls.push(String(args[0]));window.__uatSockets.push(ws);
        ws.addEventListener('open',()=>window.__uatWsOpens++);
        ws.addEventListener('message',e=>{try{window.__uatEvents.push(JSON.parse(e.data));}catch(_){}});return ws;}
      Wrapped.prototype=Native.prototype;Object.setPrototypeOf(Wrapped,Native);window.WebSocket=Wrapped;
    '''})
    return driver


def api(driver, method, path, body=None):
    return driver.execute_async_script(r'''
      const done=arguments[arguments.length-1], method=arguments[0], path=arguments[1], body=arguments[2];
      const prefix=location.pathname.startsWith('/loykrathong/')?'/loykrathong':'';
      fetch(prefix+path,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined})
        .then(async r=>done({status:r.status,data:await r.json()})).catch(e=>done({error:String(e)}));
    ''', method, path, body)


def find_event(driver, event, release_id):
    return driver.execute_script(r'''
      return (window.__uatEvents||[]).find(e=>e.event===arguments[0] && e.data &&
        ((e.data.release&&e.data.release.id===arguments[1])||e.data.releaseId===arguments[1]))||null;
    ''', event, release_id)


def instrument_artwork(driver):
    driver.execute_script(r'''
      window.__uatDraws=[];window.__uatDrawKeys=new Set();
      for(const [name,type] of [['drawKrathongOnCanvas','KRATHONG'],['drawLanternOnCanvas','LANTERN']]){
        const original=window.LKArtwork[name];window.LKArtwork[name]=function(...args){
          if(args[4]&&args[5]){const x={type,templateId:args[4].id,customization:args[5]},key=JSON.stringify(x);
            if(!window.__uatDrawKeys.has(key)){window.__uatDrawKeys.add(key);window.__uatDraws.push(JSON.parse(key));}}
          return original.apply(this,args);
        };
      }
    ''')


def rendered(driver, release):
    return driver.execute_script(r'''
      return window.__uatDraws.some(x=>x.type===arguments[0]&&x.templateId===arguments[1]&&
        Object.keys(arguments[2]).every(k=>x.customization[k]===arguments[2][k]));
    ''', release['type'], release['templateId'], release['customization'])


def lookup_ui(driver, wait, code):
    driver.find_element(By.ID, 'btn-nav-lookup').click()
    e.wait_visible(wait, driver, 'modal-lookup')
    driver.find_element(By.ID, 'input-lookup').send_keys(code)
    driver.find_element(By.CSS_SELECTOR, '#form-lookup button').click()
    e.wait_visible(wait, driver, 'lookup-result')


def measure(base, process):
    results = []
    for concurrency in (5, 10, 20):
        def one(index):
            start = time.monotonic()
            path = '/api/festival' if index % 2 == 0 else '/api/releases/live?limit=8'
            try:
                with urllib.request.urlopen(base + path, timeout=30) as response:
                    response.read()
                    return response.status, (time.monotonic() - start) * 1000
            except Exception:
                return 0, (time.monotonic() - start) * 1000
        start = time.monotonic()
        with concurrent.futures.ThreadPoolExecutor(max_workers=concurrency) as pool:
            responses = list(pool.map(one, range(concurrency)))
        elapsed = time.monotonic() - start
        times = sorted(ms for _, ms in responses)
        proc = subprocess.check_output(['ps', '-p', str(process.pid), '-o', 'rss=,pcpu='], text=True).strip().split()
        row = {'concurrency': concurrency, 'requests': len(responses), 'errors': sum(s != 200 for s, _ in responses),
               'elapsedSeconds': round(elapsed, 3), 'p50Ms': round(times[len(times)//2], 1),
               'p95Ms': round(times[max(0, (len(times)*95+99)//100-1)], 1),
               'maxMs': round(max(times), 1), 'backendRssKiB': int(proc[0]), 'backendCpuPercent': float(proc[1])}
        results.append(row)
        if row['errors'] or row['maxMs'] > 15000:
            break
    return results


def run():
    if os.environ.get('LK_MONGO_TEST_MODE') != 'loykrathong_db_prelaunch':
        raise RuntimeError('Explicit pre-launch MongoDB opt-in required')
    os.umask(0o077)
    run_id = f"run_{int(time.time()*1000):x}_{secrets.token_hex(6)}"
    os.environ['LK_TEST_RUN_ID'] = run_id
    os.environ['NODE_ENV'] = 'test'
    run_root = ROOT / 'storage' / 'test-runs' / run_id
    result_root = ROOT / 'docs' / 'verification' / 'phase4' / run_id
    pre = e.mongo_safety_action('preflight')
    run_root.mkdir(parents=True, exist_ok=False)
    result_root.mkdir(parents=True, exist_ok=False)
    downloads = run_root / 'downloads'
    downloads.mkdir()
    e.SCREENSHOTS = result_root / 'screenshots'
    e.stage_retained_test_avatars(run_root, run_id)
    server = server_log = a = b = None
    baseline = None
    output = {'status': 'FAILED', 'testRunId': run_id, 'checks': [], 'load': []}
    secret = ''
    try:
        server, server_log, base = e.start_isolated_server(run_root)
        baseline = e.mongo_safety_action('baseline')
        a = browser(run_root / 'chrome-a', downloads)
        b = browser(run_root / 'chrome-b', downloads)
        wa, wb = WebDriverWait(a, 25), WebDriverWait(b, 25)
        a.get(base + '/')
        b.get(base + '/loykrathong/')
        e.wait_visible(wa, a, 'view-home')
        e.wait_visible(wb, b, 'view-home')
        instrument_artwork(a)
        instrument_artwork(b)
        wb.until(lambda d: d.execute_script('return window.__uatWsOpens>=1'))
        b.find_element(By.ID, 'btn-home-live').click()
        e.wait_visible(wb, b, 'view-live')
        name_a, name_b = 'UAT-A-' + run_id[-6:], 'UAT-B-' + run_id[-6:]
        a.find_element(By.ID, 'btn-home-krathong').click()
        e.wait_visible(wa, a, 'view-creator')
        e.choose_template(a, wa, 'กระทงบัวหลวงสีชมพูทิพย์')
        e.set_creator_profile(a, name_a, 'UAT wish A ' + run_id, 'PUBLIC')
        a.find_element(By.ID, 'btn-open-release-stage-final').click()
        e.wait_visible(wa, a, 'release-stage-modal')
        a.find_element(By.ID, 'btn-trigger-release').click()
        e.wait_visible(wa, a, 'modal-lookup')
        priority_started = time.monotonic()
        code_a = a.find_element(By.ID, 'lookup-code-display').text
        assert re.fullmatch('[0-9a-f]{32}', code_a)
        a.execute_cdp_cmd('Browser.grantPermissions', {'origin': base, 'permissions': ['clipboardReadWrite', 'clipboardSanitizedWrite']})
        a.find_element(By.ID, 'btn-copy-lookup').click()
        copied = a.execute_async_script("const done=arguments[0];navigator.clipboard.readText().then(done).catch(()=>done(null))")
        assert copied == code_a
        a.find_element(By.ID, 'btn-close-lookup').click()
        mine_a = api(a, 'GET', '/api/me/releases')['data']['releases']
        rel_a = next(x for x in mine_a if x['nickname'] == name_a)
        event_a = wb.until(lambda d: find_event(d, 'festival:release:created', rel_a['id']))
        assert event_a['data']['release']['customization'] == rel_a['customization']
        wb.until(lambda d: rendered(d, rel_a))
        assert 'lookupCode' not in event_a['data']['release']
        wb.until(lambda d: name_a in d.find_element(By.ID, 'live-quick-strip').text)
        wa.until(lambda d: 'กระทงของคุณ' in d.find_element(By.ID, 'my-priority-text').text)
        assert api(a, 'GET', '/api/releases/live')['data']['items'][0]['myReleasePrioritySec'] >= 90
        e.screenshot(b, 'guest-b-sees-krathong')

        b.find_element(By.ID, 'btn-live-create-lantern').click()
        e.wait_visible(wb, b, 'view-creator')
        e.choose_template(b, wb, 'โคมบัวสวรรค์ชมพูพาสเทล')
        e.set_creator_profile(b, name_b, 'UAT wish B ' + run_id, 'PUBLIC')
        b.find_element(By.ID, 'btn-open-release-stage-final').click()
        e.wait_visible(wb, b, 'release-stage-modal')
        b.find_element(By.ID, 'btn-trigger-release').click()
        e.wait_visible(wb, b, 'modal-lookup')
        code_b = b.find_element(By.ID, 'lookup-code-display').text
        assert re.fullmatch('[0-9a-f]{32}', code_b) and code_a != code_b
        b.find_element(By.ID, 'btn-close-lookup').click()
        rel_b = next(x for x in api(b, 'GET', '/api/me/releases')['data']['releases'] if x['nickname'] == name_b)
        event_b = wa.until(lambda d: find_event(d, 'festival:release:created', rel_b['id']))
        assert event_b['data']['release']['customization'] == rel_b['customization']
        wa.until(lambda d: rendered(d, rel_b))
        wa.until(lambda d: name_b in d.find_element(By.ID, 'live-quick-strip').text)
        wb.until(lambda d: 'โคมของคุณ' in d.find_element(By.ID, 'my-priority-text').text)
        e.screenshot(a, 'guest-a-sees-lantern')
        output['checks'].append('two independent browsers exchange actual customized releases through realtime')

        found = api(b, 'POST', '/api/releases/lookup', {'code': code_a})
        assert found['status'] == 200 and not found['data']['release']['isMine'] and 'lookupCode' not in found['data']['release']
        assert api(b, 'DELETE', '/api/me/releases/' + rel_a['id'])['status'] == 403
        stranger = urllib.request.build_opener()
        assert admin_helper.call(stranger, base, 'DELETE', '/api/me/releases/' + rel_a['id'])[0] == 403
        assert admin_helper.call(stranger, base, 'DELETE', '/api/me/releases/' + rel_a['id'], headers={'Cookie': 'lk_guest_id=invalid'})[0] == 403
        assert api(b, 'POST', '/api/releases/lookup', {'code': 'invalid'})['status'] == 404
        lookup_ui(a, wa, code_a)
        a.find_element(By.ID, 'btn-lookup-detail').click()
        e.wait_visible(wa, a, 'modal-release-detail')
        lookup_ui(b, wb, code_a)
        b.find_element(By.ID, 'btn-lookup-detail').click()
        e.wait_visible(wb, b, 'modal-release-detail')
        b.find_element(By.ID, 'btn-detail-heart').click()
        wa.until(lambda d: d.find_element(By.ID, 'detail-heart-count').text == '1')
        a.find_element(By.ID, 'btn-close-detail-modal').click()
        b.find_element(By.ID, 'btn-close-detail-modal').click()
        output['checks'].append('lookup does not grant ownership; cross-guest heart updates without refresh')

        b.execute_script(r'''
          window.__uatSse=[];window.__uatSseOpen=false;window.__uatStream=new EventSource('/loykrathong/api/realtime/stream');
          window.__uatStream.onopen=()=>window.__uatSseOpen=true;
          for(const n of ['festival:stats','festival:release:created','festival:release:reacted','festival:release:moderated','festival:settings:updated'])
            window.__uatStream.addEventListener(n,e=>window.__uatSse.push(e.data));
        ''')
        wb.until(lambda d: d.execute_script('return window.__uatSseOpen'))
        time.sleep(.5)
        sequence_before_private = api(b, 'GET', '/api/realtime/poll?since=0')['data']['currentSeq']
        public_stats_before = api(b, 'GET', '/api/festival')['data']['stats']
        private_attempt = api(a, 'POST', '/api/releases', {'type': 'LANTERN', 'templateId': 'lantern_yipeng_classic',
                      'nickname': 'private-' + run_id[-8:], 'wishText': 'private-wish-' + run_id, 'visibility': 'PRIVATE', 'idempotencyKey': run_id + '_private'})
        assert private_attempt['status'] == 400, f"new PRIVATE release status {private_attempt['status']}"
        assert api(b, 'GET', '/api/realtime/poll?since=0')['data']['currentSeq'] == sequence_before_private
        public_stats_after = api(b, 'GET', '/api/festival')['data']['stats']
        assert all(public_stats_after[k] == public_stats_before[k] for k in ('krathongCount', 'lanternCount', 'totalReleases', 'totalHearts', 'pendingModerationCount', 'openReportsCount'))
        anonymous = api(b, 'POST', '/api/releases', {'type': 'KRATHONG', 'templateId': 'krathong_banana_classic',
                        'nickname': 'anonymous-' + run_id[-8:], 'wishText': 'anonymous-wish-' + run_id, 'visibility': 'ANONYMOUS', 'idempotencyKey': run_id + '_anonymous'})
        assert anonymous['status'] == 201, f"anonymous fixture status {anonymous['status']}"
        projected = api(a, 'POST', '/api/releases/lookup', {'code': anonymous['data']['release']['lookupCode']})
        assert projected['status'] == 200 and 'anonymous-' not in projected['data']['release']['nickname'] and not projected['data']['release']['isMine']
        time.sleep(.5)
        poll = api(b, 'GET', '/api/realtime/poll?since=0')['data']
        observed = json.dumps(poll, ensure_ascii=False) + b.execute_script('return JSON.stringify(window.__uatEvents)+JSON.stringify(window.__uatSse)')
        assert 'private-wish-' + run_id not in observed
        output['checks'].append('New Private submission rejected; Anonymous projection across browsers, WebSocket, SSE and poll')

        pid = server.pid
        port = int(base.rsplit(':', 1)[1])
        server.terminate(); server.wait(timeout=10); server_log.close()
        server, server_log, base = e.start_isolated_server(run_root, port=port, append_log=True)
        assert server.pid != pid
        wa.until(lambda d: d.execute_script('return window.__uatWsOpens>=2'))
        wb.until(lambda d: d.execute_script('return window.__uatWsOpens>=2'))
        old_count = b.execute_script('return window.__uatEvents.length')
        reaction = api(a, 'POST', '/api/releases/' + rel_b['id'] + '/reactions')
        assert reaction['status'] == 201
        wb.until(lambda d: d.execute_script("return window.__uatEvents.slice(arguments[0]).some(e=>e.event==='festival:release:reacted'&&e.data.releaseId===arguments[1])", old_count, rel_b['id']))
        assert any(x['id'] == rel_a['id'] for x in api(a, 'GET', '/api/me/releases')['data']['releases'])
        output['checks'].append('realtime and ownership recover across an actual backend process restart')

        wa.until(EC.visibility_of_element_located((By.ID, 'my-priority-banner')))
        last_visible = 0.0
        while time.monotonic() - priority_started < 100:
            if not a.find_element(By.ID, 'my-priority-banner').is_displayed():
                break
            assert name_a in a.find_element(By.ID, 'live-quick-strip').text
            last_visible = time.monotonic() - priority_started
            time.sleep(.5)
        output['priorityObservedSeconds'] = round(last_visible, 1)
        output['priorityEndedSeconds'] = round(time.monotonic() - priority_started, 1)
        assert last_visible >= 87 and output['priorityEndedSeconds'] >= 89
        output['checks'].append('own release remained prioritized throughout the measured 90-second window')

        a.find_element(By.ID, 'btn-nav-my-wishes').click()
        e.wait_visible(wa, a, 'view-my-wishes')
        wa.until(lambda d: name_a in d.find_element(By.ID, 'my-wishes-grid').text)
        cards = a.find_elements(By.CSS_SELECTOR, '#my-wishes-grid > div')
        card = next(x for x in cards if name_a in x.text)
        assert 'UAT wish A' in card.text and '1' in card.text
        a.execute_script(r'''
          window.__uatSouvenir=null;const original=window.LKArtwork.drawKrathongOnCanvas;
          window.LKArtwork.drawKrathongOnCanvas=function(...args){if(args[3]===2.7)window.__uatSouvenir={templateId:args[4].id,customization:args[5]};return original.apply(this,args)};
        ''')
        card.find_element(By.CSS_SELECTOR, '[data-action="souvenir"]').click()
        e.wait_visible(wa, a, 'modal-souvenir')
        captured = a.execute_script('return window.__uatSouvenir')
        assert captured['templateId'] == rel_a['templateId'] and captured['customization'] == rel_a['customization']
        a.find_element(By.ID, 'btn-download-souvenir-png').click()
        wa.until(lambda d: bool(list(downloads.glob('*.png'))))
        image_data = next(downloads.glob('*.png')).read_bytes()
        assert image_data[:8] == b'\x89PNG\r\n\x1a\n' and struct.unpack('>II', image_data[16:24]) == (720, 900)
        e.screenshot(a, 'souvenir')
        a.find_element(By.ID, 'btn-close-souvenir-modal').click()
        card = next(x for x in a.find_elements(By.CSS_SELECTOR, '#my-wishes-grid > div') if name_a in x.text)
        card.find_element(By.CSS_SELECTOR, '[data-action="delete"]').click()
        wa.until(lambda d: name_a not in d.find_element(By.ID, 'my-wishes-grid').text)
        wb.until(lambda d: name_a not in d.find_element(By.ID, 'live-quick-strip').text)
        assert api(b, 'POST', '/api/releases/lookup', {'code': code_a})['status'] == 404
        output['checks'].append('My Wishes, stored customization in downloadable PNG, owner deletion and Live removal')

        secret = admin_helper.CREDENTIAL_FILE.read_text().strip()
        a.find_element(By.ID, 'btn-nav-admin').click()
        e.wait_visible(wa, a, 'admin-login-panel')
        username = a.find_element(By.ID, 'input-admin-username'); username.clear(); username.send_keys('admin_primary')
        a.find_element(By.ID, 'input-admin-password').send_keys(secret)
        a.find_element(By.ID, 'btn-admin-login-submit').click()
        e.wait_visible(wa, a, 'admin-workspace-panel')
        dash = api(a, 'GET', '/api/admin/dashboard')
        assert dash['status'] == 200 and isinstance(dash['data']['auditLogs'], list) and isinstance(dash['data']['reports'], list)
        assert api(a, 'PATCH', '/api/admin/releases/' + rel_b['id'], {'moderationStatus': 'HIDDEN'})['status'] == 200
        wb.until(lambda d: name_b not in d.find_element(By.ID, 'live-quick-strip').text)
        assert api(a, 'POST', '/api/releases/lookup', {'code': code_b})['status'] == 404
        assert api(b, 'POST', '/api/releases/' + rel_b['id'] + '/report', {'reason': 'UAT'})['status'] == 404
        hidden_seq = api(b, 'GET', '/api/realtime/poll?since=0')['data']['currentSeq']
        assert api(a, 'PATCH', '/api/admin/releases/' + rel_b['id'], {'avatarModerationStatus': 'NONE'})['status'] == 200
        assert api(b, 'GET', '/api/realtime/poll?since=0')['data']['currentSeq'] == hidden_seq
        assert api(a, 'PATCH', '/api/admin/releases/' + rel_b['id'], {'moderationStatus': 'APPROVED'})['status'] == 200
        wb.until(lambda d: name_b in d.find_element(By.ID, 'live-quick-strip').text)
        assert api(a, 'POST', '/api/releases/lookup', {'code': code_b})['status'] == 200
        guest_c = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        status, _, disposable = admin_helper.call(guest_c, base, 'POST', '/api/releases', {'type': 'KRATHONG', 'templateId': 'krathong_banana_classic', 'wishText': 'Admin delete fixture ' + run_id, 'visibility': 'PUBLIC', 'idempotencyKey': run_id + '_admin_delete'})
        assert status == 201
        delete_release = disposable['release']
        assert api(a, 'PATCH', '/api/admin/releases/' + delete_release['id'], {'moderationStatus': 'DELETED'})['status'] == 200
        assert api(b, 'POST', '/api/releases/lookup', {'code': delete_release['lookupCode']})['status'] == 404
        assert all(x['id'] != delete_release['id'] for x in api(b, 'GET', '/api/releases/live')['data']['items'])
        e.screenshot(a, 'admin-moderation')
        a.find_element(By.ID, 'btn-admin-logout').click()
        e.wait_visible(wa, a, 'admin-login-panel')
        assert api(a, 'GET', '/api/admin/dashboard')['status'] == 401
        output['checks'].append('primary Admin login, reports/audit, hide/restore, test deletion and logout')

        prefixed = b.execute_script("return {ws:window.__uatWsUrls, resources:performance.getEntriesByType('resource').map(x=>x.name).filter(x=>x.startsWith(location.origin+'/'))}")
        assert any('/loykrathong/ws' in x for x in prefixed['ws'])
        assert all(x.startswith(base + '/loykrathong/') for x in prefixed['resources'])
        output['checks'].append('assets, APIs and WebSocket remain under the local URL prefix')

        rotations = [api(b, 'GET', '/api/releases/live?limit=32')['data']['items'] for _ in range(5)]
        assert all(len({x['id'] for x in batch}) == len(batch) for batch in rotations)
        assert any(x.get('priorityReason') == 'FAIR_ROTATION' for batch in rotations for x in batch)
        output['rotationDistinctItems'] = len({x['id'] for batch in rotations for x in batch})
        assert output['rotationDistinctItems'] > max(map(len, rotations))
        output['checks'].append('old releases rotate across batches without duplicate IDs within a batch')

        output['load'] = measure(base, server)
        assert len(output['load']) == 3 and all(x['errors'] == 0 for x in output['load'])
        assert a.execute_script('return window.__uatWsOpens>=1') and b.execute_script('return window.__uatWsOpens>=2')
        output['checks'].append('bounded read concurrency 5, 10 and 20')

        a.quit(); a = None
        a = browser(run_root / 'chrome-a', downloads)
        wa = WebDriverWait(a, 25)
        a.get(base + '/')
        e.wait_visible(wa, a, 'view-home')
        own_after_reopen = api(a, 'GET', '/api/me/releases')
        assert own_after_reopen['status'] == 200 and any(x['id'] == rel_a['id'] for x in own_after_reopen['data']['releases'])
        a.refresh()
        assert any(x['id'] == rel_a['id'] for x in api(a, 'GET', '/api/me/releases')['data']['releases'])
        output['checks'].append('guest cookie persists across browser close/reopen and refresh')
        for width, height, label in ((390,844,'mobile'), (768,1024,'tablet'), (1440,1000,'desktop')):
            a.set_window_size(width, height)
            for button, view in (('btn-nav-home','view-home'), ('btn-nav-live','view-live'), ('btn-nav-my-wishes','view-my-wishes'), ('btn-nav-admin','view-admin'), ('btn-nav-create-krathong','view-creator')):
                a.find_element(By.ID, button).click()
                e.wait_visible(wa, a, view)
                assert a.execute_script('return document.documentElement.scrollWidth<=innerWidth+2')
            a.find_element(By.ID, 'btn-open-release-stage-final').click()
            e.wait_visible(wa, a, 'release-stage-modal')
            assert a.execute_script('return document.documentElement.scrollWidth<=innerWidth+2')
            a.find_element(By.ID, 'btn-cancel-release-stage').click()
            if label == 'mobile':
                a.execute_cdp_cmd('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 1})
                button = a.find_element(By.ID, 'btn-nav-lookup')
                a.execute_script("arguments[0].scrollIntoView({block:'center'})", button)
                rect = a.execute_script('const r=arguments[0].getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}', button)
                a.execute_cdp_cmd('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [rect]})
                a.execute_cdp_cmd('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
            else:
                a.find_element(By.ID, 'btn-nav-lookup').click()
            e.wait_visible(wa, a, 'modal-lookup')
            assert a.execute_script('return document.documentElement.scrollWidth<=innerWidth+2')
            e.screenshot(a, label + '-lookup')
            a.find_element(By.ID, 'btn-close-lookup').click()
            if label == 'mobile': a.execute_cdp_cmd('Emulation.setTouchEmulationEnabled', {'enabled': False})
        output['checks'].append('390, 768 and 1440 viewport layout for core navigation and lookup')
        output['status'] = 'PASSED'
    finally:
        for driver in (a, b):
            if driver:
                try: driver.quit()
                except Exception: pass
        if server:
            if server.poll() is None:
                server.terminate(); server.wait(timeout=10)
            server_log.close()
        after = e.mongo_safety_action('postflight', {'baseline': baseline['baseline'], 'indexes': pre['indexes']}) if baseline else None
        if after:
            output['records'] = {name: counts.get(run_id, 0) for name, counts in after['runCounts'].items()}
        (run_root / 'manifest.json').write_text(json.dumps({'testRunId': run_id, 'result': output['status'], 'databaseRecords': output.get('records', {}), 'files': [str(p.relative_to(run_root)) for p in run_root.rglob('*') if p.is_file()]}, indent=2))
        (result_root / 'results.json').write_text(json.dumps(output, ensure_ascii=False, indent=2))
    print(json.dumps(output, ensure_ascii=False))


if __name__ == '__main__':
    try: run()
    except Exception:
        print('Phase 4 UAT verification failed; see traceback locations.', file=__import__('sys').stderr)
        for line in traceback.format_exc().splitlines():
            if line.lstrip().startswith('File ') or line.startswith('Traceback') or line.startswith('AssertionError'):
                print(line, file=__import__('sys').stderr)
        raise SystemExit(1)
