"""Read public citations and publish only exact Wayback fallbacks, never profile edits."""
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import sys
import time
from urllib.parse import urlencode, urlsplit
from zoneinfo import ZoneInfo

from inventory import ROOT, inventory
from probe import get_json, probe, same_target, snapshot_target

START = date(2026, 12, 31)
STATE = ROOT / '.github/links/last-run.json'
MANIFEST = ROOT / 'source-archives.json'
REPORT = ROOT / 'out/sources.json'
REGISTER = ROOT / 'out/register.html'
FAILURES = {'missing', 'offline', 'unavailable'}
RESULTS = FAILURES | {'ok', 'unknown'}
API = 'https://archive.org/wayback/available?'
REPLAY = 'https://web.archive.org/web/'


def today():
    return datetime.now(ZoneInfo('Asia/Kolkata')).date()


def slot(day):
    return day - timedelta(days=(day - START).days % 30)


def due(day, state):
    return day >= START and (not state or date.fromisoformat(state['checked']) < slot(day))


def read(path):
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}


def save(path, value):
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps(value, sort_keys=True, indent=2, allow_nan=False) + '\n', encoding='utf-8')


def digest(value):
    return sha256(value.encode('utf-8')).hexdigest()


def eligible(url):
    host = urlsplit(url).hostname
    return host != 'archive.org' and not host.endswith('.archive.org')


def capture(url, replay):
    if not isinstance(replay, str) or not eligible(url) or '#' in replay:
        return False
    return (replay.startswith(REPLAY) and replay[len(REPLAY):len(REPLAY)+4] >= '1996'
            and same_target(url, snapshot_target(replay)) and replay.endswith('/' + url))


def lookup(url):
    if not eligible(url):
        return ''
    data = get_json(API + urlencode({'url': url}))
    snapshots = data.get('archived_snapshots')
    closest = snapshots.get('closest') if isinstance(snapshots, dict) else None
    if not isinstance(closest, dict) or closest.get('available') is not True or str(closest.get('status')) != '200':
        return ''
    value = closest.get('url')
    stamp = closest.get('timestamp')
    if not isinstance(value, str) or not isinstance(stamp, str) or not re.fullmatch('[0-9]{14}', stamp):
        return ''
    # The Availability API sometimes returns an http replay link or an explicit default port.
    value = re.sub(r'^http://web\.archive\.org/', 'https://web.archive.org/', value, count=1)
    if '#' in value or not value.startswith(REPLAY + stamp + '/') or not same_target(url, snapshot_target(value)):
        return ''
    exact = REPLAY + stamp + '/' + url
    return exact if capture(url, exact) else ''


def find_replay(url, previous):
    # Prefer an already checked source to a newer capture of potentially different material.
    if previous and capture(url, previous) and probe(previous, archive=True) == 'ok':
        return previous
    new = lookup(url)
    if new and new != previous and probe(new, archive=True) == 'ok':
        return new
    return ''


def required(row, url, pending, previous):
    status = row['first']
    # Direct 404 or 410 responses must recur. Outages also need the preceding month's evidence.
    return (eligible(url) and status in FAILURES
            and (status == 'missing' or digest(url) in pending or url in previous))


def parallel(urls, fn, workers=20):
    # Limit active jobs per host as well as spacing requests inside the HTTP client.
    groups = defaultdict(list)
    for url in sorted(urls):
        groups[urlsplit(url).hostname].append(url)
    chunks = [items[i::2] for items in groups.values() for i in range(2) if items[i::2]]
    def run(items):
        return [(url, fn(url)) for url in items]
    results = {}
    with ThreadPoolExecutor(max_workers=workers) as pool:
        jobs = [pool.submit(run, group) for group in sorted(chunks, key=len, reverse=True)]
        for job in as_completed(jobs):
            results.update(job.result())
    return results


def scan(urls, pending, previous):
    print('Checking', len(urls), 'distinct URLs', flush=True)
    rows = {url: {'first': result} for url, result in parallel(urls, probe).items()}
    retry = [u for u, r in rows.items() if required(r, u, pending, previous)]
    print('Initial results', dict(Counter(r['first'] for r in rows.values())), flush=True)
    if retry:
        time.sleep(15)
        for url, result in parallel(retry, probe).items():
            rows[url]['second'] = result
    maybe = [u for u,r in rows.items() if confirmed(r, u, pending, previous)]
    print('Looking for verified captures for', len(maybe), 'sources', flush=True)
    for url, replay in parallel(maybe, lambda u: find_replay(u, previous.get(u)), workers=3).items():
        if replay:
            rows[url]['archive'] = replay
    return rows


