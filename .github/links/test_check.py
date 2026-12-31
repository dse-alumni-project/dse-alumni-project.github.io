"""Offline fixtures for the directory inventory and scheduled Wayback decisions."""
import json
import unittest
from datetime import timedelta
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import check
import inventory

DAY = check.START + timedelta(days=30)
DOC = 'https://library.example/thesis.pdf?q=1'
PAGE = 'https://dse.example/staff'
STAMP = '20150504030201'
SNAP = check.REPLAY + STAMP + '/' + DOC
PRIOR = {DOC: SNAP}
PENDING = {check.digest(DOC)}


def generated_register():
    rows = [{'name': 'Graduate', 'sources': [
        ['Title', DOC + '#page=3', 'library'], ['Bibliography', DOC + '#page=110', 'library'],
        ['Earlier CV', PAGE + '/cv', 'library', '2000-01-01'],
        ['Public catalogue', 'https://127.0.0.1/internal', 'invalid']],
        'profile': ['Profile', PAGE + '/old', '2000-01-01'], 'cv': 'cv/expired.pdf', 'cvUntil': '2000-01-01',
        'email': PAGE + '/hidden', 'nameSources': [['University', PAGE + '/spelling']]}]
    rows += [{'name': str(i), 'sources': [['Source', PAGE + '/' + str(i), 'dse']]} for i in range(501)]
    fields = {
        'data': rows,
        'register': {'people': [{'name': 'Faculty', 'phd': {'evidence': [['Library', PAGE]]},
                                'council': [['Minutes', PAGE + '/minutes']]}]},
        'students': [{'name': 'Student', 'awardLinks': [PAGE + '/award'], 'cv': 'cv/current.pdf'}],
        'vivaNotices': [{'url': PAGE + '/notice'}],
    }
    return '\n'.join('const ' + k + '=' + json.dumps(v) + ';' for k, v in fields.items())


def decision(row, pending=(), previous=None):
    return check.decide({DOC: row}, {DOC}, DAY, pending, previous or {})


def response(**overrides):
    closest = dict(url=SNAP, available=True, status='200', timestamp=STAMP)
    closest.update(overrides)
    return {'archived_snapshots': {'closest': closest}}


class InventoryTests(unittest.TestCase):
    @patch('inventory.Path.read_text', side_effect=[
        '<a href="https://static.example/about">About</a>',
        '<a href="https://static.example/photos">Credit</a>',
        "const originalList='https://static.example/list';\ncampus('old', 'Campus');batch('1979', 'Batch');"])
    def test_coverage_expiry_and_deduplication(self, _):
        urls, counts = inventory.inventory(generated_register(), DAY.isoformat())
        self.assertEqual([counts[k] for k in ('PhD', 'Faculty', 'MPhil', 'Notices')], [502, 1, 1, 1])
        self.assertEqual({u for u in urls if u.startswith(DOC)}, {DOC})
        self.assertTrue({PAGE, PAGE + '/award', PAGE + '/minutes', PAGE + '/spelling', PAGE + '/notice',
                         inventory.SOURCE + 'cv/current.pdf', 'https://static.example/list',
                         'https://static.example/about', 'https://static.example/photos'} <= urls)
        for suffix in ('/old.jpg', '/1979.jpg'):
            self.assertTrue(any(u.endswith(suffix) for u in urls))
        self.assertFalse({PAGE + '/cv', PAGE + '/old', PAGE + '/hidden',
                          inventory.SOURCE + 'cv/expired.pdf', 'https://127.0.0.1/internal'} & urls)

    @patch('inventory.site_links', return_value=[])
    def test_bad_or_partial_input(self, _):
        text = generated_register()
        for invalid in ('', text + '\nconst data=[];', text.replace('const students=', 'const bad='),
                        text.replace('"name": "Graduate"', '"name": ""'), text.replace('https:', 'data:')):
            with self.assertRaises(ValueError):
                inventory.inventory(invalid, DAY.isoformat())


