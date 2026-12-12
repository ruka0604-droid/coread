import test from 'node:test';
import assert from 'node:assert/strict';
import { authConfig, allowRequest } from '../lib/auth.mjs';

const secret = 'test-only-' + 'x'.repeat(40);
function check(cfg, headers = {}) {
  const res = {
    status: 0, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    writeHead(code, h) { this.status = code; Object.assign(this.headers, h); },
    end() {},
  };
  const ok = allowRequest({ headers: { host: '127.0.0.1:3000', ...headers }, socket: {} }, res, cfg);
  return { ok, status: res.status, headers: res.headers };
}

test('public bind and explicit auth mode fail closed without credentials', () => {
  for (const kind of ['web', 'mcp']) {
    assert.throws(() => authConfig(kind, '0.0.0.0', {}));
    assert.throws(() => authConfig(kind, '127.0.0.1', { COREAD_REQUIRE_AUTH: '1' }));
  }
});
test('reject weak or invalid credentials and origins', () => {
  assert.throws(() => authConfig('mcp', '127.0.0.1', { COREAD_MCP_TOKEN: 'short' }));
  assert.throws(() => authConfig('web', '127.0.0.1', { COREAD_WEB_USER: 'bad:user' }));
  assert.throws(() => authConfig('web', '127.0.0.1', { COREAD_WEB_ORIGIN: 'http://example.com' }));
});
test('local compatibility and rebinding protection', () => {
  const cfg = authConfig('web', '127.0.0.1', {});
  assert.equal(check(cfg).ok, true);
  assert.equal(check(cfg, { host: 'example.com' }).status, 403);
  assert.equal(check(cfg, { origin: 'https://example.com' }).status, 403);
  assert.equal(check(cfg, { origin: 'http://127.0.0.1:3000' }).ok, true);
});
test('web Basic auth rejects missing and wrong credentials', () => {
  const cfg = authConfig('web', '127.0.0.1', { COREAD_WEB_PASSWORD: secret });
  assert.equal(check(cfg).status, 401);
  assert.equal(check(cfg, { authorization: 'Basic ' + Buffer.from('reader:wrong').toString('base64') }).status, 401);
  const authorization = 'Basic ' + Buffer.from('reader:' + secret).toString('base64');
  assert.equal(check(cfg, { authorization }).ok, true);
  assert.equal(check(cfg, { authorization, origin: 'https://evil.example' }).status, 403);
  assert.equal(check(cfg, { authorization, 'sec-fetch-site': 'cross-site' }).status, 403);
});
test('MCP Bearer auth rejects absent, wrong and browser-origin requests', () => {
  const cfg = authConfig('mcp', '127.0.0.1', { COREAD_MCP_TOKEN: secret });
  assert.equal(check(cfg).status, 401);
  assert.equal(check(cfg, { authorization: 'Bearer wrong' }).status, 401);
  assert.equal(check(cfg, { authorization: 'Bearer ' + secret }).ok, true);
  assert.equal(check(cfg, { authorization: 'Bearer ' + secret, origin: 'https://evil.example' }).status, 403);
});
test('proxy HTTPS origin can be explicitly configured', () => {
  const cfg = authConfig('web', '127.0.0.1', { COREAD_WEB_PASSWORD: secret, COREAD_WEB_ORIGIN: 'https://reader.example' });
  const authorization = 'Basic ' + Buffer.from('reader:' + secret).toString('base64');
  assert.equal(check(cfg, { authorization, origin: 'https://reader.example' }).ok, true);
  assert.equal(check(cfg, { authorization, origin: 'http://reader.example' }).status, 403);
});
