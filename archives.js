'use strict';
(() => {
function canonical(value) {
  if (/[\x00-\x1f\\]/.test(value)) return '';
  try {
    const url = new URL(value);
    if (url.username || url.password || /(^|\.)archive\.org\.?$/.test(url.hostname)) return '';
    return url.href;
  } catch { return ''; }
}

async function readText(response, limit) {
  const stream = response.body.getReader();
  let text = '', bytes = 0;
  const decode = new TextDecoder('utf-8', {fatal:true});
  for (;;) {
    const {done, value} = await stream.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > limit) {
      await stream.cancel();
      throw new Error('Unexpected response size');
    }
    text += decode.decode(value, {stream:true});
  }
  text += decode.decode();
  return text;
}
// Only substitute a recent, checked capture of the very same public URL.
// Normalise both inputs as a browser would, including spaces and Unicode.
function archiveLinks(report, now = Date.now()) {
  const links = new Map();
  if (report?.version !== 1 || typeof report.checked !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(report.checked) ||
      !report.links || typeof report.links !== 'object' || Array.isArray(report.links)) return links;
  const day = new Date(report.checked + 'T00:00:00Z');
  const age = now + 330 * 60000 - day.getTime(); // The job records calendar dates in IST.
  if (!Number.isFinite(age) || age < 0 || age >= 66 * 86400000 ||
      day.toISOString().slice(0, 10) !== report.checked) return links;
  for (const [key, replay] of Object.entries(report.links)) {
    if (typeof replay !== 'string' || key.length > 8192 || replay.length > 8300 ||
        key.includes('#') || replay.includes('#') || !/^https?:\/\/[^/?#]/i.test(key)) continue;
    const match = /^https:\/\/web\.archive\.org\/web\/(\d{14})\/(https?:\/\/[^/?#].*)$/.exec(replay);
    const original = canonical(key);
    if (!match || !original || canonical(match[2]) !== original) continue;
    const stamp = match[1], date = stamp.slice(0,4)+'-'+stamp.slice(4,6)+'-'+stamp.slice(6,8);
    const time = new Date(date+'T'+stamp.slice(8,10)+':'+stamp.slice(10,12)+':'+stamp.slice(12)+'Z');
    if (!Number.isFinite(time.getTime()) || time > now || time.getUTCFullYear() < 1996 ||
        time.toISOString().replace(/\D/g,'').slice(0,14) !== stamp) continue;
    // Construct the destination from the canonical original, never from untrusted markup.
    links.set(original, {url:'https://web.archive.org/web/'+stamp+'/'+original, date});
  }
  return links;
}

function applyArchives(links) {
  if (!links.size) return;
  const selector = 'a[href^="https://"],a[href^="http://"]';
  const active = new WeakMap();
  function update(anchor) {
    if (typeof anchor.href !== 'string' || anchor.classList.contains('original-source')) return;
    const previous = active.get(anchor);
    if (previous) {
      // A portrait can change credits when its backup image loads.
      if (anchor.href === previous.url) return;
      for (const [name, value] of previous.attrs) {
        if (value === null) anchor.removeAttribute(name);
        else anchor.setAttribute(name, value);
      }
      anchor.classList.remove('archived-source');
      previous.original?.remove();
      active.delete(anchor);
    }
    const href = anchor.href, key = href.split('#', 1)[0];
    const hit = links.get(key);
    if (!hit) return;
    const attrs = ['title','aria-label'].map(name=>[name,anchor.getAttribute(name)]);
    const label = anchor.getAttribute('aria-label') || anchor.textContent.trim();
    const detail = 'Wayback Machine · archived '+hit.date;
    const url = hit.url + href.slice(key.length);
    let original;
    if (anchor.closest('.references,.fr-evidence,.mp-source,.name-evidence,.memorial-citation,.portrait-credits')) {
      original = document.createElement('a');
      original.className = 'original-source';
      original.href = href;
      original.target = '_blank';
      original.rel = 'noopener noreferrer';
      original.textContent = 'Original';
      original.setAttribute('aria-label','Original source for '+label);
      anchor.after(original);
    }
    active.set(anchor, {url, attrs, original});
    anchor.classList.add('archived-source');
    anchor.title = [anchor.title,detail].filter(Boolean).join(' · ');
    anchor.setAttribute('aria-label',label+' · '+detail);
    anchor.href = url;
  }
  function scan(node) {
    if (node.nodeType !== 1) return;
    if (node.matches(selector)) update(node);
    node.querySelectorAll(selector).forEach(update);
  }
  // Profile cards and source lists are rendered again on navigation or filtering.
  scan(document.body);
  new MutationObserver(changes=>{
    for (const change of changes) {
      if (change.type === 'attributes') {
        if (change.target.matches('a')) update(change.target);
      } else change.addedNodes.forEach(scan);
    }
  }).observe(document.body,{subtree:true, childList:true, attributes:true, attributeFilter:['href']});
}

async function loadArchives() {
  try {
    const response = await fetch('/source-archives.json', {
      credentials:'omit', redirect:'error', referrerPolicy:'no-referrer',
      cache:'no-cache', signal:window.AbortSignal?.timeout?.(4000)
    });
    if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) return;
    applyArchives(archiveLinks(JSON.parse(await readText(response, 2 * 1024 * 1024))));
  } catch { /* The optional archive index must never prevent use of the original links. */ }
}

loadArchives();
})();
