#!/usr/bin/env python3
"""Bootstrap a missing primary Admin and verify it against the opted-in MongoDB."""
import hashlib
import http.cookiejar
import json
import os
import secrets
import socket
import stat
import subprocess
import time
import traceback
import urllib.error
import urllib.request
from pathlib import Path

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

ROOT = Path(__file__).resolve().parents[1]
OPT_IN = 'loykrathong_db_prelaunch'
RUN_ID = f'run_{int(time.time() * 1000):x}_{secrets.token_hex(6)}'
RUN_ROOT = ROOT / 'storage' / 'test-runs' / RUN_ID
RESULT_ROOT = ROOT / 'docs' / 'verification' / 'phase3' / RUN_ID
CREDENTIAL_DIR = ROOT / 'storage' / 'admin-credentials'
CREDENTIAL_FILE = CREDENTIAL_DIR / 'primary-admin-password'
PASSWORD = ''


def node(source, env, stdin=None):
    result = subprocess.run(['node', '--env-file=.env', '-e', source], cwd=ROOT, env=env,
                            input=stdin, text=True, capture_output=True, check=True)
    return result.stdout


def safety(action, env, payload=None):
    result = subprocess.run(['node', '--env-file=.env', 'tests/mongo_test_safety.js', action],
                            cwd=ROOT, env=env, input=json.dumps(payload) if payload else None,
                            text=True, capture_output=True, check=True)
    return json.loads(result.stdout)


SNAPSHOT = r'''
const {MongoClient}=require('mongodb'); const crypto=require('crypto');
(async()=>{const c=new MongoClient(process.env.MONGO_URI,{serverSelectionTimeoutMS:5000});try{
 await c.connect(); const d=c.db(process.env.MONGO_DB_NAME);
 const auth=(await d.admin().command({connectionStatus:1})).authInfo;
 const names=['festivals','templates','admins','releases','reactions','reports','avatars','audit_logs','release_quotas'];
 const fingerprints={}, counts={};
 for(const n of names){const q={testRunId:{$ne:process.env.LK_TEST_RUN_ID}};if(n==='admins')q._id={$ne:'admin_primary'};
 const docs=await d.collection(n).find(q).sort({_id:1}).toArray();counts[n]=docs.length;
 fingerprints[n]=crypto.createHash('sha256').update(JSON.stringify(docs)).digest('hex');}
 const primary=await d.collection('admins').findOne({_id:'admin_primary'});
 const admins=await d.collection('admins').find({}, {projection:{testRunId:1,username:1}}).toArray();
 const testAdmins=admins.filter(a=>a.testRunId).length;
 const permanentAdmins=admins.filter(a=>!a.testRunId).length;
 const usernameConflict=admins.some(a=>a.username===process.env.LK_PRIMARY_USERNAME && a._id!=='admin_primary');
 let primaryInfo=null;
 if(primary){const {verifySecret}=require('./backend/src/db/seed');const p=process.env.LK_VERIFY_PASSWORD||'';
 primaryInfo={id:primary._id,username:primary.username,role:primary.role,testRunId:primary.testRunId||null,
 hashMatches:verifySecret(p,primary.passwordSalt,primary.passwordHash),
 saltBytes:Buffer.from(primary.passwordSalt||'','hex').length,hashBytes:Buffer.from(primary.passwordHash||'','hex').length,
 containsPlaintext:JSON.stringify(primary).includes(p), fingerprint:crypto.createHash('sha256').update(JSON.stringify(primary)).digest('hex')};}
 const audit=await d.collection('audit_logs').find({testRunId:process.env.LK_TEST_RUN_ID},{projection:{action:1,targetId:1,adminId:1}}).toArray();
 process.stdout.write(JSON.stringify({database:process.env.MONGO_DB_NAME,auth,counts,fingerprints,testAdmins,permanentAdmins,usernameConflict,primary:primaryInfo,audit}));
 }finally{await c.close()}})().catch(e=>{process.stderr.write(e.name);process.exit(1)});
'''


def snapshot(env):
    return json.loads(node(SNAPSHOT, env))


def free_port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]


