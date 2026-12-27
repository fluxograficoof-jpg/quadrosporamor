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
  let loggedIn=false;
  const publicHandler=require('../api/catalog.js');
  const nativeFetch=global.fetch;
  let catalog=JSON.parse(fs.readFileSync(path.join(root,'catalog.json'),'utf8')),version=1;
  process.env.CATALOG_GITHUB_TOKEN='test-only-token';
  global.fetch=async(url,options={})=>{
   if(String(url).startsWith('https://api.github.com/repos/fluxograficoof-jpg/quadrosporamor/contents/catalog.json')){
    if(options.method==='PUT'){
     const body=JSON.parse(options.body);
     if(body.sha!==String(version))return new Response('{}',{status:409});
     catalog=JSON.parse(Buffer.from(body.content,'base64').toString('utf8'));version++;
     return new Response('{}',{status:200});
    }
    return new Response(JSON.stringify({sha:String(version),content:Buffer.from(JSON.stringify(catalog)).toString('base64')}),{status:200});
   }
   return nativeFetch(url,options);
  };
  server = http.createServer((req,res)=>{
   if(req.url==='/catalog-defaults.js'){res.setHeader('Content-Type','text/javascript');return res.end(fs.readFileSync(path.join(root,'catalog-defaults.js')))}
   if(req.url==='/test-login'){loggedIn=true;return res.end()}
   if(req.url==='/test-logout'){loggedIn=false;return res.end()}
   if(req.url==='/api/catalog')return publicHandler(req,res);
   if(req.url.startsWith('/api/admin?')){
    if(loggedIn)req.headers.cookie=login.headers['Set-Cookie'].split(';')[0];
    if(req.headers.origin)req.headers.origin='https://'+req.headers.host;
    return handler(req,res);
   }
   if(req.url==='/'||req.url==='/home-admin.js'){
    res.setHeader('Content-Type',req.url==='/'?'text/html; charset=utf-8':'text/javascript');
    return res.end(fs.readFileSync(path.join(root,req.url==='/'?'index.html':'home-admin.js')));
   }
   if(!/^\/images\/(?:variacoes\/|reais\/)?[\w.-]+\.(?:webp|jpg)$/.test(req.url)){res.writeHead(404);return res.end()}
   const file=path.join(root,req.url);if(!fs.existsSync(file)){res.writeHead(404);return res.end()}
   res.setHeader('Content-Type',file.endsWith('.jpg')?'image/jpeg':'image/webp');res.end(fs.readFileSync(file));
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
  await send('Emulation.setDeviceMetricsOverride',{width:1400,height:1000,deviceScaleFactor:1,mobile:false});
  const url=`http://127.0.0.1:${server.address().port}/`;
  await send('Page.navigate',{url});
  await waitFor('document.querySelectorAll(".product-card").length===9');
  assert.equal(await evaluate('document.getElementById("home-admin-tools").hidden'),true);
  assert.equal(await evaluate('document.querySelectorAll(".home-remove").length'),0);
  await evaluate('location.hash="pendentes"');
  await waitFor('document.getElementById("pending-view").hidden');
  assert.equal(await evaluate('(await fetch("/api/admin?catalog=1",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"remove",id:"real-01"})})).status'),401);
  assert.equal(catalog.length,9);
  await evaluate('await fetch("/test-login")');
  await send('Page.reload');
  await waitFor('typeof adminSession!=="undefined" && adminSession && homePending.length===30 && !!homeDB');
  assert.equal(await evaluate('document.getElementById("pending-view").hidden'),false);
  assert.equal(await evaluate('document.querySelectorAll("#pending-grid .product-card").length'),30);
  await evaluate('const source=publishedModels[0];const photo=await(await fetch(source.photos[0])).blob();await new Promise((resolve,reject)=>{const t=homeDB.transaction("models","readwrite");t.objectStore("models").add({...source,id:"local-pending-test",name:"Produto cadastrado no navegador",approvalStatus:"pending",photos:[photo]});t.oncomplete=resolve;t.onerror=reject});await loadHomePending()');
  assert.equal(await evaluate('homePending.length'),31);
  await evaluate('await saveHomeProduct("approve",homePending[0])');
  assert.equal(catalog.length,10);
  assert.equal(await evaluate('homePending.length'),30);
  await evaluate('location.hash="catalogo";window.confirm=()=>true');
  await waitFor('document.querySelectorAll(".home-remove").length===10');
  await evaluate('await saveHomeProduct("remove",publishedModels.find(m=>m.id==="real-01"))');
  assert.equal(catalog.some(m=>m.id==='real-01'),false);
  assert.equal(catalog.length,9);
  await send('Page.reload');
  await waitFor('typeof adminSession!=="undefined" && adminSession && homePending.length===30');
  assert.equal(await evaluate('publishedModels.some(m=>m.id==="real-01")'),false);
  await evaluate('location.hash="pendentes"');
  await send('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true});
  await waitFor('!document.getElementById("pending-view").hidden');
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(path.join(profile,'home-pending-mobile.png'),Buffer.from(screenshot.data,'base64'));
  await evaluate('await fetch("/test-logout")');
  await send('Page.reload');
  await waitFor('typeof adminSession!=="undefined" && !adminSession && document.querySelectorAll(".product-card").length===9');
  assert.equal(await evaluate('document.getElementById("pending-view").hidden'),true);
  assert.equal(await evaluate('document.querySelectorAll(".home-remove").length'),0);
  assert.equal(await evaluate('publishedModels.some(m=>m.id==="variation-01")'),true);
  console.log('PASS: visitor restrictions, authenticated home pending queue, global approval/removal, reload persistence and visitor catalog.');
  console.log('Screenshots: '+profile);
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  if (socket) socket.close();
  if (browser) browser.kill();
  if (server) server.close();
});
