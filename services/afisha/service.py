"""Quran Ing event calendar. Mount this WSGI application at /afisha/."""
import base64
import calendar
from contextlib import closing
from datetime import date, datetime, timedelta
from hashlib import sha256
from hmac import compare_digest
import io
import json
import os
from pathlib import Path
import re
import sqlite3
from uuid import uuid4
from zoneinfo import ZoneInfo

from PIL import Image, ImageOps
import access

ROOT = Path(__file__).parent
LIMIT = 12 * 1024 * 1024


def parse(value):
    if not isinstance(value, str) or not re.fullmatch(r'20\d\d-\d\d-\d\d', value):
        raise ValueError('Проверьте дату.')
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise ValueError('Такой даты нет в календаре.') from None


def expiry(start, duration):
    d = parse(start)
    if duration == 'week':
        return (d + timedelta(days=7)).isoformat()
    if duration not in ('month', 'quarter'):
        raise ValueError('Проверьте срок показа.')
    yr, m = divmod(d.month - 1 + (1 if duration == 'month' else 3), 12)
    year, month = d.year + yr, m + 1
    return date(year, month, min(d.day, calendar.monthrange(year, month)[1])).isoformat()


def validate(raw):
    raw = {'start': str(datetime.now(ZoneInfo('Europe/Moscow')).date()), 'status':'active',
           'date':'', 'time':'', 'days':[], **raw}
    if not raw.get('duration') and 'until' not in raw:
        raw['duration']='week'
    data = {}
    for key, limit in [('title',120), ('topic',200), ('speaker',100), ('place',140),
                       ('city',90), ('address',240), ('description',2000)]:
        text = raw.get(key, '')
        if not isinstance(text, str) or len(text.strip()) > limit:
            raise ValueError('Проверьте длину текста.')
        data[key] = text.strip()
        if key=='title' and not data[key]:
            raise ValueError('Укажите название.')
    first = parse(raw.get('start'))
    end = parse(expiry(raw['start'],raw['duration']) if raw.get('duration') else raw.get('until'))
    if end <= first:
        raise ValueError('Проверьте срок показа.')
    days = raw.get('days')
    if not isinstance(days, list) or len(days)>7 or any(type(d) is not int or not 1<=d<=7 for d in days):
        raise ValueError('Проверьте дни недели.')
    if not isinstance(raw['date'],str):
        raise ValueError('Проверьте дату.')
    if days:
        if raw.get('date') or not any(first+timedelta(days=(d-first.isoweekday())%7)<end for d in days):
            raise ValueError('В срок показа не попадает ни одна встреча.')
    elif raw['date'] and not first <= parse(raw['date']) < end:
        raise ValueError('Дата лекции должна входить в срок показа.')
    time = raw.get('time')
    if not isinstance(time,str) or time and not re.fullmatch(r'isha|(?:[01]\d|2[0-3]):[0-5]\d',time):
        raise ValueError('Проверьте время.')
    if raw.get('status') not in ('active','paused','archived'):
        raise ValueError('Проверьте статус.')
    return dict(data, time=time, start=str(first), until=str(end), days=sorted(set(days)),
                date='' if days else raw['date'], status=raw['status'])


def picture_bytes(encoded):
    try:
        if not isinstance(encoded,str):
            raise ValueError()
        content = base64.b64decode(encoded, validate=True)
        if len(content) > 8*1024*1024:
            raise ValueError()
        with Image.open(io.BytesIO(content), formats=['PNG','JPEG','WEBP']) as im:
            if im.width*im.height>20000000 or getattr(im, 'is_animated', False):
                raise ValueError()
            # Preserve text at the edges of portrait and square posters, strip metadata.
            oriented = ImageOps.exif_transpose(im)
            oriented.thumbnail((1400, 1600))
            rgba = oriented.convert('RGBA')
            output = Image.new('RGB',rgba.size,'white')
            output.paste(rgba, mask=rgba.getchannel('A'))
            buf=io.BytesIO()
            output.save(buf,format='JPEG',quality=91)
            return buf.getvalue()
    except (ValueError,OSError,Image.DecompressionBombError,SyntaxError):
        raise ValueError('Нужна фотография JPEG, PNG или WebP до 8 МБ и 20 мегапикселей.') from None


