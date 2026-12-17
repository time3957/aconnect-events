#!/usr/bin/env python3
"""Browser verification against the real localhost app and opted-in pre-launch MongoDB."""
import json
import os
import re
import secrets
import shutil
import socket
import struct
import subprocess
import time
import urllib.error
import urllib.request
import zlib
from pathlib import Path
from contextlib import nullcontext

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select, WebDriverWait

ROOT = Path(__file__).resolve().parents[1]
SCREENSHOTS = Path(os.environ.get("LK_E2E_SCREENSHOT_DIR", ROOT / "storage/test-runs/browser-unassigned/screenshots"))
APP_URL = "http://127.0.0.1"
TEST_OPT_IN = "loykrathong_db_prelaunch"


def mongo_safety_action(action, payload=None):
    env = os.environ.copy()
    env["NODE_ENV"] = "test"
    if env.get("LK_MONGO_TEST_MODE") != TEST_OPT_IN:
        raise RuntimeError("Set LK_MONGO_TEST_MODE=loykrathong_db_prelaunch to explicitly opt in.")
    result = subprocess.run(
        ["node", "--env-file=.env", "tests/mongo_test_safety.js", action],
        cwd=ROOT,
        input=json.dumps(payload) if payload is not None else None,
        text=True,
        capture_output=True,
        check=True,
        env=env,
    )
    return json.loads(result.stdout)


def free_loopback_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def png_chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)


def make_avatar(path):
    width = height = 64
    rows = b"".join(b"\x00" + bytes((245, (y * 3) % 256, 90)) * width for y in range(height))
    data = (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", struct.pack(">2I5B", width, height, 8, 2, 0, 0, 0))
        + png_chunk(b"IDAT", zlib.compress(rows))
        + png_chunk(b"IEND", b"")
    )
    path.write_bytes(data)


def stage_retained_test_avatars(temp_root, current_run_id):
    storage = temp_root / "storage" / "avatars"
    storage.mkdir(parents=True, exist_ok=True)
    staged = []
    for manifest_path in (ROOT / "storage" / "test-runs").glob("run_*/manifest.json"):
        source_root = manifest_path.parent
        try:
            manifest = json.loads(manifest_path.read_text())
        except (OSError, json.JSONDecodeError):
            continue
        if manifest.get("testRunId") != source_root.name or source_root.name == current_run_id:
            continue
        for relative in manifest.get("files", []):
            name = Path(relative).name
            if not re.fullmatch(r"avt_[A-Za-z0-9_-]+_(?:128|256)\.webp", name):
                continue
            source = (source_root / relative).resolve()
            if not source.is_relative_to(source_root.resolve()) or not source.is_file():
                continue
            target = storage / name
            if not target.exists():
                shutil.copy2(source, target)
                staged.append({"sourceRunId": source_root.name, "file": name})
    return staged


def start_isolated_server(temp_root, port=None, append_log=False):
    if os.environ.get("LK_MONGO_TEST_MODE") != TEST_OPT_IN:
        raise RuntimeError("Set LK_MONGO_TEST_MODE=loykrathong_db_prelaunch to explicitly opt in.")
    port = port or free_loopback_port()
    env = os.environ.copy()
    env.update({
        "NODE_ENV": "test",
        "LK_MONGO_TEST_MODE": TEST_OPT_IN,
        "PORT": str(port),
        "STORAGE_DIR": str(temp_root / "storage" / "avatars"),
        "TEMP_DIR": str(temp_root / "storage" / "temp"),
        "ADMIN_USERNAME": "admin",
        "ADMIN_PASSWORD": "",
        "ADMIN_BOOT_KEY": "",
    })
    log = (temp_root / "server.log").open("a+" if append_log else "w+")
    process = subprocess.Popen(
        ["node", "--env-file=.env", "backend/src/server.js"],
        cwd=ROOT,
        env=env,
        stdout=log,
        stderr=subprocess.STDOUT,
    )
    base_url = f"{APP_URL}:{port}"
    deadline = time.time() + 20
    while time.time() < deadline:
        if process.poll() is not None:
            log.flush()
            raise RuntimeError(f"localhost app exited early:\n{log.read()}")
        try:
            with urllib.request.urlopen(base_url + "/api/festival", timeout=1) as response:
                if response.status == 200:
                    return process, log, base_url
        except (OSError, urllib.error.URLError):
            time.sleep(0.2)
    process.terminate()
    log.flush()
    raise RuntimeError(f"localhost app did not become ready:\n{log.read()}")


