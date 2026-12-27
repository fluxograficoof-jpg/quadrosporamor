'use strict';
// Browser integration test using temporary credentials, database and Chrome profile.
// No production secrets or production requests are used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const handler = require('../api/admin.js');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'qpa-duplicate-'));
const pause = () => new Promise(resolve => setTimeout(resolve, 100));
process.env.ADMIN_USER = 'test-admin';
process.env.ADMIN_PASSWORD = 'test-password';
process.env.SESSION_SECRET = 'test-only-session-secret-at-least-32-characters';
let browser, socket, server;

(async () => {
  // Obtain the authenticated HTML through the real handler for an isolated fixture.
  const login = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end() {} };
  await handler({ method: 'POST', headers: {
    host: 'test.example', origin: 'https://test.example',
    'content-type': 'application/x-www-form-urlencoded',
  }, body: 'action=login&user=test-admin&password=test-password' }, login);
  assert.equal(login.statusCode, 303);
  const page = { setHeader() {}, end(html) { this.html = html; } };
  await handler({ method: 'GET', headers: { cookie: login.headers['Set-Cookie'].split(';')[0] } }, page);
  assert.equal(page.statusCode, 200);
  server = http.createServer((req, res) => {
    if (req.url.startsWith('/api/admin?')) {
      req.headers.cookie = login.headers['Set-Cookie'].split(';')[0];
      return handler(req, res);
    }
    if (req.url === '/admin') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(page.html);
    }
    if (!/^\/images\/(?:variacoes\/)?[\w.-]+\.webp$/.test(req.url)) {
      res.writeHead(404); return res.end();
    }
    const file = path.join(root, req.url);
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.setHeader('Content-Type', 'image/webp');
    res.end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  let launchError;
  browser.on('error', error => { launchError = error; });
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) {
    if (launchError) throw launchError;
    await pause();
  }
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let id = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const result = JSON.parse(event.data);
    const waiter = pending.get(result.id);
    if (waiter) {
      pending.delete(result.id);
      clearTimeout(waiter.timer);
      result.error ? waiter.reject(result.error) : waiter.resolve(result.result);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const current = ++id;
    const timer = setTimeout(() => { pending.delete(current); reject(Error('CDP timeout: ' + method)); }, 10000);
    pending.set(current, { resolve, reject, timer });
    socket.send(JSON.stringify({ id: current, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, replMode: true });
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const waitFor = async expression => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(expression)) return;
      await pause();
    }
    throw Error('Timed out: ' + expression);
  };
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/admin` });
  await waitFor('typeof db!=="undefined" && db && pendingGeneratedModels.length===30');
  assert.equal(await evaluate('approvedModels().length'),8);
  await evaluate('setAdminTab("review")');
  assert.equal(await evaluate('document.querySelectorAll(".review-card").length'),30);
  assert.equal(await evaluate('document.querySelectorAll(".review-card .review-label")[0].textContent.includes("simula")'),true);
  const screenshot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(profile,'pending-desktop.png'),Buffer.from(screenshot.data,'base64'));
  await evaluate('await changeApproval(models.find(m=>m.id==="variation-01"),"approved")');
  assert.equal(await evaluate('approvedModels().length'),9);
  assert.equal(await evaluate('document.querySelectorAll(".review-card").length'),29);
  await evaluate('await changeApproval(models.find(m=>m.id==="variation-02"),"rejected")');
  assert.equal(await evaluate('document.querySelectorAll(".review-card").length'),28);
  await send('Page.reload');
  await waitFor('typeof db!=="undefined" && db && pendingGeneratedModels.length===30');
  assert.equal(await evaluate('approvalOf(models.find(m=>m.id==="variation-01"))'), 'approved');
  assert.equal(await evaluate('approvalOf(models.find(m=>m.id==="variation-02"))'), 'rejected');
  assert.equal(await evaluate('approvedModels().length'),9);
  await evaluate('setAdminTab("review")');
  assert.equal(await evaluate('document.querySelectorAll(".review-card").length'),28);
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  const mobile = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(profile,'pending-mobile.png'),Buffer.from(mobile.data,'base64'));
  console.log('PASS: all 30 pending, excluded from approved catalog, approve/reject actions and decisions persisted after reload.');
  console.log('Screenshots: '+profile);
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  if (socket) socket.close();
  if (browser) browser.kill();
  if (server) server.close();
});
