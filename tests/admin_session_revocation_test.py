#!/usr/bin/env python3
"""Focused Admin session verification against the opted-in pre-launch MongoDB."""
import base64
import hashlib
import http.cookiejar
import json
import os
import stat
import sys
import traceback
import urllib.request

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

import phase3_admin_finalization as helper


def cookie(jar):
    return next(item.value for item in jar if item.name == 'lk_admin_token')


def payload(token):
    encoded = token.split('.', 1)[0]
    return json.loads(base64.urlsafe_b64decode(encoded + '=' * (-len(encoded) % 4)))


def signed(data, env):
    return helper.node("const a=require('./backend/src/middleware/auth'),c=require('./backend/src/config');const s=require('fs').readFileSync(0,'utf8');process.stdout.write(a.signValue(Buffer.from(s).toString('base64url'),c.adminTokenSecret))", env, json.dumps(data, separators=(',', ':')))


def main():
    if os.environ.get('LK_MONGO_TEST_MODE') != helper.OPT_IN:
        raise RuntimeError('Explicit pre-launch MongoDB test opt-in is required.')
    os.umask(0o077)
    env = os.environ.copy()
    env.update({'NODE_ENV': 'test', 'LK_TEST_RUN_ID': helper.RUN_ID, 'LK_PRIMARY_USERNAME': 'admin_primary'})
    env.pop('ADMIN_PASSWORD', None)
    env.pop('ADMIN_BOOT_KEY', None)
    secret_file = helper.CREDENTIAL_FILE
    assert stat.S_IMODE(secret_file.stat().st_mode) == 0o600
    secret_hash = hashlib.sha256(secret_file.read_bytes()).digest()
    password = secret_file.read_text().strip()
    preflight = helper.safety('baseline', env)
    helper.RUN_ROOT.mkdir(parents=True, exist_ok=False)
    helper.RESULT_ROOT.mkdir(parents=True, exist_ok=False)
    result = {'status': 'FAILED', 'testRunId': helper.RUN_ID, 'checks': []}
    proc = log = driver = None
    try:
        port = helper.free_port()
        proc, log, base = helper.start_server(env, port, False)
        def new_client():
            jar = http.cookiejar.CookieJar()
            return jar, urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
        jar_a, a = new_client()
        jar_b, b = new_client()
        _, anonymous = new_client()
        def call(client, method, path, body=None, headers=None):
            return helper.call(client, base, method, path, body, headers)
        def login(client):
            status, _, data = call(client, 'POST', '/api/admin/login', {'username': 'admin_primary', 'password': password})
            assert status == 200 and data['admin']['id'] == 'admin_primary' and 'token' not in data
        def dashboard(token, bearer=False):
            headers = {'Authorization': 'Bearer ' + token} if bearer else {'Cookie': 'lk_admin_token=' + token}
            return call(anonymous, 'GET', '/api/admin/dashboard', headers=headers)[0]

        assert call(anonymous, 'GET', '/api/admin/dashboard')[0] == 401
        login(a)
        login(b)
        token_a, token_b = cookie(jar_a), cookie(jar_b)
        assert token_a != token_b and dashboard(token_a) == 200 and dashboard(token_b) == 200
        info_a = payload(token_a)
        info_b = payload(token_b)
        session_hash = hashlib.sha256(info_a['jti'].encode()).hexdigest()
        inspect = r"""
const {MongoClient}=require('mongodb'),fs=require('fs');(async()=>{const x=JSON.parse(fs.readFileSync(0,'utf8'));const c=new MongoClient(process.env.MONGO_URI);try{await c.connect();const d=await c.db(process.env.MONGO_DB_NAME).collection('admin_sessions').findOne({_id:x.hash,testRunId:process.env.LK_TEST_RUN_ID});if(!d||d.adminId!=='admin_primary'||d.expiresAt!==x.exp||d.revokedAt!==null||JSON.stringify(d).includes(x.token)||JSON.stringify(d).includes(x.jti))throw Error('session storage invariant');process.stdout.write('ok')}finally{await c.close()}})().catch(()=>process.exit(1));
"""
        assert helper.node(inspect, env, json.dumps({'hash': session_hash, 'exp': info_a['exp'], 'jti': info_a['jti'], 'token': token_a})) == 'ok'
        assert dashboard(token_a + 'x') == 401
        assert dashboard(signed({'sub': 'admin_primary', 'exp': info_a['exp']}, env)) == 401
        assert dashboard(signed({**info_a, 'sub': 'other-admin'}, env)) == 401
        result['checks'].append('login, independent sessions, invalid and legacy tokens, hashed session storage')

        status, _, fixture = call(a, 'POST', '/api/releases', {'type': 'KRATHONG', 'templateId': 'krathong_banana_classic',
                                   'wishText': 'Session revocation test ' + helper.RUN_ID, 'visibility': 'PUBLIC', 'idempotencyKey': helper.RUN_ID + '_session'})
        assert status == 201
        release_id = fixture['release']['id']
        hidden = False
        try:
            assert call(a, 'PATCH', '/api/admin/releases/' + release_id, {'moderationStatus': 'HIDDEN'})[0] == 200
            hidden = True
        finally:
            if hidden:
                assert call(a, 'PATCH', '/api/admin/releases/' + release_id, {'moderationStatus': 'APPROVED'})[0] == 200
        assert call(a, 'GET', '/api/admin/dashboard')[0] == 200
        result['checks'].append('moderation hide and restore with authenticated session')

        status, headers, _ = call(a, 'POST', '/api/admin/logout')
        assert status == 200 and any(x.startswith('lk_admin_token=') and 'Max-Age=0' in x for x in headers.get_all('Set-Cookie'))
        assert dashboard(token_a) == 401 and dashboard(token_a, True) == 401 and dashboard(token_b) == 200
        first_pid = proc.pid
        helper.stop_server(proc, log)
        proc, log, base = helper.start_server(env, port, False)
        assert proc.pid != first_pid and dashboard(token_a) == 401 and dashboard(token_b) == 200
        result['backendProcessIds'] = [first_pid, proc.pid]
        result['checks'].append('logout revokes only its session and replay remains rejected after restart')

        jar_c, c = new_client()
        login(c)
        token_c = cookie(jar_c)
        assert dashboard(token_c) == 200
        # When both credential forms are supplied, logout revokes both affected sessions.
        assert call(anonymous, 'POST', '/api/admin/logout', headers={'Authorization': 'Bearer ' + token_c, 'Cookie': 'lk_admin_token=' + token_b})[0] == 200
        assert dashboard(token_b) == 401 and dashboard(token_c, True) == 401
        jar_e, e = new_client()
        login(e)
        token_e = cookie(jar_e)
        assert call(anonymous, 'POST', '/api/admin/logout', headers={'Authorization': 'Bearer invalid', 'Cookie': 'lk_admin_token=' + token_e})[0] == 200
        assert dashboard(token_e) == 401
        result['checks'].append('new login works and mixed Bearer/cookie logout revokes both')

        jar_d, d = new_client()
        login(d)
        token_d = cookie(jar_d)
        info_d = payload(token_d)
        assert dashboard(signed({**info_d, 'exp': 1}, env)) == 401
        owned_hash = hashlib.sha256(info_d['jti'].encode()).hexdigest()
        expire = r"""
const {MongoClient}=require('mongodb'),fs=require('fs');(async()=>{const h=fs.readFileSync(0,'utf8');const c=new MongoClient(process.env.MONGO_URI);try{await c.connect();const r=await c.db(process.env.MONGO_DB_NAME).collection('admin_sessions').updateOne({_id:h,testRunId:process.env.LK_TEST_RUN_ID},{$set:{expiresAt:Date.now()-1}});if(r.matchedCount!==1)throw Error('not owned');process.stdout.write('ok')}finally{await c.close()}})().catch(()=>process.exit(1));
"""
        assert helper.node(expire, env, owned_hash) == 'ok'
        assert dashboard(token_d) == 401
        result['checks'].append('expired signed token and expired session record both denied')

        fail_closed = r"""
const {db}=require('./backend/src/db/database'),a=require('./backend/src/middleware/auth'),c=require('./backend/src/config');
const p={sub:'admin_primary',exp:Date.now()+60000,jti:require('crypto').randomBytes(32).toString('base64url')};const token=a.signValue(Buffer.from(JSON.stringify(p)).toString('base64url'),c.adminTokenSecret);
db.findById=async()=>{throw Error('unavailable')};a.verifyAdminRequest({headers:{cookie:'lk_admin_token='+token}}).then(()=>process.exit(1)).catch(()=>process.stdout.write('closed'));
"""
        assert helper.node(fail_closed, env) == 'closed'
        result['checks'].append('database verification error fails closed')

        options = Options()
        options.binary_location = '/usr/bin/google-chrome'
        for flag in ('--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--window-size=1440,1000'):
            options.add_argument(flag)
        driver = webdriver.Chrome(options=options)
        wait = WebDriverWait(driver, 20)
        driver.get(base + '/')
        driver.find_element(By.ID, 'btn-nav-admin').click()
        wait.until(EC.visibility_of_element_located((By.ID, 'admin-login-panel')))
        user = driver.find_element(By.ID, 'input-admin-username')
        user.clear()
        user.send_keys('admin_primary')
        driver.find_element(By.ID, 'input-admin-password').send_keys(password)
        driver.find_element(By.ID, 'btn-admin-login-submit').click()
        wait.until(EC.visibility_of_element_located((By.ID, 'admin-workspace-panel')))
        browser_cookie = driver.get_cookie('lk_admin_token')['value']
        assert driver.save_screenshot(str(helper.RESULT_ROOT / 'admin-dashboard.png'))
        driver.refresh()
        driver.find_element(By.ID, 'btn-nav-admin').click()
        wait.until(EC.visibility_of_element_located((By.ID, 'admin-workspace-panel')))
        driver.find_element(By.ID, 'btn-admin-logout').click()
        wait.until(EC.visibility_of_element_located((By.ID, 'admin-login-panel')))
        assert driver.get_cookie('lk_admin_token') is None and dashboard(browser_cookie) == 401
        driver.quit()
        driver = None
        result['checks'].append('Browser login, reload, logout and old-cookie replay')

        helper.stop_server(proc, log)
        proc = log = None
        after = helper.safety('postflight', env, {'baseline': preflight['baseline'], 'indexes': preflight['state']['indexes']})
        assert hashlib.sha256(secret_file.read_bytes()).digest() == secret_hash and stat.S_IMODE(secret_file.stat().st_mode) == 0o600
        records = {name: runs.get(helper.RUN_ID, 0) for name, runs in after['runCounts'].items()}
        assert records['admin_sessions'] >= 5 and records['audit_logs'] >= 7 and records['releases'] == 1
        audit_check = r"""
const {MongoClient}=require('mongodb'),fs=require('fs');(async()=>{const id=fs.readFileSync(0,'utf8'),c=new MongoClient(process.env.MONGO_URI);try{await c.connect();const d=c.db(process.env.MONGO_DB_NAME),q={testRunId:process.env.LK_TEST_RUN_ID};const r=await d.collection('releases').findOne({...q,_id:id});const a=await d.collection('audit_logs').find(q).toArray();if(!r||r.moderationStatus!=='APPROVED'||a.filter(x=>x.action==='MODERATE_RELEASE'&&x.targetId===id).length!==2||!a.some(x=>x.action==='ADMIN_LOGIN')||!a.some(x=>x.action==='ADMIN_LOGOUT'))throw Error('audit persistence invariant');process.stdout.write('ok')}finally{await c.close()}})().catch(()=>process.exit(1));
"""
        assert helper.node(audit_check, env, release_id) == 'ok'
        result.update({'status': 'PASSED', 'records': records, 'testReleaseId': release_id,
                       'screenshot': str((helper.RESULT_ROOT / 'admin-dashboard.png').relative_to(helper.ROOT))})
        result['checks'].append('audit and MongoDB postflight; credential file preserved')
    finally:
        if driver:
            driver.quit()
        if proc:
            helper.stop_server(proc, log)
        (helper.RUN_ROOT / 'manifest.json').write_text(json.dumps({'testRunId': helper.RUN_ID, 'database': 'loykrathong_db', 'result': result['status'], 'records': result.get('records', {})}, indent=2))
        (helper.RESULT_ROOT / 'results.json').write_text(json.dumps(result, ensure_ascii=False, indent=2))
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    try:
        main()
    except Exception:
        # Credential values and session tokens are never emitted in failure output.
        print('Admin session verification failed; inspect the test-run status and traceback locations.', file=sys.stderr)
        for line in traceback.format_exc().splitlines():
            if line.lstrip().startswith('File ') or line.startswith('Traceback') or line.startswith('AssertionError'):
                print(line, file=sys.stderr)
        raise SystemExit(1)
