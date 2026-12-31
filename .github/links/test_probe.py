"""Exercise networking decisions offline. Never resolve or request a real address."""
import socket
import unittest
from unittest.mock import patch
from urllib.parse import urlencode
import probe

DOC = "https://library.example/forms/degree.pdf?q=1"
SNAP = "https://web.archive.org/web/20150504030201/" + DOC
API = probe._API[:-4] + urlencode({"url": DOC})
PAGE = "https://library.example/award"
OK = (200, {"Content-Type": "text/html"}, b"<title>PhD awards</title>")
PDF = (200, {"Content-Type": "application/pdf", "Memento-Datetime": "Mon, 04 May 2015 03:02:01 GMT"},
       b"%PDF-1.7\n")


class ProbeTests(unittest.TestCase):
    def setUp(self):
        probe._origins.clear()
        self.addCleanup(probe._origins.clear)
        self.mock(probe.time, "sleep")
        self.resolve = self.mock(probe.socket, "getaddrinfo", side_effect=AssertionError("DNS not mocked"))

    def mock(self, module, name, **kwargs):
        context = patch.object(module, name, **kwargs)
        self.addCleanup(context.stop)
        return context.start()

    def test_input(self):
        for value in ["ftp://source.example", "https://localhost", "https://127.1", "http://[::1]",
                      "https://page.example:444/", "http://user@page.example", PAGE+"?token=hidden",
                      PAGE+"/login", PAGE+"%0d", PAGE+"\\a", PAGE+"/%2e%2E/redirect", None, []]:
            self.assertFalse(probe.valid_url(value), value)
        self.assertTrue(probe.same_target(DOC+"#page=3", DOC.replace("library.example", "LIBRARY.EXAMPLE:443")))
        self.assertTrue(probe.same_target(PAGE+"/é", PAGE+"/%C3%A9"))
        self.assertTrue(probe.valid_url("https://nabard.org/auth/writereaddata/tender/report.pdf#page=8"))
        for target in [DOC+"2", DOC.replace("https:", "http:"), DOC.replace("degree", "Degree")]:
            self.assertFalse(probe.same_target(DOC, target))

    def test_replay_urls(self):
        self.assertEqual(probe.snapshot_target(SNAP+"#page=4"), DOC)
        for bad in [SNAP.replace("201505", "20150230"), SNAP.replace("2015", "2999"),
                    SNAP.replace("web.archive.org", "web.archive.org.spoof.example"),
                    SNAP.replace("20150504030201", "*"), SNAP.replace(DOC, SNAP), PAGE]:
            self.assertEqual(probe.snapshot_target(bad), "")

    def test_no_private_connection(self):
        self.resolve.side_effect = None
        row = lambda ip: (socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, 443))
        sock = self.mock(probe.socket, "socket")
        for internal in ["127.0.0.1", "169.254.169.254", "10.0.0.1", "224.0.0.1", "::1", "::ffff:8.8.8.8"]:
            self.resolve.return_value = [row("8.8.8.8"), row(internal)]
            self.assertEqual(probe.probe(PAGE), "unknown")
        sock.assert_not_called()

    def test_robots_denials_and_cache(self):
        req = self.mock(probe, "_request")
        for code in (401, 403, 429, 500, 503, 200):
            probe._origins.clear()
            req.reset_mock()
            req.return_value = code, {}, b"User-agent: *\nDisallow: /"
            self.assertEqual(probe.probe(PAGE), "unknown")
            self.assertEqual(probe.probe(DOC), "unknown")
            self.assertEqual(req.call_count, 1)

    def test_robots_absent(self):
        req = self.mock(probe, "_request", side_effect=[(404, {}, b""), OK, PDF])
        self.assertEqual(probe.probe(PAGE), "ok")
        self.assertEqual(probe.probe(DOC+"#page=5"), "ok")
        self.assertEqual(req.call_args.args[0], DOC)

    def test_robots_timeout_and_rate_limit(self):
        req = self.mock(probe, "_request", side_effect=[socket.timeout()])
        self.assertEqual(probe.probe(PAGE), "unknown")
        probe._origins.clear()
        req.side_effect = [(404, {}, b""), (429, {}, b"")]
        self.assertEqual(probe.probe(PAGE), "unknown")
        self.assertEqual(probe.probe(DOC), "unknown")
        self.assertEqual(req.call_count, 3)

    def test_unreliable_responses(self):
        self.mock(probe._Origin, "check")
        probe._origins.clear()
        req = self.mock(probe, "_request")
        for code in (200, 401, 403, 404, 410, 429, 500, 502, 503, 504):
            probe._origins.clear()
            req.return_value = code, OK[1], OK[2]
            expected = {200: "ok", 404: "missing", 410: "missing", 502: "unavailable",
                        503: "unavailable", 504: "unavailable"}.get(code, "unknown")
            self.assertEqual(probe.probe(PAGE), expected)
        for error, expected in [(socket.gaierror(socket.EAI_NONAME, ""), "offline"),
                                (socket.gaierror(socket.EAI_AGAIN, ""), "unknown"),
                                (socket.timeout(), "unavailable"), (ConnectionRefusedError(), "unavailable"),
                                (probe.ssl.SSLError(), "unknown")]:
            req.side_effect = error
            self.assertEqual(probe.probe(PAGE), expected)

    def test_block_pages_and_redirects(self):
        self.mock(probe._Origin, "check")
        req = self.mock(probe, "_request")
        for body in (b"  ", b"<title>Page not found</title>", b"<title>Sign In</title>",
                     b"Wayback Machine has not archived that URL", b"verify you are human"):
            req.return_value = (200, OK[1], body)
            self.assertEqual(probe.probe(PAGE), "unknown")
        for target in ("//127.0.0.1/", "file:///a", "/login", "http://other.example/", DOC):
            req.return_value = 301, {"Location": target}, b""
            self.assertEqual(probe.probe(PAGE), "unknown")
        req.side_effect = [(301, {"Location": "/v2"}, b""), OK]
        self.assertEqual(probe.probe(PAGE), "ok")

    def test_replay(self):
        self.mock(probe._Origin, "check")
        req = self.mock(probe, "_request", return_value=PDF)
        self.assertEqual(probe.probe(SNAP, archive=True), "ok")
        for value in [OK, (200, {}, PDF[2]), (302, {"Location": DOC}, b""),
                      (301, {"Location": SNAP.replace("2015", "2016")}, b""),
                      (301, {"Location": SNAP+"extra"}, b"")]:
            req.return_value = value
            self.assertEqual(probe.probe(SNAP, archive=True), "unknown")

    def test_api(self):
        req = self.mock(probe, "_request")
        for value in [API + "&foo=bar", API.replace("https:", "http:"), DOC, API+"#frag",
                      probe._API+"http://127.0.0.1/", API.replace("archive.org", "other.example")]:
            self.assertEqual(probe.get_json(value), {})
        req.assert_not_called()
        data = (200, {"Content-Type": "application/json; charset=utf-8"}, b'{"archived_snapshots":{}}')
        req.side_effect = [(410, {}, b""), data, (302, {"Location": PAGE}, b"")]
        self.assertEqual(probe.get_json(API), {"archived_snapshots": {}})
        self.assertEqual(probe.get_json(API), {})
        self.assertEqual(req.call_count, 3)


if __name__ == "__main__":
    unittest.main()
