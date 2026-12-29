"""Shared code sign-in for the Afisha editor. No credentials in client builds."""
from contextlib import closing
from hashlib import pbkdf2_hmac, sha256
from hmac import compare_digest
import os
import re
import secrets
import sqlite3
import time

TTL = 15 * 60
WINDOW = 300


def code_hash(code, salt=None):
    if not isinstance(code, str) or not re.fullmatch('(?:[0-9]{6}|[0-9]{8,12})', code):
        raise ValueError('Нужен код из 6 или 8–12 цифр.')
    salt = salt or secrets.token_hex(16)
    key = pbkdf2_hmac('sha256', code.encode(), bytes.fromhex(salt), 600000)
    return salt + '.' + key.hex() + ('.6' if len(code) == 6 else '')


def config():
    value = os.environ.get('AFISHA_CODE_HASH', '')
    return value if re.fullmatch(r'[a-f0-9]{32}\.[a-f0-9]{64}(?:\.6)?', value) else ''


def digest(token):
    return sha256((config() + ':' + token).encode()).hexdigest()


def login(path, peer, code):
    expected = config()
    if not expected:
        return {'error': 'Вход по коду пока не настроен.'}, '503 Service Unavailable'
    short = expected.endswith('.6')
    # Older app builds require at least eight digits in the embedded form.
    # Never strip leading zeros from existing long codes.
    if short and isinstance(code, str) and re.fullmatch('00[0-9]{6}', code):
        code = code[2:]
    now = int(time.time())
    with closing(sqlite3.connect(path)) as db:
        # Reserve attempts across workers before doing the password check.
        with db:
            db.execute('BEGIN IMMEDIATE')
            db.execute('CREATE TABLE IF NOT EXISTS attempts(peer TEXT, ts INTEGER)')
            db.execute('DELETE FROM attempts WHERE ts <= ?', (now-WINDOW,))
            total, count = db.execute('SELECT count(*), count(*) FILTER(WHERE peer=?) FROM attempts',
                                      (peer,)).fetchone()
            if count >= 5 or total >= (10 if short else 50):
                return {'error':'Слишком много попыток. Повторите через 5 минут.'}, '429 Too Many Requests'
            attempt = db.execute('INSERT INTO attempts VALUES (?,?)', (peer, now)).lastrowid
        try:
            match = compare_digest(code_hash(code, expected.split('.')[0]), expected)
        except ValueError:
            match = False
        if not match:
            return {'error': 'Неверный код.'}, '401 Unauthorized'
        token = secrets.token_urlsafe(32)
        with db:
            db.execute('DELETE FROM attempts WHERE rowid=? AND peer=? AND ts=?', (attempt,peer,now))
            db.execute('DELETE FROM sessions WHERE expires<=?', (now,))
            db.execute('INSERT INTO sessions VALUES (?,?)', (digest(token),now+TTL))
        return {'token':token,'expiresIn':TTL}, '200 OK'


def allowed(path, token, logout=False):
    if not config() or not re.fullmatch('[A-Za-z0-9_-]{43}', token):
        return False
    with closing(sqlite3.connect(path)) as db, db:
        if logout:
            return db.execute('DELETE FROM sessions WHERE hash=?', (digest(token),)).rowcount == 1
        return db.execute('SELECT 1 FROM sessions WHERE hash=? AND expires>?',
                          (digest(token), int(time.time()))).fetchone() is not None


if __name__ == '__main__':
    from getpass import getpass
    if not os.isatty(0) or os.isatty(1):
        raise SystemExit('Запустите в терминале и перенаправьте вывод в закрытый файл.')
    code = getpass('Новый код из 6 или 8–12 цифр: ')
    if code != getpass('Повторите код: '):
        raise SystemExit('Коды не совпадают.')
    print('AFISHA_CODE_HASH=' + code_hash(code))
