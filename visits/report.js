(() => {
  'use strict';
  const endpoint = 'https://naveen-dse-visitor-counts.keen-drum-1452.chatgpt.site/daily';
  const $ = selector => document.querySelector(selector);
  const key = 'nk-exclude-visits';
  const toggle = $('#toggle');
  const format = n => n.toLocaleString('en-IN');
  const date = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
  });
  const clock = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata'
  });
  const validDay = day => typeof day === 'string' && /^20\d\d-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const periods = document.querySelectorAll('[data-period]');
  const query = new URLSearchParams(location.search).get('period');
  let period = ['7', 'all'].includes(query) ? query : '30';
  let snapshot;
  let timer;

  function setting(change = false) {
    $('#settings').hidden = false;
    try {
      if (change) {
        if (localStorage.getItem(key) === 'yes') localStorage.removeItem(key);
        else localStorage.setItem(key, 'yes');
      }
      const excluded = localStorage.getItem(key) === 'yes';
      $('#state').textContent = excluded
        ? 'Visits from this browser are excluded on this site.'
        : 'Visits from this browser are counted on this site.';
      toggle.textContent = excluded ? 'Count my visits again' : 'Exclude my visits';
      toggle.hidden = false;
    } catch {
      $('#state').textContent = 'Allow site storage to save your preference.';
      toggle.hidden = true;
    }
  }

  function parse({ day, now, rows }) {
    if (!validDay(day) || !count(now) || !Array.isArray(rows)) throw new Error();
    const byDay = new Map();
    let total = 0;
    let first;
    for (const item of rows) {
      if (item.site !== 'alumni') continue;
      if (!validDay(item.day) || item.day > day || byDay.has(item.day) ||
          !count(item.visits) || !count(item.ips)) throw new Error();
      byDay.set(item.day, item);
      total += item.visits;
      if (!first || item.day < first) first = item.day;
    }
    if (!count(total)) throw new Error();
    return { day, now, first, byDay, total };
  }

  function row(section, label, visits, ips) {
    const tr = section.insertRow();
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = label;
    tr.append(th);
    tr.insertCell().textContent = format(visits);
    tr.insertCell().textContent = ips === undefined ? '—' : format(ips);
  }

  function render(keepScroll = false) {
    const { day, now, first, byDay, total } = snapshot;
    const stamp = $('#stamp');
    stamp.dateTime = new Date(now).toISOString();
    stamp.textContent = date.format(Date.parse(day)) + ' · ' + clock.format(now) + ' IST';
    $('#today').textContent = format(byDay.get(day)?.visits ?? 0);
    $('#total').textContent = format(total);
    for (const button of periods) {
      button.setAttribute('aria-pressed', String(button.dataset.period === period));
    }
    const body = $('tbody');
    const foot = $('tfoot');
    const scroll = keepScroll ? $('.history').scrollTop : 0;
    body.replaceChildren();
    foot.replaceChildren();
    let subtotal = 0;
    // Days before the first record are unknown. Subsequent gaps count as zero.
    for (let t = Date.parse(day); t >= Date.parse(first); t -= 86400000) {
      if (period !== 'all' && body.rows.length >= Number(period)) break;
      const item = byDay.get(new Date(t).toISOString().slice(0, 10));
      subtotal += item?.visits ?? 0;
      row(body, date.format(t), item?.visits ?? 0, item?.ips ?? 0);
    }
    // Daily IP counts cannot identify unique addresses across multiple days.
    if (body.rows.length > 1) row(foot, 'Period total', subtotal);
    $('.history').hidden = !first;
    $('#start').textContent = first ? 'Daily records begin on ' + date.format(Date.parse(first)) + '.' : 'No visits recorded yet.';
    $('#report').hidden = false;
    $('.history').scrollTop = scroll;
  }

  async function getHistory() {
    for (const delay of [0, 900, 2200]) {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      try {
        const response = await fetch(endpoint, {
          method: 'GET', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
          redirect: 'error', signal: window.AbortSignal?.timeout?.(8000)
        });
        if (response.ok) return response.json();
        if (response.status === 429 || response.status === 403) break;
      } catch {
        if (navigator.onLine === false) break;
      }
    }
    throw new Error('Daily counts are unavailable');
  }

  async function refresh() {
    const button = $('#refresh');
    if (button.disabled) return;
    clearTimeout(timer);
    button.hidden = false;
    button.disabled = true;
    const message = $('#message');
    if (!snapshot) {
      message.textContent = 'Loading daily counts…';
      message.hidden = false;
    }
    try {
      const next = parse(await getHistory());
      snapshot = next;
      render(true);
      message.hidden = true;
    } catch {
      message.textContent = snapshot ? 'Showing the last available counts. Select Refresh to try again.'
        : 'Daily counts are temporarily unavailable. Select Refresh to try again.';
      message.hidden = false;
    } finally {
      button.disabled = false;
      if (!document.hidden) timer = setTimeout(refresh, 60000);
    }
  }

  for (const button of periods) {
    button.addEventListener('click', () => {
      period = button.dataset.period;
      history.replaceState(null, '', location.pathname + (period === '30' ? '' : '?period=' + period));
      render();
    });
  }
  toggle.addEventListener('click', () => setting(true));
  window.addEventListener('storage', () => setting());
  window.addEventListener('pageshow', () => setting());
  $('#refresh').addEventListener('click', refresh);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(timer);
    else refresh();
  });
  setting();
  refresh();
})();
