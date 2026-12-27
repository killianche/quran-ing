import io
import json
import os
import secrets
import tempfile
import unittest
from unittest.mock import patch
from service import application
from access import code_hash


class Access(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.code=str(secrets.randbelow(90000000)+10000000)
        config=patch.dict(os.environ, AFISHA_DB=temp.name+'/data.db',
                          AFISHA_CODE_HASH=code_hash(self.code), AFISHA_KEY='')
        config.start()
        self.addCleanup(config.stop)

    def request(self,path,expected,body=None,token='',method=None):
        data=json.dumps(body).encode()
        env=dict(PATH_INFO=path, REQUEST_METHOD=method or ('GET' if body is None else 'POST'),
                 HTTP_ORIGIN='capacitor://localhost', REMOTE_ADDR='127.0.0.1',
                 HTTP_AUTHORIZATION='Bearer '+token, CONTENT_LENGTH=str(len(data)))
        env['wsgi.input']=io.BytesIO(data)
        def respond(status,headers):
            self.assertEqual(int(status.split()[0]),expected)
            self.assertEqual(dict(headers)['Access-Control-Allow-Origin'],env['HTTP_ORIGIN'])
        return json.loads(application(env,respond)[0])

    def login(self):
        return self.request('/session',200,dict(code=self.code))['token']

    def test_access(self):
        self.request('/manage',200,method='OPTIONS')
        for endpoint in ['/manage','/delete','/preview/'+'a'*64]:
            self.request(endpoint,401)
            self.request(endpoint,401,{},self.code)
        self.request('/session',401,dict(code='00000000'))
        token=self.login()
        self.request('/manage',200,token=token)
        self.request('/logout',200,{},token)
        self.request('/manage',401,token=token)
        token=self.login()
        with patch('access.time.time',return_value=9999999999):
            self.request('/manage',401,token=token)
        os.environ['AFISHA_CODE_HASH']=''
        self.request('/manage',401,token=token)
        self.request('/session',503,dict(code=self.code))
        os.environ['AFISHA_KEY']=secrets.token_hex(32)
        self.request('/manage',200,token=os.environ['AFISHA_KEY'])

    def test_throttle(self):
        for i in range(5):
            self.request('/session',401,dict(code='00000000'))
        self.request('/session',429,dict(code=self.code))
