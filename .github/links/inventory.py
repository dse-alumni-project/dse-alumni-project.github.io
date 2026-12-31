"""Collect the same public records and citations the directory reads, without executing HTML."""
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from probe import valid_url

ROOT = Path(__file__).resolve().parents[2]
SOURCE = 'https://naveenkumar-dse.github.io/dse-doctoral-alumni/'


class Anchors(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = set()

    def handle_starttag(self, tag, attrs):
        if tag == 'a':
            self.links.add(dict(attrs).get('href') or '')


def literals(text, field, optional=False):
    prefix = 'const ' + field + '='
    lines = [ln.strip()[len(prefix):] for ln in text.splitlines() if ln.strip().startswith(prefix)]
    if not lines and optional:
        return []
    if len(lines) != 1 or not lines[0].endswith(';'):
        raise ValueError('Unexpected register format for ' + field)
    return json.loads(lines[0][:-1])


def links(value):
    if isinstance(value, str):
        if value.startswith(('https://', 'http://', 'cv/')):
            yield SOURCE + value if value.startswith('cv/') else value
    elif isinstance(value, list):
        for item in value:
            yield from links(item)
    elif isinstance(value, dict):
        for item in value.values():
            yield from links(item)


def record_links(record, day):
    for key, value in record.items():
        # The public site deliberately retires dated CV links. Never revive one.
        if key == 'sources' and isinstance(value, list):
            for ref in value:
                if isinstance(ref, list) and len(ref) > 3 and ref[3] and ref[3] < day:
                    continue
                yield from links(ref)
        elif key in ('personal', 'profile') and isinstance(value, list) and len(value) > 2 and value[2] and value[2] < day:
            continue
        elif key == 'cv' and record.get('cvUntil') and record['cvUntil'] < day:
            continue
        elif key not in ('email', 'phone', 'office'):
            yield from links(value)


def site_links(root):
    anchors = Anchors()
    for file in ['index.html', 'portraits/faculty/credits.html']:
        anchors.feed((root / file).read_text(encoding='utf-8'))
    js = (root / 'directory.js').read_text(encoding='utf-8')
    anchors.feed('\n'.join(line for line in js.splitlines() if '<a ' in line and 'https://' in line))
    yield from links(sorted(anchors.links))
    yield from re.findall(r"const originalList='(https://[^']+)'", js)
    yield from ['https://dse.du.ac.in/', 'https://dse.du.ac.in/Gallery']
    for kind, stem in [('campus', 'https://www.dse.du.ac.in/userfiles/images/dseimages/'),
                       ('batch', 'https://dse.du.ac.in/userfiles/images/my_gallery/Old_batch/')]:
        for name in re.findall(kind + r"\('([\w%.-]+)'", js):
            yield stem + name + '.jpg'
    for name in re.findall(r"src:imgBase\+'([^']+\.jpg)'", js):
        yield 'https://dse.du.ac.in/userfiles/images/' + name


def inventory(text, day, root=ROOT):
    if not 0 < len(text.encode()) <= 6 * 1024 * 1024:
        raise ValueError('Directory is missing or too large')
    sections = {'PhD': literals(text, 'data'), 'Faculty': literals(text, 'register')['people'],
                'MPhil': literals(text, 'students'), 'Notices': literals(text, 'vivaNotices', True)}
    urls = set(site_links(root))
    for section, records in sections.items():
        if not isinstance(records, list) or len(records) > 10000 or (not records and section != 'Notices'):
            raise ValueError('Invalid record list')
        for record in records:
            if not isinstance(record, dict) or (section != 'Notices' and not record.get('name')):
                raise ValueError('Invalid record')
            urls.update(record_links(record, day))
    urls = {url.partition('#')[0] for url in urls}
    public = {url for url in urls if valid_url(url)}
    if not 500 <= len(public) <= 10000:
        raise ValueError('Unexpected source count')
    return public, {**{key: len(rows) for key, rows in sections.items()}, 'excluded': len(urls - public)}
