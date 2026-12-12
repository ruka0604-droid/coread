import { createHash, timingSafeEqual } from 'node:crypto';

const loopback = new Set(['127.0.0.1', '::1', 'localhost']);
const digest = (s) => createHash('sha256').update(s, 'utf8').digest();
const equal = (a, b) => timingSafeEqual(digest(a), digest(b));

export function authConfig(kind, host, env = process.env) {
  const required = env.COREAD_REQUIRE_AUTH === '1' || !loopback.has(host);
  if (kind !== 'web' && kind !== 'mcp') throw new Error('Unknown auth service');
  const secret = (kind === 'web' ? env.COREAD_WEB_PASSWORD : env.COREAD_MCP_TOKEN) || '';
  if (required && !secret) throw new Error('Missing required ' + kind + ' credentials');
  if (secret && (secret.length < (kind === 'web' ? 16 : 32) || /[\r\n]/.test(secret))) {
    throw new Error('Invalid or too short ' + kind + ' credentials');
  }
  const user = env.COREAD_WEB_USER || 'reader';
  if (kind === 'web' && /[:\r\n]/.test(user)) throw new Error('Invalid web username');
  let origin = '';
  if (kind === 'web' && env.COREAD_WEB_ORIGIN) {
    const parsed = new URL(env.COREAD_WEB_ORIGIN);
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.origin !== env.COREAD_WEB_ORIGIN) {
      throw new Error('COREAD_WEB_ORIGIN must be an exact HTTP(S) origin without a trailing slash');
    }
    if (parsed.protocol !== 'https:' && !loopback.has(parsed.hostname.replace(/^\[|\]$/g, ''))) {
      throw new Error('Non-local web origin must use HTTPS');
    }
    origin = parsed.origin;
  }
  return { kind, secret, user, origin };
}

function requestOrigin(req) {
  try {
    const host = req.headers.host;
    if (!host || /[\s/@\\?#]/.test(host)) return '';
    return new URL((req.socket?.encrypted ? 'https://' : 'http://') + host).origin;
  } catch { return ''; }
}

function localOrigin(origin) {
  try { return loopback.has(new URL(origin).hostname.replace(/^\[|\]$/g, '')); }
  catch { return false; }
}

function deny(res, status, challenge) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  if (challenge) headers['WWW-Authenticate'] = challenge;
  res.writeHead(status, headers);
  res.end(JSON.stringify({ error: status === 401 ? 'authentication_required' : 'forbidden' }));
  return false;
}

// Apply before any routing, static files, tool discovery, or tool invocation.
export function allowRequest(req, res, cfg) {
  const actual = requestOrigin(req);
  if (!actual || (!cfg.secret && !localOrigin(actual))) return deny(res, 403);
  if (req.headers['sec-fetch-site'] === 'cross-site') return deny(res, 403);
  const origin = req.headers.origin;
  if (origin && (cfg.kind === 'mcp' || origin !== (cfg.origin || actual))) return deny(res, 403);
  if (!cfg.secret) return true; // Loopback-only, for existing local clients.
  res.setHeader('Cache-Control', 'no-store');
  const header = req.headers.authorization || '';
  if (cfg.kind === 'mcp') {
    const m = /^Bearer ([^\s]+)$/i.exec(header);
    return m && equal(m[1], cfg.secret) ? true : deny(res, 401, 'Bearer realm="Coread MCP"');
  }
  const m = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(header);
  const supplied = m ? Buffer.from(m[1], 'base64').toString('utf8') : '';
  return m && equal(supplied, cfg.user + ':' + cfg.secret)
    ? true : deny(res, 401, 'Basic realm="Coread", charset="UTF-8"');
}
