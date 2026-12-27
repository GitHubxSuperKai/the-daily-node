import io
import os
import re
import sys
import tempfile
import threading
import time
import unittest
import unittest.mock
import urllib.error
from http.server import BaseHTTPRequestHandler, HTTPServer

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

import bitaxe_api


class ConfigIOTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.NamedTemporaryFile(mode='w', suffix='.json', delete=False)
        self.tmp.close()
        os.unlink(self.tmp.name)  # path exists but file does not yet
        self.path = self.tmp.name

    def tearDown(self):
        if os.path.exists(self.path):
            os.unlink(self.path)

    def test_load_missing_returns_empty_list(self):
        self.assertEqual(bitaxe_api.load_config(self.path), [])

    def test_save_then_load_roundtrip(self):
        bitaxe_api.save_config(self.path, ['127.0.0.1', '::1'])
        self.assertEqual(
            bitaxe_api.load_config(self.path),
            ['127.0.0.1', '::1'],
        )

    def test_load_corrupt_json_returns_empty_list(self):
        with open(self.path, 'w') as f:
            f.write('{not json')
        self.assertEqual(bitaxe_api.load_config(self.path), [])


class ValidateIPsTests(unittest.TestCase):
    def test_accepts_valid_private_ips(self):
        ok, errors = bitaxe_api.validate_ips(['192.168.1.10', '10.0.0.5'])
        self.assertEqual(ok, ['192.168.1.10', '10.0.0.5'])
        self.assertEqual(errors, [])

    def test_rejects_malformed(self):
        ok, errors = bitaxe_api.validate_ips(['not-an-ip', '999.999.0.0'])
        self.assertEqual(ok, [])
        self.assertEqual(len(errors), 2)

    def test_rejects_ipv6_scope_ids(self):
        # ipaddress takes any text after '%', and the address goes into a URL as written.
        ok, errors = bitaxe_api.validate_ips(['fe80::1%eth0', '::1%@example.invalid'])
        self.assertEqual(ok, [])
        self.assertEqual(len(errors), 2)
        self.assertEqual(bitaxe_api.validate_ips(['::1']), (['::1'], []))

    def test_strips_whitespace_and_skips_blank(self):
        ok, errors = bitaxe_api.validate_ips(['  192.168.1.10  ', '', '   '])
        self.assertEqual(ok, ['192.168.1.10'])
        self.assertEqual(errors, [])

    def test_dedupes(self):
        ok, errors = bitaxe_api.validate_ips(['192.168.1.10', '192.168.1.10'])
        self.assertEqual(ok, ['192.168.1.10'])
        self.assertEqual(errors, [])

    def test_rejects_public_ip(self):
        ok, errors = bitaxe_api.validate_ips(['8.8.8.8'])
        self.assertEqual(ok, [])
        self.assertEqual(len(errors), 1)

    def test_accepts_up_to_the_miner_limit_and_reports_the_rest_once(self):
        ips = [f'10.0.{n // 256}.{n % 256}' for n in range(bitaxe_api.MAX_MINERS + 2)]
        full = ips[:bitaxe_api.MAX_MINERS]
        self.assertEqual(bitaxe_api.validate_ips(full), (full, []))
        # A repeat or a blank after the last allowed address is not one miner too many.
        self.assertEqual(bitaxe_api.validate_ips(full + [full[0], ' ']), (full, []))
        ok, errors = bitaxe_api.validate_ips(ips)
        self.assertEqual(ok, full)
        self.assertEqual(errors, [f'too many miners (limit {bitaxe_api.MAX_MINERS})'])


