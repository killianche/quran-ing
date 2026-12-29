"""Anonymous lecture counts. One receipt per qualified playback, no listener profile."""
from contextlib import closing
from datetime import date, datetime, timedelta
from functools import lru_cache
from hashlib import sha256
from http import HTTPStatus
import json
import os
from pathlib import Path
import re
import sqlite3
from zoneinfo import ZoneInfo

ORIGINS = {'capacitor://localhost', 'https://localhost'}
SCHEMA = """
CREATE TABLE IF NOT EXISTS daily(
    lesson TEXT, day TEXT, plays INTEGER NOT NULL, PRIMARY KEY(lesson,day));
CREATE TABLE IF NOT EXISTS receipts(
    event TEXT PRIMARY KEY, payload TEXT NOT NULL, day TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS receipts_expiry ON receipts(day);
"""


def today():
    return datetime.now(ZoneInfo('Europe/Moscow')).date()


@lru_cache(maxsize=2)
def lesson_ids(folder, revision):
    if not re.fullmatch('[a-f0-9]{64}', revision):
        raise ValueError('catalog')
    catalog = json.loads((folder / (revision+'.json')).read_bytes())
    ids = {lesson['id'] for lesson in catalog['lectures']}
    ids.update(lesson['id'] for series in catalog['series'] for lesson in series['lessons'])
    return ids


def record(db, body, now):
    if not isinstance(body, dict) or body.keys() != {'lesson', 'day', 'event'} or not all(
            isinstance(value, str) for value in body.values()):
        return 422
    lesson, day, event = body['lesson'], body['day'], body['event']
    if not re.fullmatch('[a-zA-Z0-9_-]{11}', lesson) or not re.fullmatch('[a-f0-9]{32}', event):
        return 422
    try:
        played = date.fromisoformat(day)
    except ValueError:
        return 422
    cutoff = now - timedelta(days=30)
    if str(played) != day or not cutoff <= played <= now:
        return 422
    folder = Path(os.environ['LISTENS_CATALOG'])
    revision = json.loads((folder/'latest.json').read_bytes())['revision']
    if lesson not in lesson_ids(folder, revision):
        return 422
    fingerprint = sha256((event+lesson+day).encode()).hexdigest()
    with db:
        db.execute('DELETE FROM receipts WHERE day < ?', (str(cutoff),))
        if db.execute('INSERT INTO receipts VALUES(?,?,?) ON CONFLICT(event) DO NOTHING',
                      (event, fingerprint, day)).rowcount:
            db.execute('''INSERT INTO daily VALUES(?,?,1) ON CONFLICT(lesson,day)
                          DO UPDATE SET plays=plays+1''', (lesson, day))
        elif db.execute('SELECT payload FROM receipts WHERE event=?', (event,)).fetchone()[0] != fingerprint:
            return 409
    return 200


def summary(db, now):
    rows = db.execute('''SELECT lesson, sum(plays) FILTER(WHERE day=?),
                         sum(plays) FILTER(WHERE day>=?), sum(plays) FILTER(WHERE day>=?), sum(plays)
                         FROM daily WHERE day<=? GROUP BY lesson''',
                      (str(now), str(now-timedelta(days=6)), str(now-timedelta(days=29)), str(now)))
    return dict(day=str(now), counts={
        key: dict(today=d or 0, week=w or 0, month=m or 0, total=t) for key,d,w,m,t in rows
    })


def application(env, respond):
    origin = env.get('HTTP_ORIGIN', '')
    method = env['REQUEST_METHOD']

    def send(status, result=None):
        headers = [('Cache-Control','no-store'), ('Content-Type','application/json'),
                   ('X-Content-Type-Options','nosniff'), ('Vary','Origin')]
        if origin in ORIGINS:
            headers.extend([('Access-Control-Allow-Origin',origin),
                            ('Access-Control-Allow-Headers','Content-Type'),
                            ('Access-Control-Allow-Methods','GET, POST, OPTIONS')])
        elif method == 'GET':
            headers.append(('Access-Control-Allow-Origin','*'))
        phrase = HTTPStatus(status).phrase
        if status >= 400:
            result = dict(error=dict(code=status, message=phrase))
        respond(f'{status} {phrase}', headers)
        return [json.dumps(result or dict(ok=True)).encode()]

    if env['PATH_INFO'] != '/v1/listens':
        return send(404)
    if method not in ('GET','POST','OPTIONS'):
        return send(405)
    if method != 'GET' and origin not in ORIGINS:
        return send(403)
    if method == 'OPTIONS':
        return send(200)
    if method == 'POST':
        if env.get('CONTENT_TYPE','').split(';')[0] != 'application/json':
            return send(415)
        try:
            size = int(env.get('CONTENT_LENGTH') or 0)
            if not 0 < size <= 512:
                return send(400)
            body = json.loads(env['wsgi.input'].read(size))
        except ValueError:
            return send(400)
    try:
        with closing(sqlite3.connect(os.environ['LISTENS_DB'],timeout=5)) as db:
            db.executescript(SCHEMA)
            if method == 'GET':
                return send(200, summary(db, today()))
            return send(record(db, body, today()))
    except (OSError, sqlite3.Error, KeyError, ValueError):
        return send(503)
