#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const baseUrl = process.env.LOYKRATHONG_BASE_URL || 'https://aams.asia/events/';
const chromeBin = process.env.CHROME_BIN || '/usr/bin/google-chrome';
const screenshotDir = '/tmp/loykrathong-homepage-after';
const viewports = [
  ['desktop', 1440, 900],
  ['desktop-short', 1280, 720],
  ['desktop-breakpoint', 1200, 800],
  ['tablet-wide', 1199, 800],
  ['tablet-landscape', 1024, 768],
  ['tablet-portrait', 768, 1024],
  ['mobile', 390, 844],
  ['mobile-small', 360, 800],
];

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(check, message, timeoutMs = 12000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const value = await check();
    if (value) return value;
    await delay(100);
  }
  throw new Error(`Timed out: ${message}`);
}

async function main() {
  fs.mkdirSync(screenshotDir, { recursive: true });
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loykrathong-homepage-browser-'));
  const chrome = spawn(chromeBin, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--remote-debugging-port=0', `--user-data-dir=${profileDir}`, 'about:blank',
  ], { stdio: 'ignore' });

  let socket;
  let requestId = 0;
  const pending = new Map();
  const browserErrors = [];

  try {
    const activePortFile = path.join(profileDir, 'DevToolsActivePort');
    await waitFor(() => fs.existsSync(activePortFile), 'Chrome DevTools port');
    const port = fs.readFileSync(activePortFile, 'utf8').split('\n')[0];
    const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
    const page = targets.find((target) => target.type === 'page');
    assert.ok(page, 'Chrome page target exists');

    socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        pending.get(message.id)(message);
        pending.delete(message.id);
      } else if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
        const { text, url, source } = message.params.entry;
        browserErrors.push({ text, url, source });
      }
    });

    const cdp = (method, params = {}) => new Promise((resolve) => {
      const id = ++requestId;
      pending.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async (expression) => {
      const result = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.result.exceptionDetails) throw new Error(result.result.exceptionDetails.text);
      return result.result.result.value;
    };
    const tap = async (selector) => {
      const point = await evaluate(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,visible:r.width>0&&r.height>0}; })()`);
      assert.ok(point?.visible, `visible element: ${selector}`);
      await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
      await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
      await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    };
    const key = async (name, code, keyCode) => {
      const event = { key: name, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode };
      if (name === 'Enter') { event.text = '\r'; event.unmodifiedText = '\r'; }
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
    };
    const home = async () => {
      if (!(await evaluate("!document.getElementById('view-home').classList.contains('hidden')"))) {
        await tap('#btn-nav-brand');
        await waitFor(() => evaluate("!document.getElementById('view-home').classList.contains('hidden')"), 'return to Home');
      }
    };
    const openMobileMenu = async () => {
      await tap('#btn-nav-menu');
      await waitFor(() => evaluate("document.getElementById('btn-nav-menu').getAttribute('aria-expanded')==='true'"), 'mobile menu opens');
    };
    const checkMoreAlignment = async (stage) => {
      await tap('#btn-nav-more');
      const rows = await evaluate(`([...document.querySelectorAll('#nav-secondary-menu button')].map(button => {
        const rect = button.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(button);
        return {id:button.id, left:rect.left, width:rect.width, textLeft:range.getBoundingClientRect().left, align:getComputedStyle(button).textAlign};
      }))`);
      const screenshot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(screenshotDir, `more-${stage}.png`), Buffer.from(screenshot.result.data, 'base64'));
      assert.ok(rows.every(row => row.align === 'left'), `More labels stay left aligned after ${stage}: ${JSON.stringify(rows)}`);
      assert.ok(rows.every(row => Math.abs(row.textLeft - rows[0].textLeft) <= 1 && Math.abs(row.width - rows[0].width) <= 1),
        `More rows and labels stay aligned after ${stage}: ${JSON.stringify(rows)}`);
      await key('Escape', 'Escape', 27);
      console.log(`PASS More alignment after ${stage}`);
    };
    const navigateFromMobileMenu = async (selector, viewId) => {
      await home();
      await openMobileMenu();
      await tap(selector);
      await waitFor(() => evaluate(`!document.getElementById(${JSON.stringify(viewId)}).classList.contains('hidden')`), `${selector} destination`);
      assert.equal(await evaluate("document.getElementById('btn-nav-menu').getAttribute('aria-expanded')"), 'false', `${selector} closes the menu`);
    };

    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Log.enable');
    await cdp('Page.navigate', { url: baseUrl });
    await waitFor(() => evaluate("document.readyState==='complete'&&!!document.getElementById('view-home')"), 'Homepage loads');

    // Fail before implementation if the responsive header contract is not present.
    assert.ok(await evaluate("!!document.getElementById('header-main-row')"), 'explicit header main row exists');
    assert.ok(await evaluate("!!document.getElementById('btn-nav-menu')"), 'hamburger exists');
    assert.ok(await evaluate("!!document.getElementById('btn-nav-more')"), 'desktop More menu exists');
    assert.deepEqual(await evaluate("(()=>{const ids=[...document.querySelectorAll('#site-navigation [id],#home-cta-group [id]')].map(e=>e.id);return ids.filter((id,index)=>ids.indexOf(id)!==index)})()"), [], 'navigation and CTA IDs are not duplicated');

    for (const [name, width, height] of viewports) {
      await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
      await home();
      await evaluate('window.scrollTo(0,0)');
      await delay(250);
      const layout = await evaluate(`(() => {
        const title=document.getElementById('home-title');
        const krathong=document.getElementById('btn-home-krathong');
        const lantern=document.getElementById('btn-home-lantern');
        const header=document.getElementById('header-main-row');
        const brand=document.getElementById('btn-nav-brand');
        const nav=document.getElementById('site-navigation');
        const audio=document.getElementById('btn-toggle-audio');
        const rect=e=>e.getBoundingClientRect();
        const tr=rect(title), kr=rect(krathong), lr=rect(lantern), br=rect(brand), nr=rect(nav), ar=rect(audio);
        return {width:innerWidth,height:innerHeight,scrollY,documentWidth:document.documentElement.scrollWidth,
          homeClass:document.getElementById('view-home').className,sectionTop:rect(document.getElementById('view-home')).top,
          headerHeight:rect(header).height,titleBottom:tr.bottom,krathongBottom:kr.bottom,lanternBottom:lr.bottom,
          brandRight:br.right,navLeft:nr.left,navRight:nr.right,audioLeft:ar.left,navDisplay:getComputedStyle(nav).display,
          audioWidth:ar.width,audioLabel:audio.getAttribute('aria-label'),
          ctaGap:Math.abs(kr.left-lr.left),krathongHeight:kr.height,lanternHeight:lr.height,
          krathongTop:kr.top,lanternTop:lr.top,welcomeTop:rect(document.getElementById('home-aconnii-welcome')).top,
          welcomeHeight:rect(document.getElementById('home-aconnii-welcome')).height,mascotWidth:rect(document.getElementById('home-mascot-hero-img')).width,
          welcomeAfterCtas:!!(document.getElementById('btn-home-lantern').compareDocumentPosition(document.getElementById('home-aconnii-welcome'))&Node.DOCUMENT_POSITION_FOLLOWING)};
      })()`);
      if (process.env.HOMEPAGE_DEBUG_LAYOUT === '1') console.log(`LAYOUT ${JSON.stringify(layout)}`);
      assert.ok(layout.documentWidth <= width + 1, `no horizontal overflow at ${width}x${height}: ${JSON.stringify(layout)}`);
      assert.ok(layout.titleBottom < height && layout.krathongBottom < height && layout.lanternBottom < height,
        `Hero title and both CTAs are in the initial viewport at ${width}x${height}: ${JSON.stringify(layout)}`);
      assert.ok(layout.welcomeAfterCtas, 'Aconnii welcome follows Hero CTAs');
      assert.ok(layout.welcomeTop >= layout.lanternBottom - 1 && layout.welcomeHeight <= 100 && layout.mascotWidth <= 48,
        `compact Aconnii support card follows the CTAs without dominating: ${JSON.stringify(layout)}`);
      if (width >= 640) assert.ok(Math.abs(layout.krathongTop - layout.lanternTop) < 2, 'primary CTAs stay side by side when space permits');
      else assert.ok(layout.lanternTop >= layout.krathongBottom - 1, 'mobile primary CTAs stack vertically');
      if (width >= 1200) {
        assert.ok(layout.navDisplay === 'flex' && layout.brandRight <= layout.navLeft + 1 && layout.navRight <= layout.audioLeft + 1,
          `Desktop brand, nav and audio fit on one row at ${width}px: ${JSON.stringify(layout)}`);
      }
      if (width < 1200) {
        assert.equal(await evaluate("getComputedStyle(document.getElementById('btn-nav-menu')).display!=='none'"), true, 'mobile hamburger is visible');
        if (width < 768) {
          assert.ok(layout.krathongHeight >= 44 && layout.lanternHeight >= 44, 'mobile Hero CTAs meet touch target height');
          assert.ok(layout.audioWidth <= 52 && ['เปิดเสียง','ปิดเสียง'].includes(layout.audioLabel), 'compact mobile sound toggle keeps an accessible state label');
        }
      } else {
        assert.equal(await evaluate("getComputedStyle(document.getElementById('btn-nav-menu')).display==='none'"), true, 'desktop hamburger is hidden');
      }
      const screenshot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(screenshotDir, `after-${name}-${width}x${height}.png`), Buffer.from(screenshot.result.data, 'base64'));
      console.log(`PASS initial viewport ${width}x${height}`);
    }

    await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await home();
    await tap('#btn-nav-home');
    await checkMoreAlignment('home-navigation');
    await tap('#btn-nav-more');
    assert.equal(await evaluate("document.getElementById('btn-nav-more').getAttribute('aria-expanded')"), 'true', 'desktop More opens');
    assert.ok(await evaluate("getComputedStyle(document.getElementById('nav-secondary-menu')).display!=='none'"), 'secondary navigation becomes visible');
    await key('Escape', 'Escape', 27);
    assert.equal(await evaluate("document.getElementById('btn-nav-more').getAttribute('aria-expanded')"), 'false', 'Escape closes desktop More');
    assert.equal(await evaluate("document.activeElement.id"), 'btn-nav-more', 'Escape restores focus to desktop More');
    await evaluate("document.getElementById('btn-nav-more').focus()");
    await key('Enter', 'Enter', 13);
    const moreKeyboardState = await evaluate("({active:document.activeElement.id,expanded:document.getElementById('btn-nav-more').getAttribute('aria-expanded'),outline:getComputedStyle(document.getElementById('btn-nav-more')).outlineStyle})");
    assert.equal(moreKeyboardState.expanded, 'true', `keyboard Enter opens desktop More: ${JSON.stringify(moreKeyboardState)}`);
    assert.equal(moreKeyboardState.outline, 'solid', 'keyboard focus is visible on desktop More');
    await key('Escape', 'Escape', 27);
    await tap('#btn-nav-more');
    await tap('#home-title');
    assert.equal(await evaluate("document.getElementById('btn-nav-more').getAttribute('aria-expanded')"), 'false', 'outside click closes desktop More');

    await tap('#btn-home-krathong');
    await waitFor(() => evaluate("!document.getElementById('view-creator').classList.contains('hidden')"), 'Krathong Hero CTA opens Creator');
    assert.ok((await evaluate("document.getElementById('creator-heading').textContent")).includes('กระทง'), 'Krathong Hero CTA selects Krathong');
    await checkMoreAlignment('krathong');
    await tap('#btn-nav-brand');
    await waitFor(() => evaluate("!document.getElementById('view-home').classList.contains('hidden')"), 'return Home after Krathong CTA');
    await tap('#btn-home-lantern');
    await waitFor(() => evaluate("!document.getElementById('view-creator').classList.contains('hidden')"), 'Lantern Hero CTA opens Creator');
    assert.ok((await evaluate("document.getElementById('creator-heading').textContent")).includes('โคมลอย'), 'Lantern Hero CTA selects Lantern');
    await checkMoreAlignment('lantern');
    await tap('#btn-nav-brand');
    await waitFor(() => evaluate("!document.getElementById('view-home').classList.contains('hidden')"), 'return Home after Lantern CTA');
    await tap('#btn-home-live');
    await waitFor(() => evaluate("!document.getElementById('view-live').classList.contains('hidden')"), 'Live Hero CTA opens Live');
    await checkMoreAlignment('live');
    await tap('#btn-nav-brand');
    await waitFor(() => evaluate("!document.getElementById('view-home').classList.contains('hidden')"), 'return Home after Live CTA');
    for (const [button, view, stage] of [['#btn-nav-my-wishes', 'view-my-wishes', 'my-wishes'], ['#btn-nav-admin', 'view-admin', 'admin']]) {
      await tap('#btn-nav-more');
      await tap(button);
      await waitFor(() => evaluate(`!document.getElementById('${view}').classList.contains('hidden')`), stage);
      await checkMoreAlignment(stage);
    }

    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await home();
    await evaluate("document.getElementById('btn-nav-menu').focus()");
    await key('Enter', 'Enter', 13);
    assert.equal(await evaluate("document.getElementById('btn-nav-menu').getAttribute('aria-expanded')"), 'true', 'keyboard Enter opens mobile menu');
    await key('Escape', 'Escape', 27);
    assert.equal(await evaluate("document.activeElement.id"), 'btn-nav-menu', 'Escape restores focus to mobile menu toggle');
    await openMobileMenu();
    const mobileMenu = await evaluate("(() => {const m=document.getElementById('site-navigation'),r=m.getBoundingClientRect(),h=document.querySelector('header').getBoundingClientRect();return {position:getComputedStyle(m).position,menuTop:r.top,menuBottom:r.bottom,headerTop:h.top,headerBottom:h.bottom,ids:['btn-nav-home','btn-nav-create-krathong','btn-nav-create-lantern','btn-nav-live','btn-nav-my-wishes','btn-nav-lookup','btn-nav-admin'].every(id=>m.contains(document.getElementById(id)))}})()");
    assert.equal(mobileMenu.position, 'static', 'mobile menu remains in document flow');
    assert.ok(mobileMenu.ids, 'all existing destinations are in mobile menu');
    assert.ok(mobileMenu.menuTop >= mobileMenu.headerTop && mobileMenu.headerBottom >= mobileMenu.menuBottom - 1, 'expanded mobile menu adds header height rather than covering content');
    await key('Escape', 'Escape', 27);
    assert.equal(await evaluate("document.getElementById('btn-nav-menu').getAttribute('aria-expanded')"), 'false', 'Escape closes mobile menu');
    await openMobileMenu();
    await tap('#home-title');
    assert.equal(await evaluate("document.getElementById('btn-nav-menu').getAttribute('aria-expanded')"), 'false', 'outside click closes mobile menu');

    await navigateFromMobileMenu('#btn-nav-create-krathong', 'view-creator');
    assert.ok((await evaluate("document.getElementById('creator-heading').textContent")).includes('กระทง'), 'mobile Krathong nav selects Krathong');
    await navigateFromMobileMenu('#btn-nav-create-lantern', 'view-creator');
    assert.ok((await evaluate("document.getElementById('creator-heading').textContent")).includes('โคมลอย'), 'mobile Lantern nav selects Lantern');
    await navigateFromMobileMenu('#btn-nav-live', 'view-live');
    await navigateFromMobileMenu('#btn-nav-my-wishes', 'view-my-wishes');
    await home();
    await openMobileMenu();
    await tap('#btn-nav-lookup');
    await waitFor(() => evaluate("!document.getElementById('modal-lookup').classList.contains('hidden')"), 'Lookup opens');
    await tap('#btn-close-lookup');
    await home();
    await navigateFromMobileMenu('#btn-nav-admin', 'view-admin');

    await home();
    const audioBefore = await evaluate("document.getElementById('btn-toggle-audio').textContent");
    await tap('#btn-toggle-audio');
    await delay(150);
    await tap('#btn-toggle-audio');
    await delay(150);
    assert.equal(await evaluate("document.getElementById('btn-toggle-audio').textContent"), audioBefore, 'sound toggle can be turned on and restored');
    const unexpectedBrowserErrors = browserErrors.filter((entry) =>
      !(entry.source === 'network' && entry.url.includes('/api/admin/') && entry.text.includes('401')));
    assert.deepEqual(unexpectedBrowserErrors, [], `unexpected browser errors: ${JSON.stringify(unexpectedBrowserErrors)}`);
    console.log(`PASS homepage responsive browser checks; expected unauthenticated Admin API 401=${browserErrors.length}; screenshots=${screenshotDir}`);
  } finally {
    if (socket) socket.close();
    chrome.kill('SIGTERM');
    await new Promise((resolve) => {
      if (chrome.exitCode !== null) resolve();
      else { chrome.once('exit', resolve); setTimeout(resolve, 3000).unref(); }
    });
    fs.rmSync(profileDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