class FetchAllMinersTests(unittest.TestCase):
    # MINERS_DEADLINE is patched down to DEADLINE unless a test passes its own. SLACK
    # covers a loaded CI runner (thread start-up, scheduling), not the code under test.
    DEADLINE = 0.3
    SLACK = 1.0

    def setUp(self):
        self._saved_ips = list(bitaxe_api.BITAXE_IPS)
        self.release = threading.Event()
        self.addCleanup(self.release.set)  # let the stuck worker threads finish

    def tearDown(self):
        bitaxe_api.BITAXE_IPS[:] = self._saved_ips

    def _fetch_all(self, hang, deadline=DEADLINE):
        def fetch(ip):
            if ip in hang:
                self.release.wait(30)
            return {'ip': ip, 'online': True, 'data': {}}

        with unittest.mock.patch.object(bitaxe_api, 'fetch_miner', fetch), \
                unittest.mock.patch.object(bitaxe_api, 'MINERS_DEADLINE', deadline):
            started = time.monotonic()
            miners = bitaxe_api.fetch_all_miners()
            return miners, time.monotonic() - started

    def test_a_miner_still_fetching_at_the_deadline_is_reported_offline(self):
        # urlopen's timeout bounds each socket operation, not the whole fetch, so a
        # worker can outlast the deadline. It must come back offline, not go missing.
        bitaxe_api.BITAXE_IPS[:] = ['10.0.0.1', '10.0.0.2', '10.0.0.3']
        miners, _ = self._fetch_all(hang={'10.0.0.2'})

        self.assertEqual([m['ip'] for m in miners], ['10.0.0.1', '10.0.0.2', '10.0.0.3'])
        self.assertEqual(miners[1], {'ip': '10.0.0.2', 'online': False,
                                     'error': f'no response within {self.DEADLINE}s'})
        self.assertTrue(miners[0]['online'])
        self.assertTrue(miners[2]['online'])

    def test_several_hung_miners_share_one_deadline(self):
        # Joined one after another with a timeout each, eight hung miners would take
        # eight deadlines (2.4s); with a shared deadline they take one (0.3s).
        ips = [f'10.0.0.{n}' for n in range(1, 10)]
        bitaxe_api.BITAXE_IPS[:] = ips
        miners, elapsed = self._fetch_all(hang=set(ips[:8]))

        self.assertEqual([m['online'] for m in miners], [False] * 8 + [True])
        self.assertGreaterEqual(elapsed, self.DEADLINE)
        self.assertLess(elapsed, self.DEADLINE + self.SLACK)

    def test_every_miner_finishing_returns_at_once_with_no_offline_entries(self):
        bitaxe_api.BITAXE_IPS[:] = ['10.0.0.1', '10.0.0.2', '10.0.0.3']
        # A generous deadline: the response must not wait it out when nobody hangs.
        miners, elapsed = self._fetch_all(hang=set(), deadline=10)

        self.assertEqual(miners, [{'ip': ip, 'online': True, 'data': {}}
                                  for ip in ['10.0.0.1', '10.0.0.2', '10.0.0.3']])
        self.assertLess(elapsed, self.SLACK)

    def test_a_hung_miner_is_answered_within_the_dashboards_budget(self):
        # Unpatched deadline: the response must arrive before useBitaxe aborts the
        # /api/miners request, or the offline entry above never reaches the dashboard.
        hook = os.path.join(os.path.dirname(__file__), '..', 'src', 'hooks', 'useBitaxe.js')
        with open(hook, encoding='utf-8') as f:
            m = re.search(r"fetch\('/api/miners',\s*\{\s*signal:\s*AbortSignal\.timeout\((\d+)\)",
                          f.read())
        self.assertIsNotNone(m, 'useBitaxe.js no longer aborts /api/miners via AbortSignal.timeout')
        client_budget = int(m.group(1)) / 1000
        self.assertLessEqual(bitaxe_api.MINERS_DEADLINE, client_budget - 1)

        bitaxe_api.BITAXE_IPS[:] = ['10.0.0.1', '10.0.0.2', '10.0.0.3']
        miners, elapsed = self._fetch_all(hang={'10.0.0.2'}, deadline=bitaxe_api.MINERS_DEADLINE)

        self.assertFalse(miners[1]['online'])
        self.assertLess(elapsed, client_budget)



