"""Check public citations without saving pages, cookies or credentials."""
import http.client
import ipaddress
import json
import re
import socket
import ssl
import threading
import time
from datetime import datetime, timezone
from urllib.parse import parse_qsl, quote, unquote, urljoin, urlsplit, urlunsplit
from urllib.robotparser import RobotFileParser

_AGENT = "DSESourceChecker"
_TLS = ssl.create_default_context()
_REDIRECT = {301, 302, 303, 307, 308}
_UNAVAILABLE = {502, 503, 504}
_API = "https://archive.org/wayback/available?url="
_SECRET = re.compile(r"token|password|secret|credential|signature|api.?key|"
                     r"^(auth|key|sig|session(id)?|access|code|jwt|sso)$", re.I)
_LOGIN = re.compile(r"/(?:auth(?!/writereaddata/)|login|logout|sign[-_]?in|wp-login\.php|reset|wp-admin)(?:/|$)", re.I)
_BLOCK = re.compile(rb"<title[^>]*>[^<]{0,140}(?:\b404\b|not found|access denied|"
                    rb"log ?in|sign ?in|just a moment|forbidden|unavailable|robot check)|"
                    rb"wayback machine (?:has not archived|doesn't have|cannot)|"
                    rb"excluded from the wayback machine|blocked by robots\.txt|"
                    rb"verify (?:that )?you are human|cf-chl-|captcha challenge|"
                    rb"<input\b[^>]{0,300}type\s*=\s*['\"]?password\b", re.I)


