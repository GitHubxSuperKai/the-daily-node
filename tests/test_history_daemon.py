import io
import os
import sqlite3
import sys
import tempfile
import time
import unittest
import unittest.mock
import urllib.error

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from bitaxe_api import JSON_REPLY_LIMIT
from history_daemon import (
    ensure_schema,
    fetch_json,
    parse_chain_response,
    parse_price_response,
    poll_forever,
    poll_miners,
    poll_purge,
    purge_old,
)


class TestSchema(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        ensure_schema(self.db)

    def tearDown(self):
        self.db.close()

    def test_tables_created(self):
        tables = {r[0] for r in self.db.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        ).fetchall()}
        for t in ('price', 'hashrate', 'fees', 'mempool', 'miners'):
            self.assertIn(t, tables)

    def test_price_insert_and_read(self):
        now = int(time.time())
        self.db.execute('INSERT INTO price VALUES (?, ?, ?, ?)', (now, 'kraken', 50000.0, 100.0))
        self.db.commit()
        row = self.db.execute('SELECT usd FROM price WHERE ts=?', (now,)).fetchone()
        self.assertEqual(row[0], 50000.0)

    def test_price_upsert_on_same_ts(self):
        now = int(time.time())
        self.db.execute('INSERT OR REPLACE INTO price VALUES (?, ?, ?, ?)', (now, 'kraken', 50000.0, 100.0))
        self.db.execute('INSERT OR REPLACE INTO price VALUES (?, ?, ?, ?)', (now, 'kraken', 51000.0, 110.0))
        self.db.commit()
        count = self.db.execute('SELECT COUNT(*) FROM price WHERE ts=?', (now,)).fetchone()[0]
        self.assertEqual(count, 1)


class TestParsers(unittest.TestCase):
    def test_parse_price_response_valid(self):
        raw = {'result': {'XXBTZUSD': {'c': ['50000.0', ''], 'v': ['100.0', '200.0']}}}
        result = parse_price_response(raw)
        self.assertAlmostEqual(result['usd'], 50000.0)
        self.assertAlmostEqual(result['vol'], 200.0)

    def test_parse_price_response_missing_key(self):
        self.assertIsNone(parse_price_response({'result': {}}))

    def test_parse_price_response_malformed(self):
        self.assertIsNone(parse_price_response({}))

    def test_parse_chain_response_valid(self):
        fees = {'fastestFee': 30, 'halfHourFee': 20, 'economyFee': 5}
        mempool = {'vsize': 1_000_000, 'count': 5000}
        hashrate = {'currentHashrate': 500e18}
        result = parse_chain_response(fees, mempool, hashrate)
        self.assertEqual(result['fast'], 30)
        self.assertEqual(result['half'], 20)
        self.assertEqual(result['eco'], 5)
        self.assertEqual(result['vsize'], 1_000_000)
        self.assertAlmostEqual(result['ehs'], 500.0)

    def test_parse_chain_response_missing_key(self):
        self.assertIsNone(parse_chain_response({}, {}, {}))


