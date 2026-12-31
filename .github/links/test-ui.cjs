'use strict';
// Run the deployed script with a small offline DOM and a simulated same-origin response.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const script = fs.readFileSync(path.join(__dirname, '../../archives.js'), 'utf8');
const source = 'https://library.example.edu/thesis%20file.pdf?volume=1&part=3';
const replay = 'https://web.archive.org/web/20220304121212/';
const day = n => new Date(Date.now()+330*60000+n*86400000).toISOString().slice(0,10);
const manifest = (links, checked = day(0)) => ({version:1, checked, links});

class Anchor {
  constructor(href = '', citation = true) {
    this.nodeType = 1;
    this.href = href;
    this.citation = citation;
    this.textContent = 'DU award table';
    this.attrs = new Map();
    this.className = '';
    this.classList = {
      contains: c => this.className === c,
      add: c => { this.className = c; },
      remove: () => { this.className = ''; }
    };
  }
  get title() { return this.getAttribute('title') || ''; }
  set title(s) { this.setAttribute('title',s); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  setAttribute(k,v) { this.attrs.set(k,v); }
  removeAttribute(k) { this.attrs.delete(k); }
  after(node) { assert.ok(!this.secondary); this.secondary = node; }
  closest() { return this.citation; }
  matches(selector) { return selector === 'a' || /^https?:\/\//.test(this.href); }
  querySelectorAll() { return []; }
}

async function run(links, report, {mime='application/json',fail=false,body} = {}) {
  const observed = {};
  const document = {
    body:{nodeType:1,matches:()=>false,querySelectorAll:()=>links},
    createElement:()=>new Anchor()
  };
  const fetch = async (url, options) => {
    observed.request = {url,options};
    if (fail) throw new Error('offline');
    return new Response(body ?? JSON.stringify(report), {headers:{'Content-Type':mime}});
  };
  class MutationObserver {
    constructor(callback) { observed.callback = callback; }
    observe(_body, options) { observed.options = options; }
  }
  vm.runInNewContext(script, {document,fetch,window:{AbortSignal},URL,TextDecoder,MutationObserver});
  await new Promise(resolve=>setImmediate(resolve));
  return observed;
}

test('a validated capture preserves the page, citation, original link and accessible label', async () => {
  const anchor = new Anchor(source+'#page=74');
  anchor.title = 'PhD award';
  const report = manifest({[source.replace('%20',' ')]:replay+source});
  const {request,callback} = await run([anchor],report);
  assert.equal(request.url,'/source-archives.json');
  assert.equal(request.options.credentials,'omit');
  assert.equal(request.options.redirect,'error');
  assert.equal(anchor.href,replay+source+'#page=74');
  assert.match(anchor.title,/PhD award.*2022-03-04/);
  assert.match(anchor.getAttribute('aria-label'),/DU award table.*Wayback/);
  assert.ok(anchor.classList.contains('archived-source'));
  assert.equal(anchor.secondary.href,source+'#page=74');
  assert.equal(anchor.secondary.rel,'noopener noreferrer');
  callback([{type:'attributes',target:anchor},{type:'childList',addedNodes:[anchor.secondary]}]);
  assert.equal(anchor.secondary.href,source+'#page=74');
  assert.equal(anchor.secondary.secondary,undefined);
});

test('newly rendered cards are covered without changing navigation, emails, or backup portrait credits', async () => {
  const email = new Anchor('mailto:a@example.org'), profile = new Anchor('#faculty/a');
  const {callback} = await run([email,profile],manifest({[source]:replay+source}));
  assert.equal(email.href,'mailto:a@example.org');
  assert.equal(profile.href,'#faculty/a');
  const anchor = new Anchor(source+'#academics',false);
  anchor.title = 'Portrait source';
  callback([{type:'childList',addedNodes:[anchor]}]);
  assert.equal(anchor.href,replay+source+'#academics');
  assert.equal(anchor.secondary,undefined);
  anchor.href = 'https://faculty.example.edu/replacement';
  callback([{type:'attributes',target:anchor}]);
  assert.equal(anchor.href,'https://faculty.example.edu/replacement');
  assert.equal(anchor.title,'Portrait source');
  assert.equal(anchor.getAttribute('aria-label'),null);
});

test('reject foreign destinations, different queries, credentials, invalid dates and nested captures', async () => {
  for (const value of [
    replay+source+'0', replay+source+'#page=42', replay+source.replace('https:','http:'),
    replay+source.replace('library','user@library'),replay+source.replace('library','other'),
    replay.replace('archive.org','archive.org.example')+source,
    replay.replace('20220304','20220231')+source, replay.replace('2022','2999')+source,
    replay.replace('https:','http:')+source, 'javascript:alert(1)', null
  ]) {
    const anchor = new Anchor(source);
    await run([anchor],manifest({[source]:value}));
    assert.equal(anchor.href,source);
  }
  const old = new Anchor(replay+source);
  await run([old],manifest({[old.href]:replay+old.href}));
  assert.equal(old.href,replay+source);
});

test('stale, future, malformed, oversized and unavailable indexes leave all originals intact', async () => {
  const links = {[source]:replay+source};
  for (const [report,options] of [
    [manifest(links,day(-66))],[manifest(links,day(1))],[manifest(links,'2026-02-31')],
    [{...manifest(links),version:2}],[null],[manifest(links),{mime:'text/html'}],
    [manifest(links),{fail:true}],[manifest(links),{body:'{'}],
    [manifest(links),{body:' '.repeat(2*1024*1024)+JSON.stringify(manifest(links))}]
  ]) {
    const anchor = new Anchor(source);
    const result = await run([anchor],report,options);
    assert.equal(anchor.href,source);
    assert.equal(result.callback,undefined);
  }
});
