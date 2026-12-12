import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { oauthConfig, oauthTools, tokenClaims, oauthHandler, resourceMetadata } from '../lib/oauth-resource.mjs';
const env = { COREAD_OAUTH_RESOURCE: 'https://room.example/mcp', COREAD_OAUTH_ISSUER: 'https://issuer.example/', COREAD_OAUTH_INTROSPECTION_URL: 'https://issuer.example/introspect', COREAD_OAUTH_INTROSPECTION_ID: 'test-id', COREAD_OAUTH_INTROSPECTION_SECRET: 'test-secret', COREAD_OAUTH_OWNER_SUB: 'owner-only' };
const cfg = oauthConfig(env);
const now = 1000;
const good = { active: true, iss: cfg.issuer, aud: [cfg.resource], sub: cfg.owner, exp: 2000, scope: 'coread:read coread:annotate' };
const mock = claims => async () => ({ ok: true, json: async () => claims });
test('configuration fails closed and metadata is canonical', () => {
  assert.throws(() => oauthConfig({}));
  assert.throws(() => oauthConfig({...env, COREAD_OAUTH_RESOURCE: 'http://room.example/mcp'}));
  assert.throws(() => oauthConfig({...env, COREAD_OAUTH_OWNER_SUB: ''}));
  assert.equal(resourceMetadata(cfg).resource, cfg.resource);
});
test('introspection rejects invalid identities, expiry, audience and inactive tokens', async () => {
  for (const patch of [{active:false},{iss:'other'},{aud:['other']},{sub:'stranger'},{exp:now},{nbf:now+1},{scope:null},{token_type:'refresh_token'}]) {
    assert.equal(await tokenClaims('Bearer token', cfg, mock({...good,...patch}), now), null);
  }
  assert.equal(await tokenClaims('', cfg, mock(good), now), null);
  assert.equal(await tokenClaims('Bearer token', cfg, async()=>{throw Error('down')}, now), null);
  assert.deepEqual(await tokenClaims('Bearer token',cfg,mock(good),now),new Set(['coread:read','coread:annotate']));
});
test('tool list excludes imports, deletes and shared progress writes', () => {
  assert.deepEqual(oauthTools(['list_books','add_comment','delete_comment','import_book','update_progress','constructor'].map(name=>({name}))).map(t=>t.name), ['list_books','add_comment']);
});
test('HTTP flow never executes tools without correct owner and scope', async t => {
  const calls = [];
  let claims = {...good,exp:Math.floor(Date.now()/1000)+60};
  const tools = [{name:'list_books'},{name:'add_comment'},{name:'delete_comment'}];
  const server = http.createServer(oauthHandler(cfg,tools,(name,args)=>{calls.push(name);return {ok:true}},async()=>({ok:true,json:async()=>claims})));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port;
  const post=async (method,params={},auth='')=> (await fetch(url+'/mcp',{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:auth}:{})},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json();
  assert.equal((await fetch(url+'/.well-known/oauth-protected-resource/mcp')).status,200);
  assert.equal((await fetch(url+'/sse')).status,404);
  assert.equal((await post('tools/list')).result.tools.length,2);
  assert.equal((await post('tools/call',{name:'list_books'})).result.isError,true);
  assert.equal(calls.length,0);
  claims={...claims,sub:'stranger'};
  assert.equal((await post('tools/call',{name:'list_books'},'Bearer token')).result.isError,true);
  claims={...claims,sub:cfg.owner,scope:'coread:read'};
  assert.equal((await post('tools/call',{name:'add_comment'},'Bearer token')).result.isError,true);
  assert.equal(calls.length,0);
  assert.equal((await post('tools/call',{name:'list_books'},'Bearer token')).result.content.length,1);
  assert.ok((await post('tools/call',{name:'delete_comment'},'Bearer token')).error);
  assert.deepEqual(calls,['list_books']);
  claims={...claims,scope:'coread:annotate'};
  assert.equal((await post('tools/call',{name:'add_comment'},'Bearer token')).result.content.length,1);
  assert.deepEqual(calls,['list_books','add_comment']);
});