class CheckTests(unittest.TestCase):
    def test_calendar_and_stale_checks(self):
        start = check.START
        self.assertFalse(check.due(start - timedelta(days=1), {}))
        self.assertTrue(check.due(start, {}))
        state = {'checked': start.isoformat(), 'pending': sorted(PENDING)}
        old = {'checked': start.isoformat(), 'links': PRIOR}
        self.assertFalse(check.due(DAY - timedelta(days=1), state))
        self.assertTrue(check.due(DAY, state))
        self.assertEqual(check.previous_for(DAY, state, old), (PENDING, PRIOR))
        self.assertEqual(check.previous_for(start, state, old), (set(), {}))
        self.assertEqual(check.previous_for(start + timedelta(days=100), state, old), (set(), {}))
        with self.assertRaises(ValueError):
            check.previous_for(DAY, state, {'checked': DAY.isoformat()})

    @patch('check.get_json')
    def test_exact_lookup(self, get):
        get.return_value = response(url=SNAP.replace('https://web.', 'http://web.').replace(
            'library.example/', 'library.example:443/'))
        self.assertEqual(check.lookup(DOC), SNAP)
        self.assertEqual(parse_qs(urlsplit(get.call_args.args[0]).query), {'url': [DOC]})
        for invalid in ({}, {'archived_snapshots': []}, response(available=False), response(status=404),
                        response(timestamp='20010101000000'), response(url=SNAP + '2'),
                        response(url=SNAP + '#other'), response(url=SNAP.replace('web.', 'bad.'))):
            get.return_value = invalid
            self.assertEqual(check.lookup(DOC), '')
        get.reset_mock()
        self.assertEqual(check.lookup(SNAP), '')
        get.assert_not_called()

    @patch('check.time.sleep')
    @patch('check.get_json', return_value=response())
    @patch('check.probe', side_effect=['missing', 'missing', 'ok'])
    def test_new_capture_requires_repeat_and_replay(self, probe, _, pause):
        rows = check.scan({DOC}, set(), {})
        state, manifest = check.decide(rows, {DOC}, DAY, set(), {})
        self.assertEqual(state['pending'], sorted(PENDING))
        self.assertEqual(manifest['links'], PRIOR)
        self.assertEqual(probe.call_count, 3)
        probe.assert_called_with(SNAP, archive=True)
        pause.assert_called_once()

    @patch('check.lookup')
    @patch('check.probe')
    def test_prefer_working_replay_and_reject_unknown(self, probe, lookup):
        probe.return_value = 'ok'
        self.assertEqual(check.find_replay(DOC, SNAP), SNAP)
        lookup.assert_not_called()
        probe.return_value = 'unknown'
        lookup.return_value = SNAP
        self.assertEqual(check.find_replay(DOC, None), '')

    def test_outages_require_two_cycles(self):
        for status in ('offline', 'unavailable'):
            state, result = decision({'first': status})
            self.assertEqual(result['links'], {})
            _, result = decision({'first': status, 'second': status, 'archive': SNAP}, set(state['pending']))
            self.assertEqual(result['links'], PRIOR)
            with self.assertRaises(ValueError):
                decision({'first': status, 'second': status, 'archive': SNAP})

    def test_recovery_and_inconclusive_recheck(self):
        for row in ({'first': 'ok'}, {'first': 'missing', 'second': 'ok'}):
            state, result = decision(row, PENDING, PRIOR)
            self.assertEqual((state['restored'], state['pending'], result['links']), (1, [], {}))
        state, result = decision({'first': 'unknown'}, PENDING, PRIOR)
        self.assertEqual(result['links'], PRIOR)
        self.assertFalse(state['pending'])
        self.assertEqual(decision({'first': 'unknown'})[1]['links'], {})

    def test_reject_forged_or_incomplete_report(self):
        for row in ({'first': 'missing'}, {'first': 'other'}, {'first': 'ok', 'archive': SNAP},
                    {'first': 'ok', 'second': 'missing'}, {'first': 'ok', 'unrelated': 'x'},
                    {'first': 'missing', 'second': 'missing', 'archive': SNAP + '2'},
                    {'first': 'missing', 'second': 'ok', 'archive': SNAP}):
            with self.assertRaises(ValueError):
                decision(row)
        with self.assertRaises(ValueError):
            check.decide({}, {DOC}, DAY, set(), {})


if __name__ == '__main__':
    unittest.main()
