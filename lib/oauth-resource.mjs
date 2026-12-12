// OAuth resource server adapter. The external issuer owns login, PKCE and token issuance.
const READ = 'coread:read';
const WRITE = 'coread:annotate';
const policy = Object.freeze({
  list_books: READ, read_book: READ, list_comments: READ,
  get_toc: READ, get_reading_stats: READ, add_comment: WRITE,
  add_reading_note: WRITE,
});
const has = (name) => Object.hasOwn(policy, name);

function httpsUrl(value, name) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search || url.href !== value && url.href !== value + '/') {
    throw new Error(name + ' must be a canonical HTTPS URL');
  }
  return url;
}
export function oauthConfig(env = process.env) {
  const resource = env.COREAD_OAUTH_RESOURCE || '';
  const issuer = env.COREAD_OAUTH_ISSUER || '';
  const endpoint = env.COREAD_OAUTH_INTROSPECTION_URL || '';
  const id = env.COREAD_OAUTH_INTROSPECTION_ID || '';
  const secret = env.COREAD_OAUTH_INTROSPECTION_SECRET || '';
  const owner = env.COREAD_OAUTH_OWNER_SUB || '';
  if (![resource, issuer, endpoint, id, secret, owner].every(Boolean)) throw new Error('Missing Coread OAuth configuration');
  const url = httpsUrl(resource, 'resource');
  if (url.pathname !== '/mcp' || url.href !== resource) throw new Error('Resource must end in /mcp');
  httpsUrl(issuer, 'issuer');
  httpsUrl(endpoint, 'introspection endpoint');
  return { resource, issuer, endpoint, id, secret, owner, metadata: url.origin + '/.well-known/oauth-protected-resource/mcp' };
}

export function resourceMetadata(cfg) {
  return { resource: cfg.resource, authorization_servers: [cfg.issuer],
    scopes_supported: [READ, WRITE], bearer_methods_supported: ['header'] };
}
export function oauthTools(tools) {
  return tools.filter(t => has(t.name)).map(t => ({ ...t, securitySchemes: [{ type: 'oauth2', scopes: [policy[t.name]] }] }));
}

function formEncode(s) { return new URLSearchParams({ a: s }).toString().slice(2); }
// RFC 7662: trust only the configured issuer's HTTPS introspection endpoint.
// No token, credential, or provider response is logged or cached.
export async function tokenClaims(header, cfg, fetcher = fetch, now = Math.floor(Date.now()/1000)) {
  const match = /^Bearer ([^\s,]+)$/i.exec(header || '');
  if (!match || match[1].length > 16384) return null;
  try {
    const res = await fetcher(cfg.endpoint, {
      method: 'POST', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json',
        Authorization: 'Basic ' + Buffer.from(formEncode(cfg.id) + ':' + formEncode(cfg.secret)).toString('base64') },
      body: new URLSearchParams({ token: match[1], token_type_hint: 'access_token' }),
    });
    if (!res.ok) return null;
    const c = await res.json();
    const aud = typeof c?.aud === 'string' ? [c.aud] : c?.aud;
    if (c?.active !== true || c.iss !== cfg.issuer || c.sub !== cfg.owner ||
        !Array.isArray(aud) || !aud.includes(cfg.resource) ||
        !Number.isFinite(c.exp) || c.exp <= now ||
        (c.nbf !== undefined && (!Number.isFinite(c.nbf) || c.nbf > now)) ||
        (c.token_type !== undefined && String(c.token_type).toLowerCase() !== 'bearer') ||
        typeof c.scope !== 'string') return null;
    return new Set(c.scope.split(/\s+/).filter(Boolean));
  } catch { return null; }
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}
function challenge(cfg, scope, error) {
  return 'Bearer resource_metadata="' + cfg.metadata + '", scope="' + scope +
    '", error="' + error + '", error_description="Coread authorization required"';
}
function rpc(id, result) { return { jsonrpc: '2.0', id, result }; }
async function readJson(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 262144) throw new Error('too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function oauthHandler(cfg, tools, handleTool, fetcher = fetch) {
  const publicTools = oauthTools(tools);
  const names = new Set(publicTools.map(t => t.name));
  return async (req, res) => {
    // OAuth mode is exclusive: legacy SSE and static-token routes are never reached.
    if (req.headers.origin || req.headers['sec-fetch-site'] === 'cross-site') return send(res, 403, { error: 'forbidden' });
    const path = req.url;
    if (req.method === 'GET' && ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'].includes(path)) {
      return send(res, 200, resourceMetadata(cfg));
    }
    if (path !== '/mcp') return send(res, 404, { error: 'not_found' });
    if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' }, { Allow: 'POST' });
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'unsupported_media_type' });
    let msg;
    try { msg = await readJson(req); } catch { if (!res.destroyed) send(res, 400, { error: 'invalid_request' }); return; }
    if (!msg || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return send(res, 400, { error: 'invalid_request' });
    if (msg.method === 'notifications/initialized' && msg.id === undefined) return send(res, 202);
    if (!['string','number'].includes(typeof msg.id)) return send(res, 400, { error: 'invalid_request_id' });
    if (msg.method === 'initialize') {
      const versions = ['2025-03-26', '2025-06-18', '2025-11-25'];
      const version = versions.includes(msg.params?.protocolVersion) ? msg.params.protocolVersion : '2025-06-18';
      return send(res, 200, rpc(msg.id, { protocolVersion: version, capabilities: { tools: {} }, serverInfo: { name: 'coread', version: '0.1.0' } }));
    }
    if (msg.method === 'ping') return send(res, 200, rpc(msg.id, {}));
    if (msg.method === 'tools/list') return send(res, 200, rpc(msg.id, { tools: publicTools }));
    if (msg.method !== 'tools/call' || !names.has(msg.params?.name)) return send(res, 200, { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method or tool not available' } });
    const name = msg.params.name;
    const scope = policy[name];
    const claims = await tokenClaims(req.headers.authorization, cfg, fetcher);
    if (!claims?.has(scope)) {
      const header = challenge(cfg, scope, claims ? 'insufficient_scope' : 'invalid_token');
      return send(res, 200, rpc(msg.id, { isError: true, content: [{ type: 'text', text: 'Coread authorization required.' }], _meta: { 'mcp/www_authenticate': [header] } }));
    }
    try {
      const args = msg.params.arguments ?? {};
      if (typeof args !== 'object' || Array.isArray(args)) throw new Error('invalid arguments');
      const result = await handleTool(name, args);
      return send(res, 200, rpc(msg.id, { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] }));
    } catch {
      return send(res, 200, rpc(msg.id, { isError: true, content: [{ type: 'text', text: 'Coread tool failed.' }] }));
    }
  };
}