def _clean(url):
    if (not isinstance(url, str) or len(url) > 8192 or not re.match(r"https?://", url, re.I)
            or re.search(r"[\x00-\x1f\x7f\\]|%(?:00|0a|0d|5c)", url, re.I)):
        raise ValueError
    p = urlsplit(url)
    if (p.scheme not in ("http", "https") or not p.hostname or "@" in p.netloc
            or p.netloc.endswith(":") or p.port not in (None, 443 if p.scheme == "https" else 80)):
        raise ValueError
    host = p.hostname.encode("idna").decode("ascii").lower()
    if (len(host) > 253 or "." not in host or not host.rsplit(".", 1)[1][0:1].isalpha()
            or host.rsplit(".", 1)[1] in {"internal", "local", "localhost", "onion", "arpa", "invalid"}
            or any(not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", part) for part in host.split("."))):
        raise ValueError
    path = unquote(p.path)
    if (_LOGIN.search(path) or any(seg in (".", "..") for seg in path.split("/"))
            or any(_SECRET.search(k) for k, _ in parse_qsl(p.query, max_num_fields=80))):
        raise ValueError
    safe = "/:@!$&'()*+,;=-._~%"
    return urlunsplit((p.scheme, host, quote(p.path or "/", safe=safe),
                       quote(p.query, safe=safe+"?"), ""))


def valid_url(url: str) -> bool:
    """Check syntax locally. Resolve and validate addresses only when connecting."""
    try:
        _clean(url)
        return True
    except ValueError:
        return False


def same_target(a: str, b: str) -> bool:
    try:
        return _clean(a) == _clean(b)
    except ValueError:
        return False


def snapshot_target(url: str) -> str:
    """Accept only a dated replay, never a calendar, wildcard or nested replay."""
    if not valid_url(url):
        return ""
    m = re.fullmatch(r"https://web\.archive\.org/web/([0-9]{14})/(https?://.+)", url)
    if not m or not valid_url(m[2]) or urlsplit(m[2]).hostname == "web.archive.org":
        return ""
    try:
        stamp = datetime.strptime(m[1], "%Y%m%d%H%M%S").replace(tzinfo=timezone.utc)
    except ValueError:
        return ""
    return m[2].partition("#")[0] if stamp <= datetime.now(timezone.utc) else ""


def _public(address):
    ip = ipaddress.ip_address(address)
    if not ip.is_global or ip.is_multicast or ip.is_reserved or ip.is_link_local:
        return False
    if ip.version == 4:
        return ip not in ipaddress.ip_network("192.0.0.0/24")
    return (ip in ipaddress.ip_network("2000::/3") and not ip.sixtofour and not ip.teredo
            and ip not in ipaddress.ip_network("2001::/23")
            and ip not in ipaddress.ip_network("3fff::/20"))


def _left(end):
    seconds = end - time.monotonic()
    if seconds <= 0:
        raise TimeoutError
    return seconds


def _connect(host, port, end):
    answers = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    if not answers or not all(_public(row[4][0]) for row in answers):
        raise ValueError
    # Pin the checked address. Use the original hostname for TLS and the Host header.
    for family, kind, proto, _, address in answers[:4]:
        with socket.socket(family, kind, proto) as conn:
            conn.settimeout(min(3.0, _left(end)))
            try:
                conn.connect(address)
            except OSError as error:
                last = error
                continue
            conn.settimeout(_left(end))
            return _TLS.wrap_socket(conn, server_hostname=host) if port == 443 else conn.dup()
    raise last


def _request(url, end, limit, *, sample=False):
    p = urlsplit(url)
    port = 443 if p.scheme == "https" else 80
    conn = http.client.HTTPConnection(p.hostname, port)
    conn.auto_open = False
    try:
        conn.sock = _connect(p.hostname, port, end)
        conn.request("GET", p.path + ("?" + p.query if p.query else ""),
                     headers={"User-Agent": _AGENT + "/1.0", "Accept-Encoding": "identity"})
        with conn.getresponse() as response:
            status, headers = response.status, response.headers
            if status not in (200, 206):
                return status, headers, b""
            if headers.get("Content-Encoding", "identity").lower() != "identity":
                raise ValueError
            if not sample and (status != 200 or int(headers.get("Content-Length", 0)) > limit):
                raise ValueError
            # A server may trickle data, resetting the socket timeout on every read.
            body = bytearray()
            size = limit if sample else limit + 1
            while len(body) < size:
                _left(end)
                part = response.read1(size - len(body))
                if not part:
                    break
                body.extend(part)
            if len(body) > limit:
                raise ValueError
            return status, headers, bytes(body)
    finally:
        conn.close()


def _redirect(url, headers):
    location = headers.get("Location", "")
    if not location or re.search(r"[\x00-\x1f\x7f\\]", location):
        raise ValueError
    target = _clean(urljoin(url, location))
    if url.startswith("https:") and not target.startswith("https:"):
        raise ValueError
    return target


class _Origin:
    """Share robots rules and crawl delays across the worker threads."""
    def __init__(self):
        self.lock = threading.Lock()
        self.rules = None
        self.blocked = False
        self.next_at = 0.0
        self.delay = 0.75

    def wait(self, end):
        pause = max(0, self.next_at - time.monotonic())
        if pause >= _left(end):
            raise ValueError
        if pause:
            time.sleep(pause)
        self.next_at = time.monotonic() + self.delay

    def check(self, url, end):
        with self.lock:
            if self.blocked:
                raise ValueError
            if self.rules is None:
                robots = urljoin(url, "/robots.txt")
                for _ in range(3):
                    self.wait(end)
                    try:
                        status, headers, body = _request(robots, end, 512 * 1024)
                    except socket.gaierror:
                        raise
                    except (OSError, ValueError, http.client.HTTPException):
                        self.blocked = True
                        raise ValueError
                    if status not in _REDIRECT:
                        break
                    robots = _redirect(robots, headers)
                    if urlsplit(robots).hostname != urlsplit(url).hostname:
                        raise ValueError
                rules = RobotFileParser()
                if status in (404, 410):
                    rules.allow_all = True
                elif status == 200 and not body.lstrip().startswith(b"<"):
                    rules.parse(body.decode("utf-8-sig", "replace").splitlines())
                    rate = rules.request_rate(_AGENT)
                    self.delay = max(self.delay, rules.crawl_delay(_AGENT) or 0,
                                     rate.seconds / rate.requests if rate and rate.requests else 0)
                    self.next_at = time.monotonic() + self.delay
                else:
                    rules.disallow_all = True
                self.rules = rules
            if not self.rules.can_fetch(_AGENT, url):
                raise ValueError
            self.wait(end)
            if self.blocked:
                raise ValueError


_origins = {}


def _check(url, end, limit, *, sample=False):
    origin = _origins.setdefault(urlsplit(url)[:2], _Origin())
    origin.check(url, end)
    result = _request(url, end, limit, sample=sample)
    if result[0] == 429:
        origin.blocked = True
    return result


def probe(url: str, *, archive=False) -> str:
    """A refusal, challenge or unverified replay must never count as success."""
    direct = True
    try:
        end = time.monotonic() + 16
        if archive and not snapshot_target(url):
            return "unknown"
        original = current = _clean(url)
        for _ in range(5):
            status, headers, body = _check(current, end, 32768, sample=True)
            if status in _REDIRECT:
                direct = False
                current = _redirect(current, headers)
                if archive and (not snapshot_target(current) or current != original):
                    return "unknown"
                continue
            if status in (404, 410):
                return "missing" if direct else "unknown"
            if status in _UNAVAILABLE and direct:
                return "unavailable"
            if status not in (200, 206) or not body.strip():
                return "unknown"
            if archive and not (headers.get("Memento-Datetime") or headers.get("X-Archive-Src")):
                return "unknown"
            if body.startswith(b"%PDF-"):
                return "ok"
            if unquote(urlsplit(original).path).lower().endswith(".pdf") or _BLOCK.search(body):
                return "unknown"
            return "ok" if headers.get("Content-Type", "").lower().startswith(
                ("text/", "application/xhtml+xml", "image/")) else "unknown"
    except socket.gaierror as err:
        if direct and err.errno == socket.EAI_NONAME:
            return "offline"
    except (TimeoutError, socket.timeout, ConnectionRefusedError):
        if direct:
            return "unavailable"
    except (ValueError, OSError, http.client.HTTPException):
        pass
    return "unknown"


def get_json(url: str) -> dict:
    """Only query the public Wayback availability endpoint. Never follow a redirect."""
    if not isinstance(url, str) or not url.startswith(_API) or "#" in url:
        return {}
    try:
        params = parse_qsl(urlsplit(url).query, strict_parsing=True, max_num_fields=1)
        if len(params) != 1 or params[0][0] != "url" or not valid_url(params[0][1]):
            return {}
        end = time.monotonic() + 16
        target = _clean(url)
        status, headers, body = _check(target, end, 65536)
        if status == 200 and headers.get("Content-Type", "").split(";")[0].strip().lower() == "application/json":
            data = json.loads(body)
            if isinstance(data, dict):
                return data
    except (ValueError, OSError, http.client.HTTPException, RecursionError):
        pass
    return {}
