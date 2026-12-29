import base64, hashlib, io, sqlite3, lzma, struct, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src-tauri'))
import replay as r

def example(mode=3):
    md=hashlib.md5(b'osu file format v14').hexdigest().encode()
    frames=lzma.compress(b'0|0|0|0,500|1|0|0,50|0|0|0,950|0|0|0,-12345|0|0|1,',format=lzma.FORMAT_ALONE)
    return (struct.pack('<Bi',mode,20241201)+b'\x0b '+md+b'\x0b\x02me\x00'
        +struct.pack('<6HIHBI',1,0,0,0,0,1,123,1,0,0)+b'\x00'
        +struct.pack('<qi',638000000000000000,len(frames))+frames+b'\x00'*8)

class TestReplay(unittest.TestCase):
    def test_cached_detail_json(self):
        db=sqlite3.connect(':memory:')
        self.addCleanup(db.close)
        db.execute('create table analysis(id text primary key,payload text)')
        payload='{"reportVersion":3,"name":"Тест"}'
        db.execute('insert into analysis values(?,?)',('id',payload))
        self.assertEqual(r.detail(db,'id',raw_json=True),payload)
        self.assertEqual(r.detail(db,'id')['name'],'Тест')
        db.execute('create table files(path text,kind text,payload text)')
        db.execute("update analysis set payload=?",('{"reportVersion":2}',))
        with self.assertRaises(ValueError):
            r.detail(db,'id',raw_json=True)

    def test_accuracy(self):
        for i,expected in enumerate([37.5,50,60,52.7778]):
            self.assertAlmostEqual(r.results(i,[1]*6)[1],expected)
        self.assertAlmostEqual(r.results(3,[1,0,0,1,0,0],{'maximum_statistics':{'perfect':2}})[1],99.1803)
        self.assertAlmostEqual(r.results(0,[1,0,0,0,0,0],{'maximum_statistics':{'slider_tail_hit':1}})[1],66.6667)

    def test_frames(self):
        for mode in range(4):
            d=r.parse(io.BytesIO(example(mode)),True)
            self.assertEqual(d['mode'],r.MODES[mode])
            self.assertEqual(len(d['frames']),4)
            self.assertEqual(d['frames'][-1][0],1500)
        with self.assertRaises(ValueError):r.parse(io.BytesIO(example()[:-30]),True)
        with self.assertRaises(ValueError):r.parse(io.BytesIO(b'invalid replay'),True)

    def test_miss(self):
        d=r.parse(io.BytesIO(example()),True)
        notes=[[500,32,12,1,0,500],[1000,164,45,1,0,1000]]
        result=r.analyse(d,notes,{'rules':3,'keys':4})
        self.assertEqual(result['errors'],[[1000,'Нет нажатия',None,2]])

    def test_mania_first_press_decides_even_if_retried(self):
        d=r.parse(io.BytesIO(example()),True)
        d.update(miss=2,frames=[[0,0,0,0],[8892,2,0,0],[8900,0,0,0],
                 [9073,2,0,0],[9100,0,0,0],[23678,8,0,0],[23700,0,0,0],
                 [23814,8,0,0],[23900,0,0,0]])
        notes=[[9020,192,192,1,0,9020],[23826,448,192,1,0,23826]]
        out=r.analyse(d,notes,{'rules':3,'keys':4,'od':8.5})
        self.assertEqual(out['judgements'],[[9020,'Слишком рано',-128,2,'Мисс'],
                                           [23826,'Слишком рано',-148,4,'Мисс']])
        self.assertEqual(out['hitTimes'],[None,None])
        self.assertEqual(out['report']['mapped'],2)

    def test_mania_window_boundaries_and_next_note(self):
        for early,expected in [(163,1000),(162,None),(126,None),(125,875)]:
            d=r.parse(io.BytesIO(example()),True)
            d['frames']=[[0,0,0,0],[1000-early,1,0,0],[990,0,0,0],
                         [1000,1,0,0],[1050,0,0,0],[1300,1,0,0],[1400,0,0,0]]
            notes=[[t,40,0,1,0,t] for t in (1000,1300)]
            out=r.analyse(d,notes,{'rules':3,'keys':4,'od':8.5})
            self.assertEqual(out['hitTimes'],[expected,1300])
            self.assertEqual(sum(e[-1]=='Мисс' for e in out['judgements']),int(expected is None))

    def test_hits(self):
        for mode,mask in [(0,1),(1,2),(2,0)]:
            d=r.parse(io.BytesIO(example(mode)),True)
            d['frames']=[[0,0,0,0],[500,100,100,mask],[1200,100,100,0]]
            result=r.analyse(d,[[500,100,100,1,2,500]],{'rules':mode})
            self.assertEqual(result['errors'],[])
    def test_import(self):
        with tempfile.TemporaryDirectory() as name:
            path=Path(name)
            with patch.multiple(r,ROOT=path,IMPORTS=path/'imports',DB=path/'db.sqlite'):
                req=dict(op='import',bytes=base64.b64encode(example()).decode())
                rid=r.main(req)
                self.assertEqual(r.main(req),rid)
                scan=dict(op='scan',source0=name,source1=name)
                self.assertEqual(len(r.main(scan)['records']),1)
                self.assertEqual(r.main(dict(op='detail',id=rid))['samples'],4)
                r.main({'op':'clear'})
                self.assertEqual(r.main(scan)['records'][0]['id'],rid)

    def test_priority(self):
        record={'hits':{'200':1,'100':1,'50':1},'mode':'mania','miss':1}
        events=[[50,'Рано',-120,1],[90,'Поздно',88,2],[20,'Рано',-60,1],[110,'Нет нажатия',None,4]]
        self.assertEqual([x[-1] for x in r.rank_errors(record,events,5)],['Мисс','200','100','50'])
        record['miss']=0
        self.assertFalse(any(x[4]=='Мисс' for x in r.rank_errors(record,events,5)))
    def test_recent(self):
        import time
        with tempfile.TemporaryDirectory() as name:
            path=Path(name)
            with patch.multiple(r,ROOT=path,IMPORTS=path/'imports',DB=path/'db.sqlite'):
                folder=path/'files'/'a'/'ab'
                folder.mkdir(parents=True)
                file=folder/('a'*64)
                file.write_bytes(example())
                req=dict(op='recent',source0=name,source1=name,since=time.time()*1000,mode='mania')
                self.assertIsNone(r.main(dict(req,mode='standard')))
                self.assertIsNone(r.main(dict(req,md='e'*32)))
                rid=r.main(req)['id']
                self.assertIsNone(r.main(dict(req,exclude=[rid])))
                self.assertEqual(r.main({'op':'detail','id':rid})['samples'],4)
    def test_skin(self):
        import zipfile
        png=b'\x89PNG\r\n\x1a\n'+b'\0'*8+struct.pack('>II',64,64)
        buf=io.BytesIO()
        with zipfile.ZipFile(buf,'w') as z:
            z.writestr('Skin.ini','[Mania]\nKeys: 4\nNoteImage0: rings/a')
            z.writestr('rings/A@2x.png',png)
        with tempfile.TemporaryDirectory() as name:
            p=Path(name)
            with patch.multiple(r,ROOT=p,DB=p/'db.sqlite'):
                r.main({'op':'uploadSkin','bytes':base64.b64encode(buf.getvalue())})
                out=r.main({'op':'skin','custom':True,'cols':4})
                self.assertEqual(out['sprites']['0'],'rings/a@2x.png')

if __name__=='__main__':unittest.main()