def wait_visible(wait, driver, element_id):
    return wait.until(EC.visibility_of_element_located((By.ID, element_id)))


def count_value(text):
    digits = re.sub(r"\D", "", text)
    return int(digits) if digits else None


def wait_fetch(driver, wait, method, path, count=1):
    wait.until(lambda d: d.execute_script(
        "return (window.__lkFetchLog||[]).filter(x=>x.method===arguments[0]&&x.url.includes(arguments[1])).filter(x=>x.status).length",
        method, path,
    ) >= count)


def choose_template(driver, wait, name):
    wait.until(lambda d: len(d.find_elements(By.CSS_SELECTOR, "#creator-templates-grid button")) >= 2)
    template = next(button for button in driver.find_elements(By.CSS_SELECTOR, "#creator-templates-grid button") if name in button.text)
    driver.execute_script("arguments[0].scrollIntoView({block:'center'})", template)
    template.click()
    wait.until(lambda d: any(name in button.text and "selected" in button.get_attribute("class") for button in d.find_elements(By.CSS_SELECTOR, "#creator-templates-grid button")))
    wait.until(lambda d: len(d.find_elements(By.CSS_SELECTOR, "#creator-custom-options .swatch-btn")) >= 2)
    swatch = driver.find_elements(By.CSS_SELECTOR, "#creator-custom-options .swatch-btn")[1]
    driver.execute_script("arguments[0].scrollIntoView({block:'center'})", swatch)
    swatch.click()


def set_creator_profile(driver, nickname, wish, visibility):
    nick = driver.find_element(By.ID, "input-nickname")
    nick.clear()
    nick.send_keys(nickname)
    message = driver.find_element(By.ID, "input-wish-text")
    message.clear()
    message.send_keys(wish)
    Select(driver.find_element(By.ID, "select-visibility")).select_by_value(visibility)


def screenshot(driver, name):
    SCREENSHOTS.mkdir(parents=True, exist_ok=True)
    path = SCREENSHOTS / f"{name}.png"
    if not driver.save_screenshot(str(path)):
        raise RuntimeError(f"could not capture screenshot: {path}")
    print(f"SCREENSHOT {path}")


def get_browser_network(driver, origin):
    urls = {}
    responses = []
    failures = []
    for record in driver.get_log("performance"):
        message = json.loads(record["message"])["message"]
        method = message.get("method")
        params = message.get("params", {})
        if method == "Network.requestWillBeSent":
            urls[params.get("requestId")] = params.get("request", {}).get("url", "")
        elif method == "Network.responseReceived":
            response = params.get("response", {})
            url = response.get("url", "")
            if url.startswith(origin):
                responses.append({"url": url, "status": int(response.get("status", 0))})
        elif method == "Network.loadingFailed":
            request_id = params.get("requestId")
            failures.append({"url": urls.get(request_id, ""), "error": params.get("errorText", "")})
    return responses, failures