class Catalog:
    def __init__(self, path):
        self.path=path
        with closing(self.connect()) as db:
            db.execute('CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, expires INTEGER)')
            db.execute('''CREATE TABLE IF NOT EXISTS events(
                id TEXT PRIMARY KEY, revision INTEGER NOT NULL, data TEXT NOT NULL,
                photo TEXT NOT NULL, image BLOB NOT NULL)''')

    def connect(self):
        return sqlite3.connect(self.path, timeout=8)

    @staticmethod
    def visible(day, admin):
        return ("1",()) if admin else ("""json_extract(data,'$.status')='active'
            AND json_extract(data,'$.start')<=? AND json_extract(data,'$.until')>?""",(day,day))

    def listing(self, day, admin=False):
        where,args=self.visible(day,admin)
        with closing(self.connect()) as db:
            rows=db.execute('SELECT id, revision, data, photo FROM events WHERE '+where+' ORDER BY rowid DESC',args)
            results=[]
            for key,rev,data,photo in rows:
                e=dict(json.loads(data),id=key,photo=photo)
                if admin:
                    e['revision']=rev
                    if day>=e['until']:
                        e['status']='archived'
                else:
                    del e['status']
                results.append(e)
            return results

    def picture(self, digest, day, admin=False):
        where,args=self.visible(day,admin)
        with closing(self.connect()) as db:
            row=db.execute('SELECT image FROM events WHERE photo=? AND '+where+' LIMIT 1',(digest,*args)).fetchone()
            return row[0] if row else None

    def save(self, raw):
        e=validate(raw)
        key=raw.get('id')
        revision=raw.get('revision')
        image=picture_bytes(raw['image']) if raw.get('image') else None
        digest=sha256(image).hexdigest() if image else None
        data=json.dumps(e,ensure_ascii=False)
        with closing(self.connect()) as db, db:
            if key is None:
                if not image:
                    digest,image='',b''
                key=uuid4().hex
                revision=1
                db.execute('INSERT INTO events VALUES (?,?,?,?,?)',(key,revision,data,digest,image))
            else:
                if not isinstance(key,str) or type(revision) is not int:
                    raise ValueError('Проверьте номер записи.')
                if raw.get('removePhoto') is True and image is None:
                    digest,image='',b''
                row=db.execute('''UPDATE events SET data=?, photo=coalesce(?,photo),
                    image=coalesce(?,image),revision=revision+1 WHERE id=? AND revision=?
                    RETURNING photo,revision''',(data,digest,image,key,revision)).fetchone()
                if not row:
                    raise ValueError('Запись изменилась. Обновите список.')
                digest,revision=row
        return dict(e,id=key,revision=revision,photo=digest)

    def delete(self,key,revision):
        if not isinstance(key,str) or type(revision) is not int:
            raise ValueError('Проверьте номер записи.')
        with closing(self.connect()) as db, db:
            if db.execute('DELETE FROM events WHERE id=? AND revision=?',(key,revision)).rowcount!=1:
                raise ValueError('Запись изменилась. Обновите список.')