def start_server(env, port, bootstrap):
    child_env = env.copy()
    child_env.update({'PORT': str(port), 'ADMIN_USERNAME': env['LK_PRIMARY_USERNAME'],
                      'STORAGE_DIR': str(RUN_ROOT / 'avatars'), 'TEMP_DIR': str(RUN_ROOT / 'temp')})
    child_env.pop('ADMIN_BOOT_KEY', None)
    child_env.pop('ADMIN_PASSWORD', None)
    child_env.pop('LK_VERIFY_PASSWORD', None)
    if bootstrap:
        child_env['ADMIN_PASSWORD'] = PASSWORD
    log = (RUN_ROOT / 'server.log').open('a')
    process = subprocess.Popen(['node', '--env-file=.env', 'backend/src/server.js'], cwd=ROOT,
                               env=child_env, stdout=log, stderr=subprocess.STDOUT)
    base = f'http://127.0.0.1:{port}'
    for _ in range(100):
        if process.poll() is not None:
            log.close()
            raise RuntimeError('Temporary backend exited during startup; inspect protected test-run log.')
        try:
            with urllib.request.urlopen(base + '/api/festival', timeout=1) as response:
                if response.status == 200:
                    return process, log, base
        except (OSError, urllib.error.URLError):
            time.sleep(.2)
    process.terminate()
    process.wait(timeout=10)
    log.close()
    raise RuntimeError('Temporary backend did not become ready.')


def stop_server(process, log):
    if process and process.poll() is None:
        process.terminate()
        process.wait(timeout=10)
    if log and not log.closed:
        log.close()