def confirmed(row, url, pending, previous):
    if not required(row, url, pending, previous):
        return False
    if row.get('second') == row['first'] == 'missing':
        return True
    return row.get('second') in FAILURES and (url in previous or digest(url) in pending)


def previous_for(day, state, manifest):
    if not state:
        return set(), {}
    age = (day - date.fromisoformat(state['checked'])).days
    if manifest.get('checked') != state['checked'] or age < 0:
        raise ValueError('Inconsistent last check date')
    # Manual checks in the same slot never count as a second monthly failure.
    if not 1 <= age <= 65 or not due(day, state):
        return set(), {}
    return set(state['pending']), manifest['links']


def decide(rows, urls, day, pending, previous):
    if set(rows) != urls:
        raise ValueError('The current source list differs from the report')
    counts, links, failures = Counter(), {}, []
    for url, row in rows.items():
        if (not isinstance(row, dict) or not set(row) <= {'first','second','archive'}
                or row.get('first') not in RESULTS or row.get('second', 'unknown') not in RESULTS
                or ('second' in row) != required(row, url, pending, previous)):
            raise ValueError('Invalid probe report')
        last = row.get('second', row['first'])
        counts[last] += 1
        if last in FAILURES and eligible(url):
            failures.append(digest(url))
        if 'archive' in row:
            if not confirmed(row, url, pending, previous) or not capture(url, row['archive']):
                raise ValueError('Unverified substitution')
            links[url] = row['archive']
        elif url in previous and last == 'unknown':
            # A rate limit or other inconclusive check is not evidence of recovery.
            # Retain a prior capture for just one extra cycle.
            if digest(url) in pending and capture(url, previous[url]):
                links[url] = previous[url]
    manifest = {'version': 1, 'checked': day.isoformat(), 'links': links}
    if len(json.dumps(manifest, indent=2)) >= 2*1024*1024:
        raise ValueError('Archive file exceeds the browser limit')
    state = {'checked': day.isoformat(), 'pending': sorted(failures), 'counts': dict(counts),
             'archived': len(links), 'restored': sum(u in previous and r.get('second',r['first']) == 'ok'
                                                    for u, r in rows.items())}
    return state, manifest


def main(mode):
    day = today()
    prior, manifest = read(STATE), read(MANIFEST)
    if mode == 'due':
        with open(os.environ['GITHUB_OUTPUT'], 'a') as f:
            print('due=' + str(due(day, prior)).lower(), file=f)
        return
    text = REGISTER.read_text(encoding='utf-8')
    urls, sections = inventory(text, day.isoformat())
    pending, old = previous_for(day, prior, manifest)
    if mode == 'scan':
        rows = scan(urls, pending, old)
        save(REPORT, {'day':day.isoformat(), 'register':digest(text), 'rows':rows})
    elif mode == 'publish':
        if not due(day, prior) or not 0 < REPORT.stat().st_size <= 12 * 1024 * 1024:
            raise ValueError('Not due or unexpected report size')
        report = read(REPORT)
        if report['day'] != day.isoformat() or digest(text) != report['register']:
            raise ValueError('The register or date changed during the check. Retry on the next daily tick.')
        rows = report['rows']
    else:
        raise ValueError('Unknown mode')
    state, result = decide(rows, urls, day, pending, old)
    print(sections, state['counts'], 'archive links', len(result['links']))
    if mode == 'scan':
        summary = ['## DSE source links · ' + day.isoformat(),
                   'Checked ' + str(len(rows)) + ' distinct source addresses.',
                   ' · '.join(f'{n} {key}' for key,n in sections.items()),
                   ' · '.join(f'{n} {key}' for key,n in sorted(state['counts'].items())),
                   f"Archive links proposed {state['archived']} · Originals restored {state['restored']}",
                   'Unknown includes sites that blocked automated checks. See the source-check artifact for each result.']
        if os.environ.get('GITHUB_STEP_SUMMARY'):
            with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as f:
                print('\n\n'.join(summary), file=f)
    if state['counts'].get('ok',0) < len(rows) * .20 or len(result['links']) > len(rows) * .25:
        raise ValueError('Widespread failures. No changes published.')
    if mode == 'publish':
        save(MANIFEST, result)
        save(STATE, state)


if __name__ == '__main__':
    main(sys.argv[1])
