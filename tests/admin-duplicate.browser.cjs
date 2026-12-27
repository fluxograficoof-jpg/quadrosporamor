'use strict';
delete process.env.CATALOG_GITHUB_TOKEN;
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
    if(req.url==='/catalog-defaults.js'){res.setHeader('Content-Type','text/javascript');return res.end(fs.readFileSync(path.join(root,'catalog-defaults.js')))}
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/admin` });
  await waitFor('typeof db!=="undefined" && db && document.querySelectorAll(".duplicate-product").length===8');
  await waitFor('pendingGeneratedModels.length>0');
  assert.equal(await evaluate('pendingGeneratedModels.every(m=>m.kind==="mockup" && m.approvalStatus==="pending")'), true);
  assert.equal(await evaluate('approvedModels().length'), 8);
  await evaluate('window.confirm=()=>true; window.original=JSON.stringify(models[0]);document.querySelector(".duplicate-product").click()');
  await waitFor('!duplicating && !document.getElementById("duplicate-notice").hidden');
  assert.equal(await evaluate('pending.length'), 2);
  assert.equal(await evaluate('pending.every(f=>f instanceof File && f.size>0 && f.type==="image/webp")'), true);
  assert.equal(await evaluate('document.activeElement.id'), 'model-name');
  assert.equal(await evaluate('document.getElementById("model-price").value'), '35,00');
  assert.equal(await evaluate('(await tx("readonly",s=>s.getAll())).length'), 0);
  await evaluate('document.getElementById("model-name").value="Kit duplicado";document.getElementById("model-category").value="Kit";document.getElementById("model-desc").value="Nova descricao";document.getElementById("admin-form").requestSubmit()');
  await waitFor('models.some(m=>m.name==="Kit duplicado" && m.approvalStatus==="pending")');
  assert.equal(await evaluate('JSON.stringify(models.find(m=>m.id==="real-01"))===window.original'), true);
  assert.equal(await evaluate('approvedModels().length'), 8);
  assert.equal(await evaluate('(await tx("readonly",s=>s.getAll()))[0].photos.every(p=>p instanceof Blob && p.size>0)'), true);
  await send('Page.reload');
  await waitFor('typeof db!=="undefined" && db && models.some(m=>m.name==="Kit duplicado")');
  await evaluate('window.confirm=()=>true');
  assert.equal(await evaluate('models.find(m=>m.name==="Kit duplicado").category'), 'Kit');
  await evaluate('await changeApproval(models.find(m=>m.name==="Kit duplicado"),"approved")');
  assert.equal(await evaluate('approvedModels().length'), 9);
  await evaluate('await duplicateProduct(models.find(m=>m.name==="Kit duplicado"))');
  assert.equal(await evaluate('pending.length'), 2);
  assert.equal(await evaluate('document.getElementById("model-desc").value'), 'Nova descricao');
  // A failed photo load must preserve the current form and pending photos.
  const formName = await evaluate('document.getElementById("model-name").value');
  await evaluate('await duplicateProduct({...models[0],photos:["/images/missing.webp"]})');
  assert.equal(await evaluate('document.getElementById("model-name").value'), formName);
  assert.equal(await evaluate('pending.length'), 2);
  // New uploads replace reused photos without modifying the source product.
  await evaluate('setPending([new File([new Uint8Array([1,2,3])],"replacement.png",{type:"image/png"})])');
  assert.equal(await evaluate('pending.length'), 1);
  await evaluate('document.getElementById("cancel-duplicate").click()');
  assert.equal(await evaluate('pending.length'), 0);
  assert.equal(await evaluate('document.getElementById("model-name").value'), '');
  assert.equal(await evaluate('(await tx("readonly",s=>s.getAll())).length'), 1);
  // Unsaved price edits must be resolved before starting a copy.
  await evaluate('setDraft(models[0],{price:50});await duplicateProduct(models[0])');
  assert.equal(await evaluate('document.getElementById("create-details").open'), false);
  await evaluate('drafts.clear();await duplicateProduct(models[0])');
  await waitFor('!duplicating && pending.length===2');
  await evaluate('document.getElementById("create-details").scrollIntoView({block:"start"})');
  let screenshot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(profile, 'desktop.png'), Buffer.from(screenshot.data, 'base64'));
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  await evaluate('document.getElementById("create-details").scrollIntoView({block:"start"})');
  screenshot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(profile, 'mobile.png'), Buffer.from(screenshot.data, 'base64'));
  await evaluate('setAdminTab("review");document.getElementById("create-details").open=false;window.scrollTo(0,0)');
  assert.equal(await evaluate('document.querySelectorAll(".review-card").length'), await evaluate('pendingGeneratedModels.length'));
  assert.equal(await evaluate('await exportPhoto(pendingGeneratedModels[0].photos[0])'), 'images/variacoes/variation-01.webp');
  screenshot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(profile, 'pending-mobile.png'), Buffer.from(screenshot.data, 'base64'));
  console.log('PASS: duplicate, edit, save as pending, reload, approve, reuse blob photos, photo failure, replacement, cancel, unsaved changes.');
  console.log('Screenshots: ' + profile);
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  if (socket) socket.close();
  if (browser) browser.kill();
  if (server) server.close();
});