class FetchMinerHTTPErrorTests(unittest.TestCase):
    def test_an_error_status_is_closed_and_reported_offline(self):
        # An HTTPError holds the miner's response open; Python 3.14 and 3.15 warn when
        # one is left for the garbage collector.
        err = urllib.error.HTTPError('http://192.0.2.1/api/system/info', 500, 'boom', {}, io.BytesIO(b'x'))
        with unittest.mock.patch.object(bitaxe_api, 'open_no_redirect', side_effect=err):
            result = bitaxe_api.fetch_miner('192.0.2.1')
        self.assertEqual(result['online'], False)
        self.assertIn('500', result['error'])
        self.assertTrue(err.fp.closed)


class FetchMinerReplyShapeTests(unittest.TestCase):
    def fetch(self, body):
        with unittest.mock.patch.object(bitaxe_api, 'open_no_redirect', return_value=io.BytesIO(body)):
            return bitaxe_api.fetch_miner('192.0.2.1')

    def test_a_reply_that_is_not_a_json_object_is_reported_offline(self):
        for body in (b'null', b'0', b'false', b'""', b'[]', b'[{}]', b'"up"'):
            with self.subTest(body=body):
                result = self.fetch(body)
                self.assertEqual((result['ip'], result['online']), ('192.0.2.1', False))
                self.assertIn('not a JSON object', result['error'])
                self.assertNotIn('data', result)

    def test_a_json_object_is_reported_online_with_its_data(self):
        self.assertEqual(self.fetch(b'{"hashRate": 500}'),
                         {'ip': '192.0.2.1', 'online': True, 'data': {'hashRate': 500}})
        self.assertEqual(self.fetch(b'{}'), {'ip': '192.0.2.1', 'online': True, 'data': {}})

    def test_a_reply_over_the_size_limit_is_reported_offline(self):
        limit = bitaxe_api.JSON_REPLY_LIMIT
        # Valid JSON either way, so only the size can tell the two apart.
        self.assertTrue(self.fetch(b'{}'.ljust(limit))['online'])
        result = self.fetch(b'{}'.ljust(limit + 1))
        self.assertFalse(result['online'])
        self.assertIn('too large', result['error'])

    def test_an_endless_reply_is_not_read_past_the_limit(self):
        class Endless(io.RawIOBase):
            sent = 0

            def readable(self):
                return True

            def readinto(self, b):
                # Stops well past the limit, so an unlimited read fails here, not hangs.
                if self.sent > 4 * bitaxe_api.JSON_REPLY_LIMIT:
                    return 0
                b[:] = b' ' * len(b)
                self.sent += len(b)
                return len(b)

        reply = Endless()
        with unittest.mock.patch.object(bitaxe_api, 'open_no_redirect', return_value=reply):
            self.assertFalse(bitaxe_api.fetch_miner('192.0.2.1')['online'])
        self.assertLessEqual(reply.sent, bitaxe_api.JSON_REPLY_LIMIT + 1)

    def test_a_reply_cut_short_is_an_error_even_when_it_parses(self):
        # A real response: read(n) returns the partial body of one that ends early, where
        # read() would raise. '{}' is valid JSON, so only the missing bytes give it away.
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.send_header('Content-Length', '10' if self.path == '/short' else '2')
                self.end_headers()
                self.wfile.write(b'{}')

            def log_message(self, *args):
                pass

        with HTTPServer(('127.0.0.1', 0), Handler) as server:
            thread = threading.Thread(target=server.serve_forever, args=(0.05,), daemon=True)
            thread.start()
            try:
                def fetch(path):
                    url = f'http://127.0.0.1:{server.server_port}{path}'
                    with bitaxe_api.open_no_redirect(url, timeout=5) as resp:
                        return bitaxe_api.read_json(resp)
                self.assertEqual(fetch('/whole'), {})
                with self.assertRaisesRegex(ValueError, 'cut short'):
                    fetch('/short')
            finally:
                server.shutdown()
                thread.join()


if __name__ == '__main__':
    unittest.main()
