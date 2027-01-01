/* Tests for web-shim.mjs. Run: node --test host/web-shim.test.mjs
 * Each one runs a copy of the shim in a temporary folder with a made-up build and API, so no real settings,
 * data or ports are used (5480 to 5499 here, or set TEST_PORT for the first of them). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGE = `<!DOCTYPE html>\n<html lang="en">\n<head>\n<title>openGym</title>\n<!-- ${"padding ".repeat(20)}-->\n</head>\n<body>\n<div id="root"></div>\n</body>\n</html>\n`;
const SW = '/* worker */\n' + 'x'.repeat(2000);
let port = +(process.env.TEST_PORT || 5480);

function get(at, url, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: at, path: url, method, headers }, res => {
      const parts = [];
      res.on('data', d => parts.push(d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function shim(t, env = {}, page = PAGE) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-shim-test-'));
  const dist = path.join(dir, 'frontend', 'dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.mkdirSync(path.join(dir, 'host'));
  fs.copyFileSync(path.join(HERE, 'web-shim.mjs'), path.join(dir, 'host', 'web-shim.mjs'));
  fs.writeFileSync(path.join(dist, 'index.html'), page);
  fs.writeFileSync(path.join(dist, 'sw.js'), SW);
  fs.writeFileSync(path.join(dir, 'pin.cjs'), `module.exports = {
    createGate: () => (req, res) => /family=yes/.test(req.headers.cookie || '') || (res.writeHead(401, { 'Content-Type': 'text/html' }), res.end('<html><head></head><body>Enter PIN</body></html>'), false),
    withoutCookie: c => c.replace(/family=yes;? ?/, '') };`);
  const web = port++, apiPort = port++;
  const api = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<html><head></head><body>api</body></html>'); });
  await new Promise(r => api.listen(apiPort, '127.0.0.1', r));
  const child = spawn(process.execPath, [path.join(dir, 'host', 'web-shim.mjs')], {
    env: { SystemRoot: process.env.SystemRoot, WEB_PORT: String(web), API_TARGET: `http://127.0.0.1:${apiPort}`, ACCESS_PIN_SECRET: 'made-up', ...env(dir) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let log = '';
  child.stderr.on('data', d => { log += d; });
  t.after(async () => {
    const gone = new Promise(r => child.once('exit', r));
    child.kill(); api.close(); await gone;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => { child.stdout.once('data', resolve); child.once('exit', () => reject(new Error('shim stopped: ' + log))); });
  return { get: (url, o) => get(web, url, o), log: () => log };
}
const on = (url = 'https://home.example.com/') => () => ({ HOME_LINK_URL: url });

test('link off: the page is sent exactly as built', async t => {
  const s = await shim(t, () => ({}));
  const r = await s.get('/');
  assert.equal(r.status, 200);
  assert.equal(r.body.toString(), PAGE);
  assert.equal(+r.headers['content-length'], PAGE.length);
});

test('link on: in the page, on the app routes, with the right length and caching', async t => {
  const s = await shim(t, on());
  for (const url of ['/', '/index.html', '/some/app/route']) {
    const r = await s.get(url);
    const html = r.body.toString();
    assert.equal(r.status, 200);
    assert.equal(html.match(/<a id="home-link" href="https:\/\/home\.example\.com\/">/g).length, 1, url);
    assert.match(html, /Family home<\/a>/);
    assert.ok(html.indexOf('<style>') < html.indexOf('</head>'));
    assert.ok(html.indexOf('<a id=') < html.indexOf('<div id="root">'));
    assert.equal(+r.headers['content-length'], r.body.length);
    assert.equal(r.headers['cache-control'], 'no-cache, must-revalidate');
    assert.equal(r.headers.vary, 'Accept-Encoding');
    assert.equal(html.replace(/<style>[\s\S]*<\/style>\n/, '').replace(/\n<a id=.*<\/a>/, ''), PAGE, 'nothing else changes');
  }
});

test('link on: gzip and HEAD', async t => {
  const s = await shim(t, on());
  const plain = await s.get('/');
  const gz = await s.get('/', { headers: { 'Accept-Encoding': 'gzip, br' } });
  assert.equal(gz.headers['content-encoding'], 'gzip');
  assert.equal(+gz.headers['content-length'], gz.body.length);
  assert.deepEqual(zlib.gunzipSync(gz.body), plain.body);
  for (const [like, headers] of [[plain, {}], [gz, { 'Accept-Encoding': 'gzip' }]]) {
    const head = await s.get('/', { method: 'HEAD', headers });
    assert.equal(head.status, 200);
    assert.equal(head.body.length, 0);
    assert.equal(head.headers['content-length'], like.headers['content-length']);
    assert.equal(head.headers['content-encoding'], like.headers['content-encoding']);
  }
});

test('link on: other files, a missing picture and the API are untouched', async t => {
  const s = await shim(t, on());
  assert.equal((await s.get('/sw.js')).body.toString(), SW);
  const sw = await s.get('/sw.js', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(zlib.gunzipSync(sw.body).toString(), SW);
  assert.equal((await s.get('/img/none.jpg')).status, 404);
  assert.equal((await s.get('/api/x')).body.toString(), '<html><head></head><body>api</body></html>');
});

test('link on: the PIN page and its 401 are untouched, built-in and shared', async t => {
  const own = await shim(t, () => ({ HOME_LINK_URL: 'https://home.example.com/', ACCESS_PIN: '0000' }));
  const both = [own, await shim(t, dir => ({ HOME_LINK_URL: 'https://home.example.com/', FAMILY_PIN_MODULE: path.join(dir, 'pin.cjs') }))];
  for (const s of both) {
    const r = await s.get('/');
    assert.equal(r.status, 401);
    assert.match(r.body.toString(), /Enter PIN/);
    assert.doesNotMatch(r.body.toString(), /home-link|home\.example/);
  }
  assert.equal((await own.get('/api/x')).status, 401);
  const ok = await both[1].get('/', { headers: { Cookie: 'family=yes' } });
  assert.match(ok.body.toString(), /id="home-link"/);
});

test('an address that is not plain https means no link', async t => {
  for (const bad of ['http://home.example.com/', 'javascript:alert(1)', 'home.example.com', 'https://a:b@example.com/', 'https://exa mple.com/', 'https://']) {
    const s = await shim(t, on(bad));
    assert.equal((await s.get('/')).body.toString(), PAGE, bad);
    assert.match(s.log(), /not a plain https address/);
    assert.ok(!s.log().includes(bad), 'the setting is not logged');
  }
});

test('the address is escaped', async t => {
  const s = await shim(t, on(`https://home.example.com/?a=1&b='"><script>x</script>`));
  const html = (await s.get('/')).body.toString();
  assert.doesNotMatch(html, /<script>/);
  const href = html.match(/<a id="home-link" href="([^"]*)">/)[1];
  assert.doesNotMatch(href, /[<>']|&(?!#\d+;)/);
});

test('a page the link does not fit goes out unchanged', async t => {
  const odd = '<!DOCTYPE html><title>odd</title><div id="root"></div>';
  const s = await shim(t, on(), odd);
  assert.equal((await s.get('/')).body.toString(), odd);
});