def application(env, respond):
    path=env['PATH_INFO']
    method=env['REQUEST_METHOD']
    today=str(datetime.now(ZoneInfo('Europe/Moscow')).date())
    origin=env.get('HTTP_ORIGIN','')
    trusted={'capacitor://localhost','https://localhost'}
    if os.getenv('AFISHA_WEB_ORIGIN'):
        trusted.add(os.environ['AFISHA_WEB_ORIGIN'])
    def send(value,code='200 OK',mime='application/json',public=False):
        payload=value if isinstance(value,bytes) else json.dumps(value,ensure_ascii=False).encode()
        headers=[('Content-Type',mime),('Cache-Control','no-store'),('X-Content-Type-Options','nosniff'),
                 ('Content-Length',str(len(payload))),('Referrer-Policy','no-referrer'),
                 ('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; img-src 'self' blob:; base-uri 'none'")]
        if public:
            headers.append(('Access-Control-Allow-Origin','*'))
        elif origin in trusted:
            headers.extend([('Access-Control-Allow-Origin',origin),('Vary','Origin'),
                            ('Access-Control-Allow-Headers','Authorization, Content-Type'),
                            ('Access-Control-Allow-Methods','GET, POST, OPTIONS')])
        respond(code,headers)
        return [payload]
    if path in ('/admin','/admin.js','/admin.css') and method=='GET':
        name,mime={'/admin':('admin.html','text/html; charset=utf-8'),'/admin.js':('admin.js','text/javascript'),'/admin.css':('admin.css','text/css')}[path]
        return send((ROOT/name).read_bytes(),mime=mime)
    if method=='OPTIONS':
        return send({},'200 OK' if origin in trusted else '403 Forbidden')
    catalog=Catalog(os.environ['AFISHA_DB'])
    if method=='GET' and path=='/events':
        return send(catalog.listing(today),public=True)
    if method=='GET' and re.fullmatch('/pictures/[a-f0-9]{64}',path):
        content=catalog.picture(path.split('/')[-1],today)
        if content:
            return send(content,mime='image/jpeg',public=True)
        return send({},'404 Not Found',public=True)
    if path=='/session' and method=='POST':
        try:
            length=int(env.get('CONTENT_LENGTH') or 0)
            if not 0<length<=256:
                raise ValueError()
            body=json.loads(env['wsgi.input'].read(length))
            if not isinstance(body,dict):
                raise ValueError()
        except ValueError:
            return send({'error':'Проверьте данные.'},'400 Bad Request')
        return send(*access.login(catalog.path,env.get('REMOTE_ADDR',''),body.get('code')))
    auth=env.get('HTTP_AUTHORIZATION','')
    token=auth[7:] if auth.startswith('Bearer ') else ''
    if path=='/logout' and method=='POST':
        access.allowed(catalog.path, token, logout=True)
        return send({'loggedOut':True})
    secret=os.environ.get('AFISHA_KEY','')
    if not ((len(secret)>=32 and compare_digest(token.encode(),secret.encode()))
            or access.allowed(catalog.path,token)):
        return send({'error':'Войдите в управление афишей заново.'},'401 Unauthorized')
    if path=='/manage' and method=='GET':
        return send(dict(today=today,events=catalog.listing(today,True)))
    if path.startswith('/preview/') and method=='GET':
        content=catalog.picture(path.split('/')[-1],today,True)
        if content:
            return send(content,mime='image/jpeg')
    if path in ('/manage','/delete') and method=='POST':
        try:
            length=int(env.get('CONTENT_LENGTH') or 0)
            if not 0<length<=LIMIT:
                return send({'error':'Файл слишком большой.'},'413 Payload Too Large')
            data=json.loads(env['wsgi.input'].read(length))
            if not isinstance(data,dict):
                raise ValueError('Проверьте данные.')
            if path=='/delete':
                catalog.delete(data.get('id'),data.get('revision'))
                return send({'deleted':True})
            return send(catalog.save(data))
        except ValueError as err:
            return send({'error':str(err)},'400 Bad Request')
    return send({},'404 Not Found')


if __name__=='__main__':
    from wsgiref.simple_server import make_server
    if len(os.getenv('AFISHA_KEY',''))<32 and not access.config():
        raise SystemExit('Задайте AFISHA_KEY длиной не менее 32 символов.')
    Catalog(os.environ['AFISHA_DB'])
    make_server('127.0.0.1',int(os.getenv('PORT','19821')),application).serve_forever()