def run_browser_e2e():
    global SCREENSHOTS
    test_run_id = f"run_{int(time.time() * 1000):x}_{secrets.token_hex(6)}"
    os.environ["LK_TEST_RUN_ID"] = test_run_id
    run_root = ROOT / "storage" / "test-runs" / test_run_id
    preflight = mongo_safety_action("preflight")
    run_root.mkdir(parents=True, exist_ok=False)
    result_root = ROOT / "docs" / "verification" / "phase3" / test_run_id
    result_root.mkdir(parents=True, exist_ok=False)
    SCREENSHOTS = Path(os.environ.get("LK_E2E_SCREENSHOT_DIR", result_root / "screenshots"))
    print("MONGODB PREFLIGHT", json.dumps({"database": preflight["database"], "collections": preflight["collections"], "counts": preflight["counts"], "runCounts": preflight["runCounts"], "topology": preflight["topology"]}))
    run_passed = False
    checks = []
    backend_pids = []
    persistence = {}
    after = None
    browser_info = {}
    expected_offline_release_failures = 0
    staged_avatar_files = stage_retained_test_avatars(run_root, test_run_id)
    with nullcontext(run_root) as temp:
        temp_root = Path(temp)
        avatar_path = temp_root / "avatar.png"
        make_avatar(avatar_path)
        server, server_log, base_url = start_isolated_server(temp_root)
        backend_pids.append(server.pid)
        baseline = None
        driver = None
        browser_guest_id = None
        try:
            baseline = mongo_safety_action("baseline")
            options = Options()
            options.binary_location = os.environ.get("CHROME_BIN", "/usr/bin/google-chrome")
            options.add_argument("--headless=new")
            options.add_argument("--no-sandbox")
            options.add_argument("--disable-dev-shm-usage")
            options.add_argument("--window-size=1440,1000")
            options.set_capability("goog:loggingPrefs", {"browser": "ALL", "performance": "ALL"})
            driver = webdriver.Chrome(options=options)
            driver.execute_cdp_cmd("Network.enable", {})
            driver.execute_cdp_cmd("Page.addScriptToEvaluateOnNewDocument", {"source": r"""
              window.__lkFetchLog = [];
              const nativeFetch = window.fetch.bind(window);
              window.fetch = async (...args) => {
                const url = new URL(args[0], location.href).href;
                const method = (args[1] && args[1].method || 'GET').toUpperCase();
                try {
                  const response = await nativeFetch(...args);
                  window.__lkFetchLog.push({url, method, status: response.status});
                  return response;
                } catch (error) {
                  window.__lkFetchLog.push({url, method, error: String(error), expectedOffline: Boolean(window.__lkExpectOffline)});
                  throw error;
                }
              };
            """})
            wait = WebDriverWait(driver, 20)

            # Real application server, real relative API, and no embedded fallback.
            driver.get(base_url + "/")
            wait_visible(wait, driver, "view-home")
            wait.until(lambda d: d.execute_script(
                "return parseFloat(getComputedStyle(document.getElementById('btn-nav-home')).borderRadius)>0"
            ))
            wait.until(lambda d: len(d.execute_script("return window.__lkFetchLog||[]")) >= 2)
            assert "เชื่อมต่อระบบสด" in driver.find_element(By.ID, "nav-connection-status").text
            starting_krathong = count_value(driver.find_element(By.ID, "stat-krathong-count").text)
            starting_lantern = count_value(driver.find_element(By.ID, "stat-lantern-count").text)
            assert starting_krathong is not None and starting_lantern is not None
            screenshot(driver, "desktop-home")
            print("PASS Home Page loaded from localhost backend")
            checks.append("localhost app, live connection, home stats")

            # Krathong creator: template, color, profile, all privacy options, and avatar upload.
            driver.find_element(By.ID, "btn-home-krathong").click()
            wait_visible(wait, driver, "view-creator")
            choose_template(driver, wait, "กระทงบัวหลวงสีชมพูทิพย์")
            privacy = Select(driver.find_element(By.ID, "select-visibility"))
            assert {o.get_attribute("value") for o in privacy.options} == {"PUBLIC", "AVATAR_ONLY", "ANONYMOUS"}
            for value in ("AVATAR_ONLY", "ANONYMOUS", "PUBLIC"):
                privacy.select_by_value(value)
                assert driver.find_element(By.ID, "preview-privacy-badge").text
            set_creator_profile(driver, "Browser Test K", "คำอธิษฐานทดสอบกระทงจาก browser จริง", "PUBLIC")
            driver.find_element(By.ID, "input-avatar-file").send_keys(str(avatar_path))
            wait_visible(wait, driver, "avatar-cropper-panel")
            wait_fetch(driver, wait, "POST", "/api/uploads/avatar")
            driver.find_element(By.ID, "input-crop-zoom").send_keys("1.2")
            driver.find_element(By.ID, "btn-confirm-crop").click()
            wait_fetch(driver, wait, "POST", "/api/uploads/avatar", count=2)
            consent = driver.find_element(By.ID, "chk-avatar-consent")
            if not consent.is_selected():
                consent.click()
            screenshot(driver, "desktop-krathong-creator-avatar")
            print("PASS Krathong customization, avatar crop/upload/preview, and four privacy options")
            checks.append("Krathong customization, avatar upload, and four privacy options")

            driver.find_element(By.ID, "btn-open-release-stage-final").click()
            wait_visible(wait, driver, "release-stage-modal")
            time.sleep(0.4)
            screenshot(driver, "krathong-release-animation")

            # An unavailable backend must preserve the unsent wish and surface an error without local fallback.
            port = int(base_url.rsplit(":", 1)[1])
            driver.execute_script("window.__lkExpectOffline=true")
            server.terminate()
            server.wait(timeout=10)
            driver.find_element(By.ID, "btn-trigger-release").click()
            wait.until(lambda d: any("ไม่สามารถเชื่อมต่อระบบได้" in toast.text for toast in d.find_elements(By.CSS_SELECTOR, "#toast-container > div")))
            assert driver.find_element(By.ID, "release-stage-modal").is_displayed()
            assert driver.find_element(By.ID, "input-wish-text").get_attribute("value") == "คำอธิษฐานทดสอบกระทงจาก browser จริง"
            expected_offline_release_failures = driver.execute_script(
                "return (window.__lkFetchLog||[]).filter(x=>x.method==='POST'&&x.url.includes('/api/releases')&&x.error).length"
            )
            assert expected_offline_release_failures == 1
            assert driver.execute_script("return Object.keys(localStorage).length") == 0
            checks.append("backend outage showed an error, retained the wish, and used no browser storage fallback")
            server, server_log, base_url = start_isolated_server(temp_root, port=port, append_log=True)
            backend_pids.append(server.pid)
            driver.execute_script("window.__lkExpectOffline=false")

            driver.find_element(By.ID, "btn-trigger-release").click()
            wait_visible(wait, driver, "view-live")
            wait_visible(wait, driver, "modal-lookup")
            krathong_lookup = driver.find_element(By.ID, "lookup-code-display").text
            assert re.fullmatch(r"[0-9a-f]{32}", krathong_lookup)
            driver.find_element(By.ID, "btn-close-lookup").click()
            wait.until(lambda d: count_value(d.find_element(By.ID, "live-stat-krathong").text) == starting_krathong + 1)
            wait.until(lambda d: "กระทงของคุณ" in d.find_element(By.ID, "my-priority-text").text)
            wait_fetch(driver, wait, "POST", "/api/releases")
            wait.until(lambda d: "Browser Test K" in d.find_element(By.ID, "live-quick-strip").text)
            screenshot(driver, "desktop-live-after-krathong")
            print("PASS Krathong release animation, own-release priority, nickname and Live scene")
            checks.append("Krathong release and immediate own-release priority")

            # Detail and heart are served by the real API.
            driver.find_element(By.ID, "btn-live-latest").click()
            wait_visible(wait, driver, "modal-release-detail")
            assert driver.find_element(By.ID, "detail-nickname").text == "Browser Test K"
            assert "คำอธิษฐานทดสอบกระทง" in driver.find_element(By.ID, "detail-wish-text").text
            wait.until(lambda d: d.execute_script("const i=document.querySelector('#detail-avatar-box img');return Boolean(i&&i.complete&&i.naturalWidth>0)"))
            driver.find_element(By.ID, "btn-detail-heart").click()
            wait.until(lambda d: driver.find_element(By.ID, "detail-heart-count").text == "1")
            screenshot(driver, "release-detail-heart")
            driver.find_element(By.ID, "btn-close-detail-modal").click()
            print("PASS Release Detail, owner Avatar endpoint, nickname/wish, and Heart Reaction")
            checks.append("Release Detail, Avatar, wish, and Heart Reaction")

            # Lantern creator and its separate release animation.
            wait.until(lambda d: d.execute_script("return document.querySelectorAll('#toast-container > div').length===0"))
            create_lantern = driver.find_element(By.ID, "btn-live-create-lantern")
            driver.execute_script("arguments[0].scrollIntoView({block:'center'})", create_lantern)
            create_lantern.click()
            wait_visible(wait, driver, "view-creator")
            choose_template(driver, wait, "โคมบัวสวรรค์ชมพูพาสเทล")
            set_creator_profile(driver, "Browser Test L", "คำอธิษฐานทดสอบโคมจาก browser จริง", "AVATAR_ONLY")
            screenshot(driver, "desktop-lantern-creator")
            driver.find_element(By.ID, "btn-open-release-stage-final").click()
            wait_visible(wait, driver, "release-stage-modal")
            time.sleep(0.4)
            screenshot(driver, "lantern-release-animation")
            driver.find_element(By.ID, "btn-trigger-release").click()
            wait_visible(wait, driver, "view-live")
            wait_visible(wait, driver, "modal-lookup")
            lantern_lookup = driver.find_element(By.ID, "lookup-code-display").text
            assert re.fullmatch(r"[0-9a-f]{32}", lantern_lookup) and lantern_lookup != krathong_lookup
            driver.find_element(By.ID, "btn-close-lookup").click()
            wait.until(lambda d: count_value(d.find_element(By.ID, "live-stat-lantern").text) == starting_lantern + 1)
            wait.until(lambda d: count_value(d.find_element(By.ID, "live-stat-krathong").text) == starting_krathong + 1)
            wait.until(lambda d: "โคมของคุณ" in d.find_element(By.ID, "my-priority-text").text)
            wait_fetch(driver, wait, "POST", "/api/releases", count=2)
            wait.until(lambda d: "Browser Test L" in d.find_element(By.ID, "live-quick-strip").text)
            screenshot(driver, "desktop-combined-live")
            print("PASS Lantern customization/release and combined Krathong + Lantern Live Festival")
            checks.append("Lantern release and combined Live Festival")

            # Desktop and mobile layout checks; canvas is resized by the app itself.
            desktop = driver.execute_script("return {w:innerWidth,doc:document.documentElement.scrollWidth,canvas:document.getElementById('live-festival-canvas').width}")
            assert desktop["w"] >= 1200 and desktop["doc"] <= desktop["w"] + 2, desktop
            driver.set_window_size(390, 844)
            wait.until(lambda d: d.execute_script(
                "const c=document.getElementById('live-festival-canvas');return c.width>=300&&c.width<=420"
            ))
            mobile = driver.execute_script("return {w:innerWidth,doc:document.documentElement.scrollWidth,canvas:document.getElementById('live-festival-canvas').width}")
            assert mobile["w"] <= 430 and mobile["doc"] <= mobile["w"] + 2, mobile
            screenshot(driver, "mobile-combined-live")
            assert driver.find_element(By.ID, "btn-live-my-release").is_displayed()
            print(f"PASS responsive layout desktop={desktop} mobile={mobile}")
            checks.append("desktop/mobile responsive layout")

            # Confirm successful same-origin API calls and absence of silent fallback.
            fetch_log = driver.execute_script("return window.__lkFetchLog||[]")
            local_api = [x for x in fetch_log if x["url"].startswith(base_url + "/api/") and "status" in x]
            failed_fetch = [x for x in fetch_log if "error" in x]
            unexpected_fetch = [x for x in failed_fetch if not x.get("expectedOffline")]
            expected_release_failure = [x for x in failed_fetch if x.get("expectedOffline") and x["method"] == "POST" and "/api/releases" in x["url"]]
            assert local_api and not unexpected_fetch and len(expected_release_failure) == 1, {"local_api": local_api, "failed_fetch": failed_fetch}
            assert all(x.get("status", 500) < 400 for x in local_api), local_api
            checks.append("first-run localhost API calls succeeded without browser fallback")

            stored = driver.execute_async_script(r"""
              const done = arguments[0];
              fetch('/api/me/releases').then(r => r.json()).then(data => done(data.releases || [])).catch(() => done([]));
            """)
            assert len(stored) == 2, f"expected two backend-persisted releases, got {len(stored)}"
            assert {r["type"] for r in stored} == {"KRATHONG", "LANTERN"}
            assert all(r.get("id") for r in stored)
            release_by_type = {r["type"]: r for r in stored}
            expected_krathong = {
                "templateId": "krathong_pink_lotus",
                "flowerColor": "#ffffff",
                "ornamentType": "jasmine_crown",
                "candleColor": "#fde047",
            }
            expected_lantern = {
                "templateId": "lantern_celestial_lotus",
                "shape": "lotus_lantern",
                "bodyColor": "#f472b6",
                "innerLightColor": "#fef08a",
                "pattern": "lanna_floral",
            }
            for type_name, expected in (("KRATHONG", expected_krathong), ("LANTERN", expected_lantern)):
                release = release_by_type[type_name]
                assert release["templateId"] == expected["templateId"]
                assert all(release["customization"].get(k) == v for k, v in expected.items() if k != "templateId"), release
            checks.append("customization persisted in backend response")
            source = r"""
              const { MongoClient } = require('mongodb');
              (async () => {
                const client = new MongoClient(process.env.MONGO_URI, {serverSelectionTimeoutMS: 5000});
                try {
                  await client.connect();
                  const ids = JSON.parse(require('fs').readFileSync(0, 'utf8'));
                  const docs = await client.db(process.env.MONGO_DB_NAME).collection('releases').find({_id: {$in: ids}, testRunId: process.env.LK_TEST_RUN_ID}).toArray();
                  process.stdout.write(JSON.stringify(docs.map(({id, type, guestId, avatarAssetId, avatarConsent, templateId, customization, testRunId}) => ({id, type, guestId, avatarAssetId, avatarConsent, templateId, customization, testRunId}))));
                } finally { await client.close(); }
              })().catch(() => process.exit(1));
            """
            persisted = subprocess.run(
                ["node", "--env-file=.env", "-e", source],
                input=json.dumps([r["id"] for r in stored]),
                text=True,
                capture_output=True,
                check=True,
                env=os.environ.copy(),
            )
            releases = json.loads(persisted.stdout)
            assert len(releases) == 2, f"expected two MongoDB-persisted releases, got {len(releases)}"
            assert {r["type"] for r in releases} == {"KRATHONG", "LANTERN"}
            assert all(r.get("guestId") for r in releases)
            assert all(r.get("testRunId") == test_run_id for r in releases)
            assert any(r.get("avatarAssetId") and r.get("avatarConsent") for r in releases)
            db_by_type = {r["type"]: r for r in releases}
            assert all(db_by_type[t]["templateId"] == expected["templateId"] for t, expected in (("KRATHONG", expected_krathong), ("LANTERN", expected_lantern)))
            assert all(db_by_type[t]["customization"].get(k) == v for t, expected in (("KRATHONG", expected_krathong), ("LANTERN", expected_lantern)) for k, v in expected.items() if k != "templateId")
            persistence["mongoBeforeRestart"] = {t: {"id": db_by_type[t]["id"], "templateId": db_by_type[t]["templateId"], "customization": db_by_type[t]["customization"]} for t in db_by_type}

            # Verify durability across a fresh backend OS process, not only a DB reconnect.
            old_pid = server.pid
            port = int(base_url.rsplit(":", 1)[1])
            server.terminate()
            server.wait(timeout=10)
            server_log.flush()
            server_log.close()
            server, server_log, base_url = start_isolated_server(temp_root, port=port, append_log=True)
            backend_pids.append(server.pid)
            assert server.pid != old_pid
            driver.get_log("performance")
            driver.get_log("browser")
            driver.set_window_size(1440, 1000)
            driver.get(base_url + "/")
            wait_visible(wait, driver, "view-home")
            wait.until(lambda d: "เชื่อมต่อระบบสด" in d.find_element(By.ID, "nav-connection-status").text)
            restarted_releases = driver.execute_async_script(r"""
              const done = arguments[0];
              fetch('/api/me/releases').then(r => r.json()).then(data => done(data.releases || [])).catch(() => done([]));
            """)
            assert len(restarted_releases) == 2, f"expected two MongoDB releases after process restart, got {len(restarted_releases)}"
            restarted_by_type = {r["type"]: r for r in restarted_releases}
            for type_name, expected in (("KRATHONG", expected_krathong), ("LANTERN", expected_lantern)):
                release = restarted_by_type[type_name]
                assert release["templateId"] == expected["templateId"]
                assert all(release["customization"].get(k) == v for k, v in expected.items() if k != "templateId"), release
            persistence["afterProcessRestart"] = {t: {"id": restarted_by_type[t]["id"], "templateId": restarted_by_type[t]["templateId"], "customization": restarted_by_type[t]["customization"]} for t in restarted_by_type}
            checks.append(f"backend process restart persistence ({old_pid} -> {server.pid})")

            # The post-restart My Releases flow retrieves persisted designs and passes them to the canvas renderer.
            driver.execute_script(r"""
              window.__lkDrawCaptures = [];
              for (const [name, type] of [['drawKrathongOnCanvas', 'KRATHONG'], ['drawLanternOnCanvas', 'LANTERN']]) {
                const original = window.LKArtwork[name];
                window.LKArtwork[name] = function(...args) {
                  const template = args[4], customization = args[5] || {};
                  if (window.__lkDrawCaptures.length < 500) window.__lkDrawCaptures.push({type, templateId: template && template.id, customization: JSON.parse(JSON.stringify(customization))});
                  return original.apply(this, args);
                };
              }
            """)
            driver.find_element(By.ID, "btn-home-live").click()
            wait_visible(wait, driver, "view-live")
            wait_fetch(driver, wait, "GET", "/api/releases/live")
            driver.find_element(By.ID, "btn-live-my-release").click()
            wait_visible(wait, driver, "modal-my-selector")
            k_button = next(b for b in driver.find_elements(By.CSS_SELECTOR, "#my-selector-list button") if "Browser Test K" in b.text)
            k_button.click()
            wait.until(lambda d: any(c["type"] == "KRATHONG" and c["templateId"] == expected_krathong["templateId"] and all(c["customization"].get(k) == v for k, v in expected_krathong.items() if k != "templateId") for c in d.execute_script("return window.__lkDrawCaptures")))
            driver.find_element(By.ID, "btn-live-my-release").click()
            wait_visible(wait, driver, "modal-my-selector")
            l_button = next(b for b in driver.find_elements(By.CSS_SELECTOR, "#my-selector-list button") if "Browser Test L" in b.text)
            l_button.click()
            wait.until(lambda d: any(c["type"] == "LANTERN" and c["templateId"] == expected_lantern["templateId"] and all(c["customization"].get(k) == v for k, v in expected_lantern.items() if k != "templateId") for c in d.execute_script("return window.__lkDrawCaptures")))
            screenshot(driver, "combined-live-customizations-after-restart")
            checks.append("post-restart backend customizations rendered by Krathong/Lantern canvas")

            responses, failures = get_browser_network(driver, base_url)
            local_failures = [x for x in failures if x["url"].startswith(base_url)]
            http_errors = [x for x in responses if x["status"] >= 400]
            console = driver.get_log("browser")
            console_errors = [x for x in console if x.get("level") == "SEVERE"]
            app_console_errors = [x for x in console_errors if base_url in x.get("message", "") or "Uncaught" in x.get("message", "")]
            print("LOCAL_API_CALLS", len(local_api), "BACKEND_PERSISTED_RELEASES", len(releases))
            print("BROWSER_LOCAL_FAILURES", json.dumps(local_failures, ensure_ascii=False))
            print("BROWSER_HTTP_ERRORS", json.dumps(http_errors, ensure_ascii=False))
            print("BROWSER_CONSOLE_ERRORS", json.dumps(console_errors, ensure_ascii=False))
            if local_failures or http_errors or app_console_errors:
                raise AssertionError("local browser errors detected; see diagnostics above")
            restarted_fetch_log = driver.execute_script("return window.__lkFetchLog||[]")
            restarted_api = [x for x in restarted_fetch_log if x["url"].startswith(base_url + "/api/")]
            restarted_failures = [x for x in restarted_fetch_log if "error" in x]
            assert restarted_api and not restarted_failures
            assert all(x.get("status", 500) < 400 for x in restarted_api), restarted_api
            checks.append("post-restart localhost API calls succeeded without fallback")
            print("PASS browser requests reached localhost backend; records were confirmed in MongoDB")
            print("ALL MONGODB BROWSER REGRESSION CHECKS PASSED")
            run_passed = True
        finally:
            if driver:
                try:
                    capabilities = driver.capabilities
                    browser_info = {
                        "name": capabilities.get("browserName"),
                        "version": capabilities.get("browserVersion"),
                        "chromedriverVersion": capabilities.get("chrome", {}).get("chromedriverVersion"),
                    }
                except Exception:
                    pass
                try:
                    browser_guest_id = driver.execute_script("return window.__lkGuestId||null")
                except Exception:
                    pass
            if driver:
                try:
                    driver.quit()
                except Exception:
                    pass
            if server.poll() is None:
                server.terminate()
                try:
                    server.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    server.kill()
                    server.wait(timeout=5)
            server_log.flush()
            server_log.seek(0)
            logs = server_log.read()
            server_log.close()
            if logs.strip():
                print("LOCAL_SERVER_LOG", logs.strip())
            if baseline:
                after = mongo_safety_action("postflight", {"baseline": baseline["baseline"], "indexes": preflight["indexes"]})
                print("MONGODB POSTFLIGHT", json.dumps({"database": after["database"], "collections": after["collections"], "counts": after["counts"], "runCounts": after["runCounts"]}))
            files = [str(path.relative_to(run_root)) for path in run_root.rglob("*") if path.is_file()]
            screenshot_files = [path for path in SCREENSHOTS.glob("*.png")]
            screenshots = [str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path) for path in screenshot_files]
            run_counts = {name: counts.get(test_run_id, 0) for name, counts in (after["runCounts"].items() if after else [])}
            (run_root / "manifest.json").write_text(json.dumps({
                "testRunId": test_run_id,
                "database": "loykrathong_db",
                "result": "passed" if run_passed else "failed",
                "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "browserGuestId": browser_guest_id,
                "files": files,
                "screenshots": screenshots,
                "databaseRecords": run_counts,
                "stagedRetainedAvatarFiles": staged_avatar_files,
            }, ensure_ascii=False, indent=2))
            (result_root / "results.json").write_text(json.dumps({
                "status": "DONE" if run_passed else "FAILED",
                "testRunId": test_run_id,
                "database": "loykrathong_db",
                "browser": browser_info,
                "checks": checks,
                "backendProcessIds": backend_pids,
                "persistence": persistence,
                "databaseRecords": run_counts,
                "stagedRetainedAvatarFiles": staged_avatar_files,
                "screenshots": screenshots,
                "networkErrors": local_failures if "local_failures" in locals() else [],
                "httpErrors": http_errors if "http_errors" in locals() else [],
                "severeConsoleErrors": console_errors if "console_errors" in locals() else [],
                "expectedOfflineReleaseFailures": expected_offline_release_failures,
            }, ensure_ascii=False, indent=2))
            print("TEST RUN MANIFEST", run_root / "manifest.json")
            print("TEST RESULTS", result_root / "results.json")
    assert run_root.exists(), "retained browser test run directory is missing"


if __name__ == "__main__":
    run_browser_e2e()