def call(opener, base, method, url, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(base + url, data=data, method=method,
                                     headers={**({'Content-Type': 'application/json'} if data else {}), **(headers or {})})
    try:
        response = opener.open(request, timeout=10)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        raw = response.read()
        return response.status, response.headers, json.loads(raw) if raw else None


def main():
    global PASSWORD
    os.umask(0o077)
    env = os.environ.copy()
    env.update({'NODE_ENV': 'test', 'LK_MONGO_TEST_MODE': OPT_IN, 'LK_TEST_RUN_ID': RUN_ID})
    env.pop('ADMIN_PASSWORD', None)
    env.pop('ADMIN_BOOT_KEY', None)
    config = json.loads(node("process.stdout.write(JSON.stringify({db:process.env.MONGO_DB_NAME,username:process.env.ADMIN_USERNAME||'admin_primary',hasPassword:!!process.env.ADMIN_PASSWORD,hasBootKey:!!process.env.ADMIN_BOOT_KEY}))", env))
    assert config['db'] == 'loykrathong_db' and not config['hasPassword'] and not config['hasBootKey']
    env['LK_PRIMARY_USERNAME'] = config['username']
    preflight = safety('preflight', env)
    before = snapshot(env)
    assert before['permanentAdmins'] == 0 and before['primary'] is None and not before['usernameConflict']
    assert before['testAdmins'] > 0
    assert before['auth']['authenticatedUsers'] == [{'user': 'loykrathong_app', 'db': 'loykrathong_db'}]
    assert before['auth']['authenticatedUserRoles'] == [{'role': 'readWrite', 'db': 'loykrathong_db'}]
    env_before = hashlib.sha256((ROOT / '.env').read_bytes()).digest()
    assert stat.S_IMODE((ROOT / '.env').stat().st_mode) == 0o600

    if not CREDENTIAL_DIR.exists():
        CREDENTIAL_DIR.mkdir(mode=0o700)
    directory = CREDENTIAL_DIR.lstat()
    assert stat.S_ISDIR(directory.st_mode) and directory.st_uid == os.getuid() and stat.S_IMODE(directory.st_mode) == 0o700
    PASSWORD = secrets.token_urlsafe(36)
    descriptor = os.open(CREDENTIAL_FILE, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(descriptor, 'w') as secret_file:
        secret_file.write(PASSWORD + '\n')
    env['LK_VERIFY_PASSWORD'] = PASSWORD
    RUN_ROOT.mkdir(parents=True, exist_ok=False)
    RESULT_ROOT.mkdir(parents=True, exist_ok=False)
    process = log = driver = None
    baseline = None
    fixture_id = None
    hidden = False
    result = {'status': 'FAILED', 'testRunId': RUN_ID, 'checks': [], 'database': 'loykrathong_db'}
    try:
        port = free_port()
        process, log, base = start_server(env, port, True)
        created = snapshot(env)
        primary = created['primary']
        assert primary and primary['id'] == 'admin_primary' and primary['username'] == config['username']
        assert primary['role'] == 'SUPER_ADMIN' and primary['testRunId'] is None
        assert primary['hashMatches'] and primary['saltBytes'] == 16 and primary['hashBytes'] == 64 and not primary['containsPlaintext']
        assert created['testAdmins'] == before['testAdmins'] and created['permanentAdmins'] == 1
        result['checks'].append('primary Admin seeded with salted PBKDF2 hash despite retained test Admins')
        baseline = safety('baseline', env)

        jar = http.cookiejar.CookieJar()
        admin = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
        public = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        assert call(admin, base, 'GET', '/api/admin/dashboard')[0] == 401
        assert call(admin, base, 'POST', '/api/admin/login', {'username': config['username'], 'password': 'incorrect-' + RUN_ID})[0] == 401
        status, headers, login = call(admin, base, 'POST', '/api/admin/login', {'username': config['username'], 'password': PASSWORD})
        assert status == 200 and login['admin']['id'] == 'admin_primary' and 'token' not in login
        cookie_header = next(x for x in headers.get_all('Set-Cookie') if x.startswith('lk_admin_token='))
        assert all(x in cookie_header for x in ('HttpOnly', 'SameSite=Lax', 'Max-Age=43200'))
        assert call(admin, base, 'GET', '/api/admin/dashboard')[0] == 200
        result['checks'].append('valid login, rejected incorrect login and anonymous access, HttpOnly/Lax session')

        old_pid = process.pid
        stop_server(process, log)
        process, log, base = start_server(env, port, False)
        assert process.pid != old_pid and call(admin, base, 'GET', '/api/admin/dashboard')[0] == 200
        restarted = snapshot(env)
        assert restarted['primary']['fingerprint'] == primary['fingerprint'] and restarted['primary']['hashMatches']
        assert call(admin, base, 'POST', '/api/admin/login', {'username': config['username'], 'password': PASSWORD})[0] == 200
        result['backendProcessIds'] = [old_pid, process.pid]
        result['checks'].append('existing session and password survived backend process restart without bootstrap password')

        expired = node("const {signValue}=require('./backend/src/middleware/auth');const c=require('./backend/src/config');const p=Buffer.from(JSON.stringify({sub:'admin_primary',exp:Date.now()-1000})).toString('base64url');process.stdout.write(signValue(p,c.adminTokenSecret))", env)
        assert call(public, base, 'GET', '/api/admin/dashboard', headers={'Cookie': f'lk_admin_token={expired}'})[0] == 401
        status, secure_headers, _ = call(public, base, 'POST', '/api/admin/login', {'username': config['username'], 'password': PASSWORD}, {'X-Forwarded-Proto': 'https'})
        assert status == 200 and any('Secure' in x and 'HttpOnly' in x for x in secure_headers.get_all('Set-Cookie') if x.startswith('lk_admin_token='))
        result['checks'].append('expired signed session rejected and HTTPS request receives Secure cookie')

        status, _, created_release = call(admin, base, 'POST', '/api/releases', {
            'type': 'KRATHONG', 'templateId': 'krathong_banana_classic', 'nickname': 'Admin verification fixture',
            'wishText': f'Phase 3 Admin verification {RUN_ID}', 'visibility': 'PUBLIC', 'idempotencyKey': RUN_ID + '_moderation',
        })
        assert status == 201
        fixture_id = created_release['release']['id']
        def live_has_fixture():
            status_code, _, payload = call(public, base, 'GET', '/api/releases/live?limit=60')
            assert status_code == 200
            return any(item['id'] == fixture_id for item in payload['items'])
        assert live_has_fixture()
        try:
            assert call(admin, base, 'PATCH', f'/api/admin/releases/{fixture_id}', {'moderationStatus': 'HIDDEN'})[0] == 200
            hidden = True
            assert not live_has_fixture()
        finally:
            if hidden:
                assert call(admin, base, 'PATCH', f'/api/admin/releases/{fixture_id}', {'moderationStatus': 'APPROVED'})[0] == 200
                hidden = False
        assert live_has_fixture()
        result['checks'].append('new test-owned release hidden and restored in public Live')

        options = Options()
        options.binary_location = '/usr/bin/google-chrome'
        for flag in ('--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--window-size=1440,1000'):
            options.add_argument(flag)
        driver = webdriver.Chrome(options=options)
        wait = WebDriverWait(driver, 20)
        driver.get(base + '/')
        driver.find_element(By.ID, 'btn-nav-admin').click()
        wait.until(EC.visibility_of_element_located((By.ID, 'admin-login-panel')))
        username_input = driver.find_element(By.ID, 'input-admin-username')
        username_input.clear()
        username_input.send_keys(config['username'])
        driver.find_element(By.ID, 'input-admin-password').send_keys(PASSWORD)
        driver.find_element(By.ID, 'btn-admin-login-submit').click()
        wait.until(EC.visibility_of_element_located((By.ID, 'admin-workspace-panel')))
        assert driver.save_screenshot(str(RESULT_ROOT / 'admin-dashboard.png'))
        driver.refresh()
        driver.find_element(By.ID, 'btn-nav-admin').click()
        wait.until(EC.visibility_of_element_located((By.ID, 'admin-workspace-panel')))
        driver.find_element(By.ID, 'btn-admin-logout').click()
        wait.until(EC.visibility_of_element_located((By.ID, 'admin-login-panel')))
        assert driver.get_cookie('lk_admin_token') is None
        result['checks'].append('Browser Admin login, reload persistence and logout')
        driver.quit()
        driver = None

        copied_cookie = next(x.value for x in jar if x.name == 'lk_admin_token')
        assert call(admin, base, 'POST', '/api/admin/logout')[0] == 200
        assert call(admin, base, 'GET', '/api/admin/dashboard')[0] == 401
        replay_status = call(public, base, 'GET', '/api/admin/dashboard', headers={'Cookie': f'lk_admin_token={copied_cookie}'})[0]
        result['copiedCookieAcceptedAfterLogout'] = replay_status == 200
        result['checks'].append('logout clears browser session and anonymous dashboard is rejected')

        stop_server(process, log)
        process = log = None
        after = snapshot(env)
        assert before['fingerprints'] == after['fingerprints'] and before['counts'] == after['counts']
        assert after['testAdmins'] == before['testAdmins'] and after['permanentAdmins'] == 1
        assert after['primary']['fingerprint'] == primary['fingerprint'] and after['primary']['hashMatches']
        actions = [a['action'] for a in after['audit'] if a['adminId'] == 'admin_primary']
        assert actions.count('ADMIN_LOGIN') >= 2 and actions.count('ADMIN_LOGOUT') >= 2
        assert sum(a['action'] == 'MODERATE_RELEASE' and a['targetId'] == fixture_id for a in after['audit']) == 2
        postflight = safety('postflight', env, {'baseline': baseline['baseline'], 'indexes': preflight['indexes']})
        assert hashlib.sha256((ROOT / '.env').read_bytes()).digest() == env_before
        assert stat.S_IMODE((ROOT / '.env').stat().st_mode) == 0o600
        assert stat.S_IMODE(CREDENTIAL_FILE.stat().st_mode) == 0o600
        result.update({'status': 'PARTIAL' if result['copiedCookieAcceptedAfterLogout'] else 'PASSED', 'username': config['username'], 'testReleaseId': fixture_id,
                       'records': {name: runs.get(RUN_ID, 0) for name, runs in postflight['runCounts'].items()},
                       'hash': {'algorithm': 'PBKDF2-HMAC-SHA512', 'iterations': 10000, 'saltBytes': 16, 'hashBytes': 64},
                       'screenshot': str((RESULT_ROOT / 'admin-dashboard.png').relative_to(ROOT))})
        result['checks'].append('audit records persisted and existing records, configuration and indexes preserved')
    finally:
        if driver:
            driver.quit()
        if process:
            stop_server(process, log)
        (RUN_ROOT / 'manifest.json').write_text(json.dumps({'testRunId': RUN_ID, 'database': 'loykrathong_db',
                                                            'result': result['status'], 'testReleaseId': fixture_id}, indent=2))
        (RESULT_ROOT / 'results.json').write_text(json.dumps(result, ensure_ascii=False, indent=2))
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    try:
        main()
    except Exception:
        detail = traceback.format_exc()
        if PASSWORD:
            detail = detail.replace(PASSWORD, '[REDACTED]')
        print(detail, file=__import__('sys').stderr)
        raise SystemExit(1)
