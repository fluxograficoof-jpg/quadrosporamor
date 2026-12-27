'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const handler = require(process.env.ADMIN_HANDLER || '../api/admin.js');

// Test credentials only; production secrets are never used here.
process.env.ADMIN_USER = 'test-admin';
process.env.ADMIN_PASSWORD = 'test-password';
process.env.SESSION_SECRET = 'test-only-session-secret-at-least-32-characters';

async function request(method, { body, headers = {}, url = '/admin' } = {}) {
  const req = {
    method, body, url,
    headers: {
      host: 'shop.example',
      'content-type': 'application/x-www-form-urlencoded',
      ...headers,
    },
  };
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(html) { this.html = html; },
  };
  await handler(req, res);
  return res;
}

const loginBody = new URLSearchParams({
  action: 'login', user: 'test-admin', password: 'test-password',
}).toString();

test('login pages preserve the origin for same-origin form submissions', async () => {
  const page = await request('GET');
  assert.equal(page.statusCode, 200);
  // no-referrer makes HTML form POSTs send Origin: null in browsers.
  assert.equal(page.headers['referrer-policy'], 'same-origin');
  assert.match(page.html, /method="post" action="\/admin"/);
  assert.equal(page.headers['cache-control'], 'private, no-store, max-age=0');
});

test('same-origin login creates a session that opens the admin panel', async () => {
  const login = await request('POST', {
    body: loginBody,
    headers: { origin: 'https://shop.example', 'sec-fetch-site': 'same-origin' },
  });
  assert.equal(login.statusCode, 303);
  assert.equal(login.headers.location, '/');
  assert.match(login.headers['set-cookie'], /HttpOnly; Secure; SameSite=Strict/);
  const panel = await request('GET', {
    headers: { cookie: login.headers['set-cookie'].split(';')[0] },
  });
  assert.equal(panel.statusCode, 200);
  assert.match(panel.html, /id="admin-view"/);
});

test('invalid origins remain blocked even with valid credentials', async () => {
  for (const headers of [
    {},
    { origin: 'null' },
    { origin: 'https://other.example' },
    { origin: 'http://shop.example' },
    { origin: 'https://shop.example', 'sec-fetch-site': 'cross-site' },
  ]) {
    const response = await request('POST', { body: loginBody, headers });
    assert.equal(response.statusCode, 403);
    assert.equal(response.headers['set-cookie'], undefined);
    assert.equal(response.headers['referrer-policy'], 'same-origin');
  }
});

test('incorrect passwords remain rejected for same-origin requests', async () => {
  const response = await request('POST', {
    body: 'action=login&user=test-admin&password=incorrect',
    headers: { origin: 'https://shop.example' },
  });
  assert.equal(response.statusCode, 401);
  assert.equal(response.headers['set-cookie'], undefined);
});

test('catalog mutations require a session and same-origin requests', async () => {
 const url='/api/admin?catalog=1';
 const body=JSON.stringify({action:'remove',id:'real-01'});
 const base={origin:'https://shop.example','content-type':'application/json'};
 assert.equal((await request('POST',{url,body,headers:base})).statusCode,401);
 const login=await request('POST',{body:loginBody,headers:{origin:'https://shop.example'}});
 const cookie=login.headers['set-cookie'].split(';')[0];
 assert.equal((await request('POST',{url,body,headers:{...base,cookie,origin:'https://other.example'}})).statusCode,403);
 delete process.env.CATALOG_GITHUB_TOKEN;
 assert.equal((await request('POST',{url,body,headers:{...base,cookie}})).statusCode,503);
});

test('pending simulations and their images require a session', async () => {
  for (const url of ['/api/admin?pending=1', '/api/admin?asset=variation-01']) {
    const response = await request('GET', { url });
    assert.equal(response.statusCode, 401);
    assert.equal(response.headers['content-type'], 'application/json; charset=utf-8');
  }
});

test('authenticated pending list never includes approvals or internal prompts', async () => {
  const login = await request('POST', { body: loginBody, headers: { origin: 'https://shop.example' } });
  const headers = { cookie: login.headers['set-cookie'].split(';')[0] };
  const response = await request('GET', { url: '/api/admin?pending=1', headers });
  assert.equal(response.statusCode, 200);
  const rows = JSON.parse(response.html);
  assert.equal(rows.every(row => row.kind === 'mockup' && row.approvalStatus === 'pending' && !row.prompt), true);
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
  for (const id of ['../index', 'variation-999', 'variation-01/../../index']) {
    assert.equal((await request('GET', { url: '/api/admin?asset=' + encodeURIComponent(id), headers })).statusCode, 404);
  }
  assert.equal(rows.length, 30);
  assert.equal(rows.filter(row=>row.category==='Caixa').length, 20);
  assert.equal(rows.filter(row=>row.category==='Kit').length, 10);
  assert.equal(rows.every(row=>row.photos[0]==='images/variacoes/'+row.id+'.webp'), true);
});
