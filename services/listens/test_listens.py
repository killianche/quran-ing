import io
import json
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

import listens


class Listens(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        self.lesson = 'a' * 11
        self.day = listens.today()
        env = patch.dict(os.environ, LISTENS_DB=str(root/'counts.db'), LISTENS_CATALOG=str(root))
        env.start()
        self.addCleanup(env.stop)
        rev = '1' * 64
        (root/'latest.json').write_text(json.dumps(dict(revision=rev)))
        lesson = dict(id=self.lesson)
        (root/(rev+'.json')).write_text(json.dumps(dict(lectures=[lesson], series=[
            dict(lessons=[lesson,dict(id='b'*11)])])))

    def request(self, method='GET', body=None, expected=200, origin='capacitor://localhost'):
        raw = json.dumps(body).encode() if body else b''
        env = dict(PATH_INFO='/v1/listens', REQUEST_METHOD=method, CONTENT_TYPE='application/json',
                   HTTP_ORIGIN=origin, CONTENT_LENGTH=str(len(raw)))
        env['wsgi.input'] = io.BytesIO(raw)
        def respond(status, headers):
            self.assertEqual(int(status.split()[0]), expected)
        return json.loads(listens.application(env, respond)[0])

    def event(self, n, ago=0):
        return dict(event=f'{n:032x}', lesson=self.lesson, day=str(self.day-timedelta(days=ago)))

    def test_windows(self):
        self.assertEqual(self.request()['counts'], {})
        for n, ago in enumerate([0, 1, 6, 7, 29, 30]):
            self.request('POST', self.event(n, ago))
        self.assertEqual(self.request()['counts'][self.lesson], dict(today=1, week=3, month=5, total=6))
        self.request('POST', dict(self.event(7),lesson='b'*11), origin='https://localhost')
        self.assertEqual(self.request()['counts']['b'*11]['total'], 1)
        with patch('listens.today', return_value=self.day+timedelta(days=40)):
            self.request('POST', self.event(1), 422)
            self.assertEqual(self.request()['counts'][self.lesson], dict(today=0,week=0,month=0,total=6))

    def test_concurrent_retries(self):
        self.request()
        with ThreadPoolExecutor(6) as pool:
            list(pool.map(lambda _:self.request('POST',self.event(1)),range(12)))
        self.request('POST',self.event(1,1),409)
        self.assertEqual(self.request()['counts'][self.lesson]['total'],1)

    def test_rejections(self):
        for invalid in [dict(lesson='x'*11),dict(day='2026-13-01'),dict(event='!'),
                        dict(extra=True),dict(lesson=[]),dict(day=12)]:
            self.request('POST',dict(self.event(1),**invalid),422)
        self.request('POST', self.event(1,-1),422)
        self.request('POST', self.event(1),403,origin='https://example.org')
        self.request('DELETE',None,405)
        self.request('OPTIONS')
        self.assertEqual(self.request()['counts'],{})

if __name__ == '__main__':
    unittest.main()
