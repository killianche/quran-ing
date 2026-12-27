import base64, io, tempfile, unittest
from pathlib import Path
from PIL import Image
from service import Catalog, validate, expiry

class Schedule(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.catalog = Catalog(Path(temp.name)/'test.db')
        out = io.BytesIO()
        Image.new('RGB',(320,480),'green').save(out,format='PNG')
        self.item = dict(title='Встреча', speaker='Лектор', topic='Сира', description='', city='Малгобек',address='',place='Мечеть',
            start='2026-12-25', until='2027-01-01', days=[1,3,5], date='', time='17:00',
            status='active', image=base64.b64encode(out.getvalue()).decode())
    def test_calendar(self):
        self.assertEqual(expiry('2026-12-25','week'),'2027-01-01')
        self.assertEqual(expiry('2026-11-30','quarter'),'2027-02-28')
        self.assertEqual(expiry('2027-01-31','month'),'2027-02-28')
        for override in [dict(days=None), dict(days=[0]), dict(time='25:00'),dict(until='2026-12-25'),
                dict(date='2027-01-02',days=[]), dict(title=' '),dict(days=[1],until='2026-12-26')]:
            with self.assertRaises(ValueError):
                validate({**self.item,**override})
    def test_lifecycle(self):
        c=self.catalog
        x=c.save(self.item)
        self.assertEqual(c.listing('2026-12-24'),[])
        self.assertEqual(len(c.listing('2026-12-25')),1)
        self.assertEqual(len(c.listing('2026-12-31')),1)
        self.assertEqual(c.listing('2027-01-01'),[])
        self.assertEqual(c.listing('2027-01-01',True)[0]['status'],'archived')
        self.assertEqual(Image.open(io.BytesIO(c.picture(x['photo'],'2026-12-25'))).size,(320,480))
        for status in ['paused','active','archived','active']:
            x=c.save({**x,'status':status})
            self.assertEqual(bool(c.listing('2026-12-25')),status=='active')
            self.assertEqual(bool(c.picture(x['photo'],'2026-12-25')),status=='active')
        c.delete(x['id'],x['revision'])
        self.assertFalse(c.listing('2026-12-25',True))
    def test_one(self):
        x=self.catalog.save({**self.item,'days':[],'date':'2026-12-26'})
        y=self.catalog.save({**x,'title':'Изменено'})
        self.assertEqual(y['photo'],x['photo'])
        with self.assertRaises(ValueError): self.catalog.save(x)
        with self.assertRaises(ValueError): self.catalog.save({**self.item,'image':'AAA'})

    def test_jpeg_and_png_posters(self):
        for mode in ('JPEG','PNG'):
            with self.subTest(mode=mode):
                buf = io.BytesIO()
                Image.new('RGB',(800,800),'navy').save(buf,format=mode)
                e=self.catalog.save({**self.item,'image':base64.b64encode(buf.getvalue()).decode()})
                poster=self.catalog.picture(e['photo'],'2026-12-25')
                self.assertEqual(Image.open(io.BytesIO(poster)).size,(800,800))

    def test_title_only(self):
        x=self.catalog.save({'title':'Объявление'})
        for field in ['photo','topic','speaker','city','place','address','date','time']:
            self.assertEqual(x[field],'')
        self.assertEqual(x['days'],[])
        y=self.catalog.save({**x,'image':self.item['image']})
        self.assertTrue(y['photo'])
        self.assertEqual(self.catalog.save({**y,'removePhoto':True})['photo'],'')
        with self.assertRaises(ValueError): self.catalog.save({'title':'   '})

    def test_aspect_ratio(self):
        for size in [(450,900),(900,450),(500,500),(300,990),(990,300)]:
            buf=io.BytesIO()
            Image.new('RGB',size,'navy').save(buf,format='JPEG')
            raw=dict(self.item,image=base64.b64encode(buf.getvalue()).decode())
            saved=self.catalog.save(raw)
            self.assertEqual(Image.open(io.BytesIO(self.catalog.picture(saved['photo'],'',True))).size,size)
        buf=io.BytesIO()
        exif=Image.Exif()
        exif[274]=6
        Image.new('RGB',(1800,900)).save(buf,format='JPEG',exif=exif)
        saved=self.catalog.save(dict(self.item,image=base64.b64encode(buf.getvalue()).decode()))
        self.assertEqual(Image.open(io.BytesIO(self.catalog.picture(saved['photo'],'',True))).size,(800,1600))