class TestPurge(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        ensure_schema(self.db)

    def tearDown(self):
        self.db.close()

    def test_purges_rows_older_than_90_days(self):
        old = int(time.time()) - 91 * 86400
        now = int(time.time())
        self.db.execute('INSERT INTO price VALUES (?, ?, ?, ?)', (old, 'kraken', 1000.0, 1.0))
        self.db.execute('INSERT INTO price VALUES (?, ?, ?, ?)', (now, 'kraken', 50000.0, 100.0))
        self.db.commit()
        purge_old(self.db, days=90)
        count = self.db.execute('SELECT COUNT(*) FROM price').fetchone()[0]
        self.assertEqual(count, 1)

    def test_keeps_rows_within_90_days(self):
        ts = int(time.time()) - 89 * 86400
        self.db.execute('INSERT INTO price VALUES (?, ?, ?, ?)', (ts, 'kraken', 50000.0, 100.0))
        self.db.commit()
        purge_old(self.db, days=90)
        count = self.db.execute('SELECT COUNT(*) FROM price').fetchone()[0]
        self.assertEqual(count, 1)


class TestPollPurge(unittest.TestCase):
    def test_poll_purge_removes_old_rows(self):
        old = int(time.time()) - 91 * 86400
        now = int(time.time())
        with tempfile.NamedTemporaryFile(suffix='.db', delete=False) as f:
            tmp_db = f.name
        try:
            conn2 = sqlite3.connect(tmp_db)
            ensure_schema(conn2)
            conn2.execute('INSERT INTO price VALUES (?, ?, ?, ?)', (old, 'kraken', 1000.0, 1.0))
            conn2.execute('INSERT INTO price VALUES (?, ?, ?, ?)', (now, 'kraken', 50000.0, 100.0))
            conn2.commit()
            conn2.close()
            poll_purge(tmp_db)
            conn3 = sqlite3.connect(tmp_db)
            count = conn3.execute('SELECT COUNT(*) FROM price').fetchone()[0]
            conn3.close()
            self.assertEqual(count, 1)
        finally:
            os.unlink(tmp_db)


class TestPollerSurvival(unittest.TestCase):
    """A poller runs on a daemon thread inside poll_forever. One uncaught exception used to
    end that thread for good, so miner history stopped recording until the process
    restarted, with nothing but one stack trace to show for it."""

    def test_poll_miners_swallows_a_database_error(self):
        # A directory is not a database: connect() or the first execute fails. Before the
        # fix, poll_miners opened and committed outside any except, so this raised.
        with tempfile.TemporaryDirectory() as d:
            with unittest.mock.patch('history_daemon.fetch_json', return_value={'hashRate': 1, 'temp': 50, 'sharesAccepted': 1}):
                with unittest.mock.patch('sys.stderr'):
                    poll_miners(d, ['miner-a'])  # must not raise

    def test_poll_forever_keeps_polling_after_an_exception(self):
        class Stop(BaseException):
            pass
        calls = []

        def fn():
            calls.append(1)
            if len(calls) == 1:
                raise RuntimeError('transient')
            raise Stop()

        with unittest.mock.patch('history_daemon.time.sleep'), unittest.mock.patch('sys.stderr'):
            with self.assertRaises(Stop):
                poll_forever(fn, 60)
        self.assertEqual(len(calls), 2, 'the loop died on the first exception')



class TestFetchJsonHTTPError(unittest.TestCase):
    def test_an_error_status_is_closed_and_reraised(self):
        # Every poller drops the error in an `except Exception`, so fetch_json closes it.
        err = urllib.error.HTTPError('http://192.0.2.1/x', 503, 'busy', {}, io.BytesIO(b'x'))
        with unittest.mock.patch('history_daemon.urllib.request.urlopen', side_effect=err):
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                fetch_json('http://192.0.2.1/x')
        self.assertIs(ctx.exception, err)
        self.assertTrue(err.fp.closed)


class TestFetchJsonSizeLimit(unittest.TestCase):
    def fetch(self, opener, size, **kwargs):
        with unittest.mock.patch(opener, return_value=io.BytesIO(b'{}'.ljust(size))):
            return fetch_json('http://192.0.2.1/x', **kwargs)

    def test_a_miner_reply_over_the_limit_is_refused(self):
        opener = 'history_daemon.open_no_redirect'
        self.assertEqual(self.fetch(opener, JSON_REPLY_LIMIT, follow_redirects=False), {})
        with self.assertRaisesRegex(ValueError, 'too large'):
            self.fetch(opener, JSON_REPLY_LIMIT + 1, follow_redirects=False)

    def test_a_public_api_reply_is_not_limited(self):
        # mempool.space's fee histogram grows with congestion; refusing it would lose the
        # whole chain reading.
        self.assertEqual(self.fetch('history_daemon.urllib.request.urlopen', JSON_REPLY_LIMIT + 1), {})


if __name__ == '__main__':
    unittest.main()
